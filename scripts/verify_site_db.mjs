#!/usr/bin/env node
/**
 * Check that the site database holds everything in the compact database it was made from:
 *
 *     node scripts/verify_site_db.mjs COMPACT.db SITE.db
 *
 * scripts/site_db.py writes the site database; this reads both with the code that the site and the
 * parity checks use, so an error in either codec shows up here too. It compares every word, id,
 * citation, text, link, comparison, alignment, meaning and date, and the lists that searches rely on.
 */
import Database from 'better-sqlite3';
import * as compact from './compact_codec.ts';
import * as site from '../src/lib/dbCodec.ts';
import { wordKeys, wordSpellings } from '../src/lib/spelling.ts';
import { foldedWords } from '../src/lib/unicodeSearch.ts';

const [compactPath, sitePath] = process.argv.slice(2);
if (!compactPath || !sitePath) {
	console.error('usage: verify_site_db.mjs COMPACT.db SITE.db');
	process.exit(2);
}
const old = new Database(compactPath, { readonly: true });
const now = new Database(sitePath, { readonly: true });
const all = (db, sql, ...params) => db.prepare(sql).raw().all(...params);
const each = (db, sql, ...params) => db.prepare(sql).raw().iterate(...params);
const mapOf = (db, sql) => new Map(all(db, sql));

const t0 = performance.now();
let checked = 0;
let wrong = 0;
/** Compare two values; bytes and lists by content. */
function same(a, b, what) {
	checked++;
	if (a === b || (a ?? null) === (b ?? null)) return;
	if (a && b && typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b)) return;
	if (++wrong <= 20) console.error(`${what()}: ${JSON.stringify(b)?.slice(0, 200)} instead of ${JSON.stringify(a)?.slice(0, 200)}`);
}
const report = (part) =>
	console.log(`${((performance.now() - t0) / 1000).toFixed(1).padStart(6)} s  ${part}: ${checked.toLocaleString('en')} comparisons, ${wrong} wrong`);

// ── words, their ids and what they cite ─────────────────────────────────────
const [[count]] = all(old, 'SELECT COUNT(*) FROM lem');
same(count, all(now, 'SELECT COUNT(*) FROM lem_core')[0][0], () => 'number of words');
/** compact rowid → rid in the site database */
const ridOf = new Int32Array(count + 1);
for (const [rowid, ord] of each(old, 'SELECT rowid, ord FROM lem')) ridOf[rowid] = ord;
const oldIds = new compact.IdIndex(
	new Uint8Array(all(old, 'SELECT data FROM ids')[0][0]),
	all(old, 'SELECT id FROM ids_misc ORDER BY rank').map(([id]) => id)
);
const idOf = [''];
for (const [data] of each(now, 'SELECT data FROM ids ORDER BY chunk')) for (const id of site.decodeIdChunk(data)) idOf.push(id);

const oldTag = mapOf(old, 'SELECT rowid, txt FROM tags');
const oldTagset = new Map(all(old, 'SELECT rowid, data FROM tagsets').map(([rid, data]) => [rid, compact.readVarints(data).map((t) => oldTag.get(t))]));
const newTag = mapOf(now, 'SELECT rowid, txt FROM tags');
const oldCogset = mapOf(old, 'SELECT rowid, txt FROM cogsets');
const newCogset = mapOf(now, 'SELECT rowid, txt FROM cogsets');
const oldRef = mapOf(old, 'SELECT rowid, id FROM "references"');
const newRef = mapOf(now, 'SELECT rowid, id FROM "references"');
/** citation number → [source, locator] */
const oldCite = [null];
for (const [ref, first, n, locators] of all(old, 'SELECT ref_rid, first_rid, n, locators FROM cites ORDER BY first_rid'))
	compact.readFrontCoded(locators, n).forEach((locator, i) => (oldCite[first + i] = [oldRef.get(ref), locator]));

