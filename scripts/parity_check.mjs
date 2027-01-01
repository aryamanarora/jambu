#!/usr/bin/env node
/**
 * parity_check.mjs — verifies that the compact (v2) DB is a faithful transformation of the
 * legacy (v1) DB built from the same CLDF snapshot.
 *
 *   node scripts/parity_check.mjs OLD.db NEW.db
 *
 * Imports the real TS codecs (scripts/compact_codec.ts) via Node's native type stripping, so the
 * exact code the site ships is what gets validated against the Python encoder's output.
 */
import Database from 'better-sqlite3';
import { CitationCache } from './parity_citation_cache.mjs';
import { dirname, resolve } from 'node:path';
import {
	IdIndex,
	hydrateLem,
	LEM_COLS,
	LEM_JOINS,
	readVarints,
	readVarintPairs,
	readDeltas,
	expandCitationGroups,
	readCorrCells,
	readCellDict,
	aliasGroupKey,
	aliasLookup,
	FLAG_SECTION,
	FLAG_LOAN_SOURCE
} from './compact_codec.ts';

const [oldPath, newPath] = process.argv.slice(2);
if (!oldPath || !newPath) {
	console.error('usage: parity_check.mjs OLD.db NEW.db');
	process.exit(2);
}
// Keep any external-sort temporary files alongside the workspace DB, not in system tmp.
process.env.SQLITE_TMPDIR ??= dirname(resolve(newPath));
const oldDb = new Database(oldPath, { readonly: true, fileMustExist: true });
const newDb = new Database(newPath, { readonly: true, fileMustExist: true });
// Bound SQLite caches and let large ordered reads spill to disk rather than RAM.
for (const db of [oldDb, newDb]) {
    db.pragma('query_only = ON');
    db.pragma('cache_size = -8192');
    db.pragma('temp_store = FILE');
}

let failures = 0;
function fail(msg) {
	failures++;
	if (failures <= 25) console.error(`FAIL: ${msg}`);
}
function ok(msg) {
	console.log(`ok: ${msg}`);
}
function eq(a, b, msg) {
	const ja = JSON.stringify(a);
	const jb = JSON.stringify(b);
	if (ja !== jb) fail(`${msg}: ${String(ja).slice(0, 200)} !== ${String(jb).slice(0, 200)}`);
}

// ---- shared context --------------------------------------------------------

const idsBlob = newDb.prepare('SELECT data FROM ids').get().data;
const misc = newDb
	.prepare('SELECT id FROM ids_misc ORDER BY rank')
	.all()
	.map((r) => r.id);
const ids = new IdIndex(new Uint8Array(idsBlob), misc);
const cladeNames = newDb
	.prepare('SELECT name FROM mask_clades ORDER BY rowid')
	.all()
	.map((r) => r.name);
const langIdByRid = new Map(
	newDb.prepare('SELECT rowid AS rid, id FROM languages').all().map((r) => [r.rid, r.id])
);
const tagTokens = newDb.prepare('SELECT txt FROM tags ORDER BY rowid').all().map((r) => r.txt);
const tagsets = newDb
	.prepare('SELECT data FROM tagsets ORDER BY rowid')
	.all()
	.map((r) =>
		readVarints(new Uint8Array(r.data))
			.map((rid) => tagTokens[rid - 1])
			.join(' ')
	);
const ctx = {
	ids,
	langIdOf: (rid) => langIdByRid.get(rid),
	tagsetOf: (rid) => tagsets[rid - 1],
	cladeNames
};

// ---- 1. id codec round-trips every id -------------------------------------

{

    const total = oldDb.prepare('SELECT COUNT(*) AS n FROM lemmas').get().n;
    const seen = new Uint8Array(total + 1);
    let bad = 0, checked = 0;
    for (const {id} of oldDb.prepare('SELECT id FROM lemmas').iterate()) {
        const rid = ids.ridOf(id);
        if (rid == null || rid > total || ids.idOf(rid) !== id || seen[rid]) bad++;
        if (rid != null && rid <= total) seen[rid] = 1;
        checked++;
    }
    if (bad) fail(`id codec: ${bad} ids failed round-trip`);
    else ok(`id codec round-trips all ${checked} ids`);

}

// ---- 2. full row hydration parity -----------------------------------------

{

    const oldRows = oldDb.prepare(`SELECT l.rowid AS orid, l.*,
        EXISTS (SELECT 1 FROM lemma_reference lr JOIN "references" r
        ON r.rowid=lr.reference_rid WHERE lr.lemma_rid=l.rowid AND r.ocr=1) AS ocr_flag
        FROM lemmas l ORDER BY l."order", l.rowid`).iterate();
    const newRows = newDb.prepare(`SELECT ${LEM_COLS} FROM lem l ${LEM_JOINS} ORDER BY l.ord`).iterate();
    const knownLangIds = new Set(oldDb.prepare('SELECT id FROM languages').all().map(r=>r.id));
    const fields = ['id','word','gloss','native','phonemic','tags','cognateset','clades',
        'language_id','origin_lemma_id','etymon_id','redirect_to','relation','etymology'];
    let checked=0,noteDiffs=0,orphanLangs=0;
    while (true) {
        const oi=oldRows.next(), ni=newRows.next();
        if (oi.done || ni.done) {
            if (oi.done !== ni.done) fail('hydration row count differs');
            oldRows.return(); newRows.return(); break;
        }
        const o=oi.value, r=ni.value;
        const n=hydrateLem({...r,cites:r.cites&&new Uint8Array(r.cites),children:r.children&&new Uint8Array(r.children)},ctx);
        for (const f of fields) {
            const ov=o[f]??null;
            if ((n[f]??null)!==ov) {
                if (f==='language_id' && ov && !knownLangIds.has(ov)) {orphanLangs++;continue;}
                fail(`row ${o.id} field ${f}: old ${JSON.stringify(ov)} new ${JSON.stringify(n[f])}`);
            }
        }
        const notes=o.notes??'';
        if (n.notes!==notes) {
            if (notes.startsWith('Shackle PDF p.')||notes.includes('display_toggle')) noteDiffs++;
            else fail(`row ${o.id} unexpected notes diff`);
        }
        for (const f of ['reflex_count','lang_count']) if ((n[f]??null)!==(o[f]??null)) fail(`row ${o.id} ${f}`);
        if ((n.ocr?1:0)!==(o.ocr_flag?1:0)) fail(`row ${o.id} ocr flag`);
        checked++;
    }
    ok(`hydration parity across ${checked} rows (${noteDiffs} intended notes trims, ${orphanLangs} rows citing languages absent from languages.csv)`);

}

// ---- 3. citations ---------------------------------------------------------

{

    // Bound retained decoded dictionaries by estimated bytes, not source count.
    // UTF-16 string payload + estimated object/array slots; not a hard process RAM cap.
    // Decode temporaries and SQLite buffers are outside this accounting.
    const headers=newDb.prepare('SELECT ref_rid,first_rid,n FROM cites ORDER BY first_rid').all();
    const groupStmt=newDb.prepare('SELECT ref_rid,first_rid,n,locators FROM cites WHERE ref_rid=?');
    // One oversized dictionary is protected from small-source eviction.
    const cache=new CitationCache();
    function citation(id) {
        let lo=0,hi=headers.length;
        while(lo<hi){const m=(lo+hi)>>1;if(headers[m].first_rid<=id)lo=m+1;else hi=m;}
        const h=headers[lo-1];
        if(!h || id>=h.first_rid+h.n){fail(`citation id ${id} outside groups`);return 'missing';}
        const group=cache.get(h.ref_rid,()=>{
            const g=groupStmt.get(h.ref_rid);
            return expandCitationGroups([{...g,locators:new Uint8Array(g.locators)}]);
        });
        const c=group[id-h.first_rid];return `${c.ref_rid}\0${c.locator}`;
    }
    const oldCites=oldDb.prepare('SELECT lr.reference_rid AS ref,lr.locator AS loc FROM lemma_reference lr JOIN lemmas l ON l.rowid=lr.lemma_rid WHERE l.id=?');
    const shackleRid=oldDb.prepare(`SELECT rowid FROM "references" WHERE id='shackle-auto'`).get()?.rowid;
    let checked=0,moved=0,bad=0;
    for(const r of newDb.prepare('SELECT rowid AS rid,cites FROM lem WHERE cites IS NOT NULL').iterate()){
        const id=ids.idOf(r.rid),got=readVarints(new Uint8Array(r.cites)).map(citation).sort();
        const want=oldCites.all(id).map(c=>`${c.ref}\0${c.loc}`).sort();checked++;
        if(JSON.stringify(got)!==JSON.stringify(want)){
            const gr=got.map(v=>v.split('\0')[0]).sort(),wr=want.map(v=>v.split('\0')[0]).sort();
            if(JSON.stringify(gr)===JSON.stringify(wr)&&gr.includes(String(shackleRid)))moved++;
            else{bad++;if(bad<=5)fail(`cites mismatch for ${id}`);}
        }
    }
    console.log(`citation cache ${JSON.stringify({...cache.stats,smallBudgetBytes:cache.budget,oversizedSlots:1})}`);
    if(!bad)ok(`citation edges parity across ${checked} lemmas (${moved} shackle locator moves)`);

}