const column = Object.fromEntries(site.LEM_COLUMNS.split(/,\s*/).map((name, i) => [name, i]));
const wordsOfLanguage = new Map();
const wordsOfSource = new Map();
const listed = [];
const brief = new Array(count + 1); // rid → what links repeat of a word
const redirected = new Set();
const taggedLoans = new Set();
const families = [];
const variants = [];
const append = (map, key, value) => map.get(key)?.push(value) ?? map.set(key, [value]);
{
	const rows = each(now, `SELECT ${site.LEM_COLUMNS} FROM lem ORDER BY rid`);
	for (const o of each(
		old,
		`SELECT rowid, ord, word, gloss, native, phonemic, notes, lang_rid, origin_rid, etymon_rid, link_rid,
		        tagset_rid, cogset_rid, clades_mask, counts, flags, cites, children FROM lem ORDER BY ord`
	)) {
		const [rowid, rid, word, gloss, native, phonemic, notes, lang, origin, etymon, link, tagset, cogset, mask, counts, flags, cites, children] = o;
		const { value: n } = rows.next();
		const at = (name) => () => `${name} of word ${rid} (${idOf[rid]})`;
		const get = (name) => n[column[name]];
		same(rid, get('rid'), at('row'));
		same(oldIds.idOf(rowid), idOf[rid], at('id'));
		for (const [name, value] of Object.entries({ word, gloss, native: native || null, phonemic, notes, lang_rid: lang, clades_mask: mask, counts, flags }))
			same(value, get(name), at(name));
		for (const [name, target] of Object.entries({ origin_rid: origin, etymon_rid: etymon, link_rid: link }))
			same(target === null ? null : ridOf[target], get(name), at(name));
		same(tagset === null ? [] : oldTagset.get(tagset), site.readVarints(get('tags')).map((t) => newTag.get(t)), at('tags'));
		same(oldCogset.get(cogset), newCogset.get(get('cogset_rid')), at('cognate set'));
		const citations = site.citationsOf({ refs: get('refs'), locs: get('locs') }).map((c) => [newRef.get(c.ref), c.locator]);
		same(compact.readVarints(cites).map((c) => oldCite[c]), citations, at('citations'));
		same(compact.readVarints(children).map((c) => ridOf[c]).sort((a, b) => a - b), site.readChildren(rid, get('children')), at('children'));
		brief[rid] = [idOf[rid], word, gloss, lang, origin === null ? null : ridOf[origin], counts, flags];
		if (lang !== null) append(wordsOfLanguage, lang, rid);
		// a source's list leaves out retired entries that only point elsewhere
		if (link === null) for (const source of new Set(citations.map(([source]) => source))) append(wordsOfSource, source, rid);
		if (flags & site.FLAG_ENTRY && link === null) listed.push(rid);
		families.push(origin !== null ? ridOf[origin] : flags & site.FLAG_ENTRY ? rid : 0);
		if ((flags & site.RELATION) === site.REL_VARIANT) variants.push(rid);
		if (link !== null) redirected.add(rid);
		if (tagset !== null && oldTagset.get(tagset).some((tag) => tag === 'loanword' || tag.startsWith('loan:'))) taggedLoans.add(rid);
	}
}
report('words');

const setting = mapOf(now, 'SELECT key, value FROM meta');
for (const [key, value] of all(old, 'SELECT key, value FROM meta')) same(value, setting.get(key), () => `total ${key}`);
const bucket = now.prepare('SELECT data FROM id_lookup WHERE bucket = ?').pluck();
const aliasPart = now.prepare('SELECT first, data FROM aliases WHERE prefix = ? AND first <= ? ORDER BY first DESC LIMIT 1').raw();
const miscAlias = now.prepare('SELECT rid FROM aliases_misc WHERE alias = ?').pluck();
/** The word an id leads to, as the site finds it: retired ids first. */
function find(id) {
	const retired = miscAlias.get(id);
	if (retired) return retired;
	const key = site.aliasKey(id);
	const part = key && aliasPart.get(key.prefix, key.number);
	const rid = part && site.aliasLookup(part[1], part[0], key.number);
	if (rid) return rid;
	const slot = site.idSlot(id, setting.get('id_bits'), setting.get('check_bits'));
	return site.idCandidates(bucket.get(slot.bucket), slot.check).find((candidate) => idOf[candidate] === id) ?? null;
}
const retired = new Set();
for (const [prefix, data] of each(old, 'SELECT prefix, data FROM aliases')) {
	const values = compact.readVarints(data);
	for (let i = 0, n = 0; i < values.length; i += 2) {
		n += values[i];
		const id = `${prefix}-${n}`;
		retired.add(id);
		// one in eight is enough here: each lookup unpacks a list of 512
		if (i % 16 === 0) same(ridOf[values[i + 1]], find(id), () => `retired id ${id}`);
	}
}
for (const [id, rowid] of all(old, 'SELECT alias, lemma_rid FROM aliases_misc')) {
	retired.add(id);
	same(ridOf[rowid], find(id), () => `retired id ${id}`);
}
for (let rid = 1; rid <= count; rid += count > 2e6 ? 7 : 2)
	if (!retired.has(idOf[rid])) same(rid, find(idOf[rid]), () => `lookup of ${idOf[rid]}`);
report('ids');

// ── texts ───────────────────────────────────────────────────────────────────
{
	const [oldKind, newKind, oldFormat, newFormat] = [
		[old, 'text_kinds'], [now, 'text_kinds'], [old, 'text_formats'], [now, 'text_formats']
	].map(([db, table]) => mapOf(db, `SELECT rowid, txt FROM ${table}`));
	const content = mapOf(now, 'SELECT key, txt FROM texts WHERE txt IS NOT NULL');
	const refsOf = now.prepare('SELECT refs, locs FROM lem WHERE rid = ?');
	const texts = new Map(); // rid → its texts
	const whole = new Map(); // rid → parts of the etymology
	let own = [0, []];
	const others = (also, refs) => JSON.parse(also ?? '[]').flatMap(([ref, locator]) => [refs.get(ref), locator || null]);
	for (const [key, kind, format, main, txt, copyOf, cite, ref, locator, also] of each(
		now, 'SELECT key, kind_rid, format_rid, main, txt, same_as, cite, ref_rid, locator, also FROM texts ORDER BY key'
	)) {
		const rid = Math.floor(key / site.SLOTS);
		const text = txt ?? content.get(copyOf);
		if (main) append(whole, rid, text);
		if (main === 2) continue;
		let source = [ref === null ? null : newRef.get(ref), locator];
		if (cite !== null) {
			if (own[0] !== rid) own = [rid, site.citationsOf(refsOf.get(rid))];
			source = [newRef.get(own[1][cite].ref), own[1][cite].locator || null];
		}
		append(texts, rid, [newKind.get(kind), newFormat.get(format), text, ...source, ...others(also, newRef)]);
	}
	const seen = new Map();
	for (const [rowid, kind, format, text, ref, locator, also] of each(
		old,
		`SELECT t.lemma_rid, t.kind_rid, t.format_rid, c.txt, t.ref_rid, l.txt, t.also FROM texts t
		   JOIN text_contents c ON c.rowid = t.content_rid LEFT JOIN text_locators l ON l.rowid = t.locator_rid
		  ORDER BY t.lemma_rid, t.pos`
	)) {
		const rid = ridOf[rowid];
		const i = seen.get(rid) ?? 0;
		seen.set(rid, i + 1);
		const source = [ref === null ? null : oldRef.get(ref), locator || null, ...others(also, oldRef)];
		same([oldKind.get(kind), oldFormat.get(format), text, ...source], texts.get(rid)?.[i], () => `text ${i} of ${idOf[rid]}`);
	}
	for (const [rid, list] of texts) same(seen.get(rid), list.length, () => `number of texts of ${idOf[rid]}`);
	let etymologies = 0;
	for (const [rowid, text] of each(old, 'SELECT l.rowid, e.txt FROM lem l JOIN etymologies e ON e.rowid = l.etymology_rid')) {
		const rid = ridOf[rowid];
		if (text) etymologies++;
		// some differ from their text only in the spaces around it
		if (text) same(text.trim(), whole.get(rid)?.join('<!--addendum-->').trim(), () => `etymology of ${idOf[rid]}`);
	}
	same(etymologies, whole.size, () => 'number of etymologies');
}
report('texts');