// ---- 4. children blobs ----------------------------------------------------

{

    const children=oldDb.prepare('SELECT id FROM lemmas WHERE origin_lemma_id=? ORDER BY "order",rowid');
    const oldParents=oldDb.prepare('SELECT COUNT(DISTINCT origin_lemma_id) AS n FROM lemmas WHERE origin_lemma_id IS NOT NULL').get().n;
    let checked=0,matched=0;
    for(const r of newDb.prepare('SELECT rowid AS rid,children FROM lem WHERE children IS NOT NULL').iterate()){
        const pid=ids.idOf(r.rid),want=children.all(pid).map(v=>v.id);
        const got=readVarints(new Uint8Array(r.children)).map(k=>ids.idOf(k));
        eq(got,want,`children of ${pid}`);checked++;if(want.length)matched++;
    }
    if(matched!==oldParents)fail(`children: ${oldParents-matched} parents missing blobs`);
    ok(`children blobs parity across ${checked} parents`);

}

// ---- 5. flags: section + loan-source --------------------------------------

{
	const oldSections = new Set(
		oldDb.prepare(`SELECT id FROM lemmas WHERE id GLOB '[0-9]*-[0-9]*'`).all().map((r) => r.id)
	);
	const oldLoanSources = new Set(
		oldDb
			.prepare(`SELECT DISTINCT origin_lemma_id AS id FROM lemmas WHERE relation = 'borrowed'`)
			.all()
			.map((r) => r.id)
	);
	let badS = 0;
	let badL = 0;
	for (const r of newDb.prepare('SELECT rowid AS rid, flags FROM lem').iterate()) {
		const id = ids.idOf(r.rid);
		if (!!(r.flags & FLAG_SECTION) !== oldSections.has(id)) badS++;
		if (!!(r.flags & FLAG_LOAN_SOURCE) !== oldLoanSources.has(id)) badL++;
	}
	if (badS) fail(`${badS} section flags wrong`);
	if (badL) fail(`${badL} loan-source flags wrong`);
	if (!badS && !badL) ok('section + loan-source flags parity');
}

// ---- 6. aliases -----------------------------------------------------------

{

    const target=oldDb.prepare('SELECT l.id AS target FROM lemma_aliases a JOIN lemmas l ON l.rowid=a.lemma_rid WHERE a.alias=?');
    const miscLookup=newDb.prepare('SELECT 1 FROM aliases_misc WHERE alias=?');
    const total=oldDb.prepare('SELECT COUNT(*) AS n FROM lemma_aliases').get().n;
    let bad=0,checked=0;
    const check=(alias,rid)=>{checked++;const want=target.get(alias)?.target;if(want==null||ids.idOf(rid)!==want){bad++;if(bad<=5)fail(`alias ${alias} → ${ids.idOf(rid)} != ${want??'missing'}`);}};
    for(const group of newDb.prepare('SELECT prefix,data FROM aliases').iterate()){
        const values=readVarints(new Uint8Array(group.data));let m=0;
        if(values.length%2)fail(`odd alias group ${group.prefix}`);
        for(let i=0;i+1<values.length;i+=2){
            if(i&&values[i]===0)fail(`duplicate alias in group ${group.prefix}`);
            m+=values[i];const alias=`${group.prefix}-${m}`;
            if(miscLookup.get(alias))fail(`alias duplicated across tables: ${alias}`);
            check(alias,values[i+1]);
        }
    }
    for(const r of newDb.prepare('SELECT alias,lemma_rid FROM aliases_misc').iterate())check(r.alias,r.lemma_rid);
    if(checked!==total)fail(`alias count ${checked} vs ${total}`);
    if(!bad)ok(`alias resolution parity across ${checked} aliases`);

}