// ── links between words, and what is repeated beside them ───────────────────
{
	const links = new Map();
	for (const [child, parent, ...rest] of each(old, 'SELECT child_rid, parent_rid, kind, rank, pos, note FROM edges ORDER BY rowid'))
		append(links, ridOf[child], [ridOf[parent], ...rest]);
	const found = new Map();
	const down = [];
	for (const [key, parent, kind, rank, pos, note, ...shown] of each(now, 'SELECT * FROM edges ORDER BY key')) {
		const child = Math.floor(key / site.SLOTS);
		append(found, child, [parent, kind, rank, pos, note]);
		same(brief[parent], shown, () => `parent ${idOf[parent]} shown for ${idOf[child]}`);
		down.push([parent, key, kind, rank]);
	}
	same(links.size, found.size, () => 'words with links');
	for (const [child, list] of links) same(list, found.get(child), () => `links of ${idOf[child]}`);
	down.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	let i = 0;
	for (const [key, edge, kind, rank, ...shown] of each(now, 'SELECT * FROM edges_down ORDER BY key')) {
		same(down[i++], [Math.floor(key / site.SLOTS), edge, kind, rank], () => `link ${key} to a child`);
		const child = Math.floor(edge / site.SLOTS);
		same(brief[child], shown, () => `child ${idOf[child]} shown for ${idOf[Math.floor(key / site.SLOTS)]}`);
	}
	same(down.length, i, () => 'number of links to children');
	for (const [rid, ...shown] of each(now, 'SELECT * FROM far_origins')) same(brief[brief[rid][4]], shown, () => `origin shown for ${idOf[rid]}`);

	const comparisons = new Map(
		all(old, 'SELECT * FROM comparisons').map(([id, entry, compared, relation, direction, confidence, ref, ...rest]) => [
			id, [ridOf[entry], ridOf[compared], relation, direction, confidence, oldRef.get(ref), ...rest]
		])
	);
	const compared = new Set();
	const side = (rid) => brief[rid].slice(0, 4);
	for (const [key, id, other, relation, direction, confidence, ref, locator, evidence, ...shown] of each(now, 'SELECT * FROM comparisons')) {
		const entry = Math.floor(key / site.SLOTS);
		same(comparisons.get(id), [entry, other, relation, direction, confidence, newRef.get(ref), locator, evidence], () => `comparison ${id}`);
		same([...side(entry), ...side(other)], shown, () => `words shown for comparison ${id}`);
		compared.add(`${other} ${key}`);
		comparisons.delete(id);
	}
	same(0, comparisons.size, () => 'comparisons left out');
	for (const [key, comparison] of each(now, 'SELECT key, comparison FROM compared'))
		same(true, compared.delete(`${Math.floor(key / site.SLOTS)} ${comparison}`), () => `comparison ${comparison} from its other side`);
	same(0, compared.size, () => 'comparisons not listed for their other side');
}
report('links and comparisons');

// ── sound alignments ────────────────────────────────────────────────────────
{
	const symbol = mapOf(old, 'SELECT id, value FROM symbols');
	const oldPair = new Map(all(old, 'SELECT id, etymon_sid, reflex_sid, change_sid FROM align_pair').map(([id, ...sids]) => [id, sids.map((s) => symbol.get(s))]));
	const newPair = new Map(all(now, 'SELECT id, etymon, reflex, change FROM align_pair').map(([id, ...pair]) => [id, pair]));
	const cells = compact.readCellDict(new Uint8Array(all(old, 'SELECT data FROM cells')[0][0]));
	let n = 0;
	const segments = now.prepare('SELECT segs FROM alignment WHERE rid = ?').pluck();
	for (const [rowid, segs] of each(old, 'SELECT form_rid, segs FROM alignment')) {
		const pairs = site.readVarints(segments.get(ridOf[rowid])).map((id) => newPair.get(id));
		same(compact.readVarints(segs).map((c) => oldPair.get(cells[c - 1].pairId)), pairs, () => `alignment of ${idOf[ridOf[rowid]]}`);
		n++;
	}
	same(n, all(now, 'SELECT COUNT(*) FROM alignment')[0][0], () => 'number of alignments');
	same(
		all(old, 'SELECT proto_rid, value, total FROM corr_seg JOIN symbols ON id = etymon_sid ORDER BY 1, 2'),
		all(now, 'SELECT proto_rid, seg, total FROM corr_seg ORDER BY 1, 2'), () => 'sounds of the ancestor languages'
	);
}
report('sound alignments');

// ── meanings ────────────────────────────────────────────────────────────────
{
	const columns = all(old, "SELECT name FROM pragma_table_info('concepts') WHERE name != 'rids'").join(', ');
	same(all(old, `SELECT ${columns} FROM concepts ORDER BY id`), all(now, `SELECT ${columns} FROM concepts ORDER BY id`), () => 'meanings');
	const forms = mapOf(now, 'SELECT concept_id, data FROM concept_forms');
	const etyma = mapOf(now, 'SELECT concept_id, data FROM concept_etyma');
	const conceptsOf = new Map();
	for (const [concept, rids] of all(old, 'SELECT id, rids FROM concepts WHERE rids IS NOT NULL ORDER BY name, id')) {
		const words = compact.readDeltas(rids).map((r) => ridOf[r]).sort((a, b) => a - b);
		same(words, site.readDeltas(forms.get(concept)), () => `words of meaning ${concept}`);
		const languages = new Map();
		for (const rid of words) {
			append(conceptsOf, rid, concept);
			const [, , , lang, origin, , flags] = brief[rid];
			if ((flags & site.RELATION) !== site.REL_UNLINKED) append(languages, origin ?? rid, lang);
		}
		const values = [];
		let previous = 0;
		for (const [rid, langs] of [...languages].sort((a, b) => a[0] - b[0])) {
			values.push(rid - previous, langs.length, new Set(langs).size);
			previous = rid;
		}
		same(values, site.readVarints(etyma.get(concept)), () => `headwords of meaning ${concept}`);
	}
	const rows = all(now, 'SELECT rid, data FROM form_concepts');
	same(conceptsOf.size, rows.length, () => 'words with a meaning');
	for (const [rid, data] of rows) same(conceptsOf.get(rid), site.readVarints(data), () => `meanings of ${idOf[rid]}`);
}
report('meanings');

// ── the texts that dictionaries cite ────────────────────────────────────────
{
	const of = "id, title, author, kind, year_from, year_to, circa, date_source, note, tags";
	const texts = new Map(all(old, `SELECT rowid, language_id, ${of} FROM cited_texts`).map(([rowid, ...text]) => [rowid, text]));
	const stored = all(now, `SELECT l.id, ${of.replace('id', 't.id')}, words, firsts FROM cited_texts t LEFT JOIN languages l ON l.rowid = lang_rid ORDER BY t.rowid`);
	const byId = new Map(stored.map((text) => [text[1], text.slice(0, -2)]));
	same(texts.size, stored.length, () => 'number of cited texts');
	for (const [, text] of texts) same(text, byId.get(text[1]), () => `cited text ${text[1]}`);
	const years = (text) => text.slice(5, 7);
	/** Undated texts are last, and of the others the one that was surely there first. */
	const later = (a, b) => (a[1] === null) - (b[1] === null) || a[1] - b[1] || a[0] - b[0];
	for (let i = 1; i < stored.length; i++) same(true, later(years(stored[i - 1]), years(stored[i])) <= 0, () => `place of cited text ${stored[i][1]}`);
	const [cited, first] = [new Map(), new Map()];
	const found = new Map(all(now, 'SELECT rid, texts, year_from, year_to FROM attestations').map(([rid, ...rest]) => [rid, rest]));
	const words = all(old, 'SELECT lemma_rid, year_from, year_to, texts FROM attestations').map(([rowid, ...rest]) => [ridOf[rowid], ...rest]);
	same(words.length, found.size, () => 'words that are cited from texts');
	const earliest = (list) => (list.length ? Math.min(...list) : null);
	for (const [rid, from, to, data] of words.sort((a, b) => a[0] - b[0])) {
		const own = compact.readVarints(data).map((rowid) => texts.get(rowid));
		const [numbers, start, end] = found.get(rid) ?? [];
		const read = site.readVarints(numbers).map((number) => stored[number - 1]);
		same(own.map((text) => text[1]), read.map((text) => text[1]), () => `texts of ${idOf[rid]}`);
		const dated = read.map(years).filter(([, last]) => last !== null);
		const said = end === null ? [0, 1].map((i) => earliest(dated.map((range) => range[i]))) : [start, end];
		same([from, to], said, () => `years of ${idOf[rid]}`);
		if (redirected.has(rid)) continue;
		for (const text of own) append(cited, text[1], rid);
		if (years(own[0])[1] !== null) for (const text of own) if (!later(years(text), years(own[0]))) append(first, text[1], rid);
	}
	const total = (lists, id) => lists.get(id)?.length ?? 0;
	for (const [, id, ...text] of stored) same([total(cited, id), total(first, id)], text.slice(-2), () => `words counted for ${id}`);
	for (const [table, wanted] of [['text_lex', cited], ['text_firsts', first]]) {
		const lists = new Map();
		for (const [part, data] of all(now, `SELECT part, data FROM ${table} ORDER BY part`)) {
			const { 1: id } = stored[Math.floor(part / site.LIST_PART) - 1];
			for (const rid of site.readDeltas(data)) append(lists, id, rid);
		}
		same(wanted.size, lists.size, () => `lists in ${table}`);
		for (const [id, rids] of wanted) same(rids, lists.get(id), () => `${table} of ${id}`);
	}
}
report('cited texts');