// ---- 7. alignment blobs ---------------------------------------------------

{

    const cellDict=readCellDict(new Uint8Array(newDb.prepare('SELECT data FROM cells').get().data));
    const oldAlign=oldDb.prepare('SELECT a.pos,a.pair_id,a.context_id FROM alignment a JOIN lemmas l ON l.rowid=a.form_rid WHERE l.id=? ORDER BY a.pos');
    let total=0,checked=0;
    for(const r of newDb.prepare('SELECT form_rid,segs FROM alignment ORDER BY form_rid').iterate()){
        if(total++%97)continue;
        const id=ids.idOf(r.form_rid),got=readVarints(new Uint8Array(r.segs)).map(c=>[cellDict[c-1].pairId,cellDict[c-1].ctxId]);
        eq(got,oldAlign.all(id).map(a=>[a.pair_id,a.context_id]),`alignment of ${id}`);checked++;
    }
    const nOld=oldDb.prepare('SELECT COUNT(DISTINCT form_rid) c FROM alignment').get().c;
    if(total!==nOld)fail(`alignment form count ${total} vs ${nOld}`);
    ok(`alignment blob parity on ${checked} sampled forms (${total} total)`);

}

// ---- 8. corr_lang2 + clade rollup reconstruction --------------------------

{

    const cellDict=readCellDict(new Uint8Array(newDb.prepare('SELECT data FROM cells').get().data));
    const langClade=new Map(oldDb.prepare('SELECT rowid AS rid,clade FROM languages').all().map(r=>[r.rid,r.clade]));
    // Prefixes are small; all cell collections are bounded to one (proto, segment).
    const prefixes=new Map();
    for(const [db,table] of [[oldDb,'corr_lang'],[oldDb,'corr'],[newDb,'corr_lang2']])
        for(const r of db.prepare(`SELECT DISTINCT proto_rid,etymon_sid FROM ${table}`).iterate())prefixes.set(`${r.proto_rid}|${r.etymon_sid}`,[r.proto_rid,r.etymon_sid]);
    const oldGroup=oldDb.prepare(`SELECT c.lang_rid,c.pair_id,c.context_id,c.n,l.id AS ex
        FROM corr_lang c JOIN lemmas l ON l.rowid=c.example_rid WHERE c.proto_rid=? AND c.etymon_sid=?`);
    const newGroup=newDb.prepare('SELECT lang_rid,data FROM corr_lang2 WHERE proto_rid=? AND etymon_sid=?');
    const oldRoll=oldDb.prepare(`SELECT d.name AS clade,c.pair_id,c.context_id,c.n,l.id AS ex
        FROM corr c JOIN clades d ON d.id=c.clade_rid JOIN lemmas l ON l.rowid=c.example_rid
        WHERE c.proto_rid=? AND c.etymon_sid=?`);
    let checked=0,bad=0,rollCells=0,rollBad=0;
    for(const [prefix,args] of prefixes){
        const wantGroups=new Map();
        for(const r of oldGroup.iterate(...args)){
            if(!wantGroups.has(r.lang_rid))wantGroups.set(r.lang_rid,[]);
            wantGroups.get(r.lang_rid).push(`${r.pair_id},${r.context_id},${r.n},${r.ex}`);
        }
        const gotRoll=new Map();
        for(const r of newGroup.iterate(...args)){
            const cells=readCorrCells(new Uint8Array(r.data));
            const got=cells.map(c=>`${cellDict[c.cellId-1].pairId},${cellDict[c.cellId-1].ctxId},${c.n},${ids.idOf(c.exampleRid)}`).sort();
            const want=(wantGroups.get(r.lang_rid)??[]).sort();
            if(JSON.stringify(got)!==JSON.stringify(want)){bad++;if(bad<=3)fail(`corr_lang group ${prefix}|${r.lang_rid}`);}
            wantGroups.delete(r.lang_rid);checked++;
            for(const c of cells){
                const cell=cellDict[c.cellId-1],key=`${langClade.get(r.lang_rid)}|${cell.pairId}|${cell.ctxId}`;
                const ex=ids.idOf(c.exampleRid),cur=gotRoll.get(key);
                if(!cur)gotRoll.set(key,{n:c.n,ex});else{cur.n+=c.n;if(ex<cur.ex)cur.ex=ex;}
            }
        }
        if(wantGroups.size)fail(`corr_lang: ${wantGroups.size} old groups missing in ${prefix}`);
        let wanted=0;
        for(const r of oldRoll.iterate(...args)){
            const key=`${r.clade}|${r.pair_id}|${r.context_id}`,got=gotRoll.get(key);wanted++;
            if(!got||got.n!==r.n||got.ex!==r.ex){rollBad++;if(rollBad<=3)fail(`corr rollup ${prefix}|${key}`);}
            gotRoll.delete(key);
        }
        if(gotRoll.size)fail(`corr rollup: ${gotRoll.size} extra cells in ${prefix}`);
        rollCells+=wanted;
    }
    if(!bad)ok(`corr_lang2 parity across ${checked} groups`);
    if(!rollBad)ok(`corr clade rollup reconstruction matches old corr (${rollCells} cells)`);

}