// ── lists ───────────────────────────────────────────────────────────────────
{
	const lists = (table) => {
		const out = new Map();
		for (const [part, data] of each(now, `SELECT part, data FROM ${table} ORDER BY part`)) {
			const owner = Math.floor(part / site.LIST_PART);
			if (!out.has(owner)) out.set(owner, []);
			for (const rid of site.readDeltas(data)) out.get(owner).push(rid);
		}
		return out;
	};
	const compare = (wanted, table, name) => {
		const found = lists(table);
		same(wanted.size, found.size, () => `lists in ${table}`);
		for (const [owner, rids] of found) same(wanted.get(name(owner)), rids, () => `${table} of ${name(owner)}`);
	};
	compare(wordsOfLanguage, 'lang_lex', (rid) => rid);
	compare(wordsOfSource, 'ref_lex', (rid) => newRef.get(rid));
	compare(new Map([[0, listed]]), 'entry_lex', (owner) => owner);
	for (const rid of variants) if ((brief[brief[rid][4]][6] & site.RELATION) === site.REL_UNLINKED) families[rid - 1] = 0;
	same(families, all(now, 'SELECT data FROM families ORDER BY part').flatMap(([data]) => site.readFamilies(data)), () => 'families');
	const [flags, tagged] = [[], new Map()];
	for (const [rid, flag, tags] of each(now, 'SELECT rid, flags, tags FROM lem_core ORDER BY rid')) {
		flags.push(flag);
		for (const tag of site.readVarints(tags)) append(tagged, tag, rid);
	}
	same(flags, all(now, 'SELECT data FROM flags ORDER BY part').flatMap(([data]) => site.readVarints(data)), () => 'flags');
	compare(tagged, 'tag_lex', (tag) => tag);
	// the keys by which searches find words
	for (const [index, text, table, keysOf] of [
		['word_lex', 'word', 'lem_word', wordKeys],
		['gloss_lex', 'gloss', 'lem_gloss', foldedWords],
		['note_lex', 'notes', 'lem_gloss', foldedWords]
	]) {
		const wanted = new Map();
		for (const [rid, value] of each(now, `SELECT rid, ${text} FROM ${table} WHERE ${text} != '' ORDER BY rid`))
			for (const key of keysOf(value)) append(wanted, key, rid);
		const found = new Map();
		for (const [key, data] of each(now, `SELECT word, data FROM ${index} ORDER BY word, part`))
			for (const rid of site.readDeltas(data)) append(found, key, rid);
		same(wanted.size, found.size, () => `keys in ${index}`);
		for (const [key, rids] of wanted) same(rids, found.get(key), () => `${index} of ${key}`);
	}
	// the headword list repeats columns of its words
	for (const table of ['heads', 'heads_more']) {
		const columns = all(now, 'SELECT h.name FROM pragma_table_info(?) h JOIN pragma_table_info(\'lem\') l ON l.name = h.name', table);
		const differ = columns.map(([name]) => `h."${name}" IS NOT l."${name}"`).join(' OR ');
		same(0, all(now, `SELECT COUNT(*) FROM ${table} h JOIN lem l ON l.rid = h.rid WHERE ${differ}`)[0][0], () => `rows of ${table} that differ from their word`);
	}
	for (const [ref, forms] of each(now, 'SELECT ref_rid, forms FROM ref_stats')) same(wordsOfSource.get(newRef.get(ref))?.length, forms, () => `total of ${newRef.get(ref)}`);
	const open = (rid) => (brief[rid][6] & site.ANY_LINK) === site.REL_UNLINKED;
	for (const [lang, forms, unlinked] of each(now, 'SELECT lang_rid, forms, unlinked FROM lang_stats')) {
		same(wordsOfLanguage.get(lang)?.length, forms, () => `total of language ${lang}`);
		same(wordsOfLanguage.get(lang)?.filter(open).length, unlinked, () => `words of language ${lang} that are linked to nothing`);
	}
	for (const table of ['languages', 'dialects', 'mask_clades', 'text_kinds', 'text_formats', 'references']) {
		const names = all(old, `SELECT name FROM pragma_table_info('${table}') WHERE name != 'lex'`).map(([name]) => `"${name}"`).join(', ');
		const rows = (db) => all(db, `SELECT ${names} FROM "${table}"`).map((row) => JSON.stringify(row)).sort();
		same(rows(old), rows(now), () => `table ${table}`);
	}
}
report('lists');

// ── spellings, for the search box ───────────────────────────────────────────
{
	const relation = (rid) => brief[rid][6] & site.RELATION;
	const headword = (rid) => {
		while (rid && !(brief[rid][6] & site.FLAG_ENTRY)) rid = brief[rid][4];
		return rid;
	};
	const borrowed = (rid) => {
		while (!taggedLoans.has(rid) && relation(rid) === site.REL_VARIANT) rid = brief[rid][4];
		return taggedLoans.has(rid) || relation(rid) === site.REL_BORROWED;
	};
	const languages = (rids) => new Set(rids.map((rid) => brief[rid][3])).size;
	const words = new Map(); // spelling and headword → the words
	const descendants = new Map();
	for (let rid = 1; rid <= count; rid++) {
		const [, word, , lang] = brief[rid];
		const head = word && lang && !redirected.has(rid) && headword(rid);
		if (!head) continue;
		if (rid !== head) append(descendants, head, rid);
		for (const spelling of wordSpellings(word)) append(words, `${spelling} ${head}`, rid);
	}
	for (const [spelling, head, word, lang, langs, loan, size, id, old] of each(now, 'SELECT * FROM spellings')) {
		const rids = words.get(`${spelling} ${head}`) ?? [];
		const later = rids.filter((rid) => rid !== head);
		const at = (name) => () => `${name} of the spelling ${spelling} of ${idOf[head]}`;
		const withWord = new Map();
		for (const rid of later.length ? later : rids) append(withWord, brief[rid][1], rid);
		same(true, !!withWord.get(word)?.some((rid) => brief[rid][3] === lang), at('word'));
		same(Math.max(...[...withWord.values()].map(languages)), languages(withWord.get(word) ?? []), at('most widespread word'));
		same([languages(later), Number(later.length > 0 && later.every(borrowed))], [langs, loan], at('languages and loans'));
		same(rids.length === later.length ? null : languages(descendants.get(head) ?? []), size, at('size'));
		if (id !== null) same([idOf[head], brief[head][1]], [id, old], at('headword'));
		words.delete(`${spelling} ${head}`);
	}
	same(0, words.size, () => 'spellings left out');
}
report('spellings');

if (wrong) {
	console.error(`${sitePath} differs from ${compactPath} in ${wrong} places`);
	process.exit(1);
}
console.log(`${sitePath} holds everything in ${compactPath}`);