// ---- 9. concepts ----------------------------------------------------------

{

    const links=oldDb.prepare('SELECT l.id AS lid FROM lemma_concept lc JOIN lemmas l ON l.rowid=lc.lemma_rid WHERE lc.concept_id=?');
    let checked=0;
    for(const r of newDb.prepare('SELECT id,rids FROM concepts WHERE rids IS NOT NULL').iterate()){
        const got=readDeltas(new Uint8Array(r.rids)).map(rid=>ids.idOf(rid)).sort();
        eq(got,links.all(r.id).map(r=>r.lid).sort(),`concept ${r.id}`);checked++;
    }
    ok(`concept link parity across ${checked} concepts`);

}

// ---- 10. per-language lex order + derivation + meta ------------------------

{
	const langs = oldDb.prepare('SELECT rowid AS rid, id FROM languages').all();
	let checked = 0;
	for (const lang of langs) {
		const want = oldDb
			.prepare('SELECT id FROM lemmas WHERE language_id = ? ORDER BY "order", rowid')
			.all(lang.id)
			.map((r) => r.id);
		const blob = newDb.prepare('SELECT lex FROM languages WHERE rowid = ?').get(lang.rid)?.lex;
		const got = blob ? readVarints(new Uint8Array(blob)).map((rid) => ids.idOf(rid)) : [];
		eq(got, want, `lex order for ${lang.id}`);
		checked++;
	}
	ok(`per-language lex order parity across ${checked} languages`);


    const oldEdges=oldDb.prepare('SELECT child_id,parent_id,kind,rank,pos,note FROM edges ORDER BY rowid').iterate();
    const newEdges=newDb.prepare('SELECT child_rid,parent_rid,kind,rank,pos,note FROM edges ORDER BY rowid').iterate();
    const KIND_CODE={reflex:1,variant:2,borrowed:3,component:5,derived:6};let edgeCount=0;
    while(true){
        const oi=oldEdges.next(),ni=newEdges.next();
        if(oi.done||ni.done){if(oi.done!==ni.done)fail('typed edge count differs');oldEdges.return();newEdges.return();break;}
        const o=oi.value,n=ni.value;
        eq([ids.idOf(n.child_rid),ids.idOf(n.parent_rid),n.kind,n.rank,n.pos??null,n.note??null],
           [o.child_id,o.parent_id,KIND_CODE[o.kind],o.rank,o.pos??null,o.note||null],`typed edge ${edgeCount}`);edgeCount++;
    }
    ok(`typed-edge parity (${edgeCount} edges)`);

	eq(
		newDb.prepare('SELECT key, value FROM meta ORDER BY key').all(),
		oldDb.prepare('SELECT key, value FROM meta ORDER BY key').all(),
		'meta counts'
	);
	ok('meta counts parity');
}

// ---- 11. entries default page via the partial index ------------------------

{
	const want = oldDb
		.prepare(
			`SELECT id FROM lemmas INDEXED BY idx_entries_order
			 WHERE redirect_to IS NULL AND (
			   (origin_lemma_id IS NULL AND relation IS NOT 'unlinked') OR
			   (language_id = 'Indo-Aryan' AND etymology IS NOT NULL) OR
			   (language_id = 'PIr' AND relation = 'reflex')
			 )
			 ORDER BY "order" LIMIT 50 OFFSET 100`
		)
		.all()
		.map((r) => r.id);
	const got = newDb
		.prepare(
			`SELECT rowid AS rid FROM lem INDEXED BY idx_entries_ord
			 WHERE (flags & 128) != 0 AND link_rid IS NULL
			 ORDER BY ord LIMIT 50 OFFSET 100`
		)
		.all()
		.map((r) => ids.idOf(r.rid));
	eq(got, want, 'entries default page');
	ok('entries default page parity (partial index usable)');
}

// ---- 12. per-reference lex order + language rollup -------------------------

{

    const refs=oldDb.prepare('SELECT rowid AS rid,id FROM "references" ORDER BY rowid').all();
    const knownLangIds=new Set(oldDb.prepare('SELECT id FROM languages').all().map(r=>r.id));
    const langNameByRid=new Map(newDb.prepare('SELECT rowid AS rid,id FROM languages').all().map(r=>[r.rid,r.id]));
    // One ordered pass avoids one full lemma_reference scan per bibliography entry.
    const ordered=oldDb.prepare(`SELECT DISTINCT lr.reference_rid AS ref,l.id,l."order" AS ord,l.rowid AS rid,l.language_id AS lang
        FROM lemma_reference lr JOIN lemmas l ON l.rowid=lr.lemma_rid WHERE l.redirect_to IS NULL
        ORDER BY lr.reference_rid,l."order",l.rowid`).iterate();
    const refLex=newDb.prepare('SELECT lex,langs FROM ref_lex WHERE ref_rid=?');
    let current=ordered.next(),checkedRefs=0,checkedLangs=0;
    for(const ref of refs){
        const want=[],wantLangs=new Map();
        while(!current.done && current.value.ref===ref.rid){
            const r=current.value;want.push(r.id);
            if(r.lang&&knownLangIds.has(r.lang))wantLangs.set(r.lang,(wantLangs.get(r.lang)??0)+1);
            current=ordered.next();
        }
        const row=refLex.get(ref.rid),got=row?readVarints(new Uint8Array(row.lex)).map(rid=>ids.idOf(rid)):[];
        eq(got,want,`ref_lex order for ${ref.id}`);checkedRefs++;
        const gotLangs=new Map(readVarintPairs(row?new Uint8Array(row.langs):null).map(([rid,n])=>[langNameByRid.get(rid),n]));
        eq([...gotLangs.entries()].sort(),[...wantLangs.entries()].sort(),`ref_lex langs for ${ref.id}`);checkedLangs++;
    }
    if(!current.done)fail('citation rows refer to missing reference');ordered.return();
    ok(`per-reference lex + language rollup parity across ${checkedRefs} references (${checkedLangs} rollups)`);

}

// ---- 13. structured article-text dictionaries ------------------------------

{

    const oldText=oldDb.prepare(`SELECT l.id,t.pos,t.kind,t.format,t.content,t.reference_rid,t.locator,t.also
        FROM lemma_text t JOIN lemmas l ON l.rowid=t.lemma_rid WHERE l.id=? AND t.pos=?`);
    let checked=0;
    for(const r of newDb.prepare(`SELECT t.lemma_rid,t.pos,tk.txt AS kind,tf.txt AS format,
        tc.txt AS content,t.ref_rid AS reference_rid,tl.txt AS locator,t.also FROM texts t
        JOIN text_kinds tk ON tk.rowid=t.kind_rid JOIN text_formats tf ON tf.rowid=t.format_rid
        JOIN text_contents tc ON tc.rowid=t.content_rid LEFT JOIN text_locators tl ON tl.rowid=t.locator_rid`).iterate()){
        const got={id:ids.idOf(r.lemma_rid),pos:r.pos,kind:r.kind,format:r.format,content:r.content,reference_rid:r.reference_rid,locator:r.locator,also:r.also};
        eq(got,oldText.get(got.id,got.pos),`structured article text ${got.id}:${got.pos}`);checked++;
    }
    const expected=oldDb.prepare('SELECT COUNT(*) AS n FROM lemma_text').get().n;
    if(checked!==expected)fail(`structured text count ${checked} vs ${expected}`);
    ok(`structured article-text parity across ${checked} blocks`);

}

console.log(failures ? `\n${failures} FAILURES` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
