#!/usr/bin/env node
/**
 * build_laws.mjs — prepares what the page of sound laws reads: for each family of languages the
 * laws, the old words, the words that the laws are tested on, and the accounts of the exceptions.
 *
 *     node scripts/build_laws.mjs LAWS SITE.db static/laws
 *
 * LAWS is the compact database, which holds the files of sound_laws/ in moli-mandala/data, or that
 * folder itself, to try a changed law before it is in the database. The browser runs the laws on the
 * words by itself (src/lib/laws/); only the search for the reasons of some ten thousand exceptions
 * takes long enough to be done here, and the comparison of all languages of a family by their laws,
 * for the page of the isoglosses. OUT/index.json names the current folder of each family, its
 * languages that have laws, and the languages of the dictionary that these lead from and to.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { deflateRawSync } from 'node:zlib';
import Database from 'better-sqlite3';
import { build } from 'esbuild';
import { decodeIdChunk, isStem, readVarints, RELATION, REL_REFLEX, REL_VARIANT } from '../src/lib/dbCodec.ts';
import { compareByLaws, OLD_LANGUAGES, packComparison } from '../src/lib/isoglosses.ts';
import { family } from '../src/lib/laws/classes.ts';
import { changesOf, keepBest, seenIn } from '../src/lib/laws/compared.ts';
import { slots } from '../src/lib/laws/explain.ts';
import { packGiven, packHead, packWord, tell } from '../src/lib/laws/files.ts';
import { Lab, addOlder } from '../src/lib/laws/lab.ts';
import { lawsOf, oddOf, parseFile } from '../src/lib/laws/laws.ts';
import { waysToRead } from '../src/lib/laws/oldDravidian.ts';
import { Inventory } from '../src/lib/laws/segments.ts';
import { FAMILIES } from '../src/lib/laws/source.ts';
import { headOf, independent, inOrder, languageOf, merge, wordOf } from '../src/lib/laws/testWords.ts';
import { account, olderIn, packVerdict } from '../src/lib/laws/verdict.ts';

/** Laws ready to run, and what is wrong with them. */
function readLaws(info, text) {
	const fam = family(new Inventory(info));
	const file = parseFile(text, fam, info.languages);
	const all = [...file.laws, ...file.odd];
	const errors = all.flatMap((l, i) => [
		...l.errors.map((e) => `${info.id}.laws, ${l.id}, line ${e.line + 1}: ${e.msg}`),
		...(all.findIndex((x) => x.id === l.id) < i ? [`${info.id}.laws: two laws are called ${l.id}`] : [])
	]);
	return { fam, file, errors };
}

/** How many words are regular, for each of the others its account in short, and the old words on which each law can be seen. */
function test(info, text, id, words) {
	const { fam, file } = readLaws(info, text);
	const language = info.languages.find((l) => l.id === id);
	const lab = new Lab(language.make(id, language.name, fam), lawsOf(file, id));
	const at = slots(lab.laws, oddOf(file, id), file.laws);
	let regular = 0;
	const why = words.map((word) => {
		const r = lab.test(word);
		if (!r.ok) return packVerdict(account(lab, at, word, r));
		regular++;
		return '';
	});
	const best = new Map(), seen = new Map();
	for (const word of words) keepBest(best, lab, word);
	for (const [{ place }, one] of best) for (const { id } of seenIn(lab, one)) (seen.get(id) ?? seen.set(id, []).get(id)).push(place);
	return { regular, why, seen };
}

/** The laws of each language, ready to run. */
function labsOf(info, text) {
	const { fam, file } = readLaws(info, text);
	return new Map(info.languages.map(({ id, name, make }) => [id, new Lab(make(id, name, fam), lawsOf(file, id))]));
}

/** Reads each of these old words in the way with which the laws give a word of the most languages. */
function decide(info, text, open) {
	const labs = labsOf(info, text);
	for (const [head, words] of open) {
		let most = -1, best;
		for (const way of waysToRead(head.source, words.map(([lang, w]) => [lang, w.whole]))) {
			const regular = new Set();
			for (const [lang, w] of words) if (!regular.has(lang) && labs.get(lang).test({ ...w, head: way }).ok) regular.add(lang);
			if (regular.size > most) [most, best] = [regular.size, way];
		}
		Object.assign(head, best);
	}
}

if (!isMainThread) {
	const { family: id, text, lang, words } = workerData;
	parentPort.postMessage(test(FAMILIES.find((f) => f.id === id), text, lang, words));
} else {
	const [laws, site, out] = process.argv.slice(2);
	if (!out) {
		console.error('usage: build_laws.mjs LAWS SITE.db OUT');
		process.exit(2);
	}
	await main(laws, site, out);
}

async function main(laws, site, out) {
	const files = lawFiles(laws);
	// what the data says about single words: the reason for an exception, and the old form that one continues
	const reason = (x) => ({ kind: x.Kind, note: x.Note, by: x.By, date: x.Date });
	const given = new Map(csv(files.get('exceptions.csv') ?? '').map((x) => [x.Form_ID, reason(x)]));
	const old = new Map(csv(files.get('old-forms.csv') ?? '').map((x) => [x.Form_ID, { form: x.Old_Form, name: x.Name }]));
	// and about old words, for all later ones: a reason for the exceptions, and another form on which several languages agree
	const about = (x) => ({ stage: x.Stage ?? '', change: x.Change ?? '', attested: x.Attested ?? '', by: x.By });
	const entries = new Map(csv(files.get('entries.csv') ?? '').map((x) => [x.Entry, { ...(x.Kind && { given: reason(x) }), ...(x.Old_Form && { old: { form: x.Old_Form, name: '', about: about(x) } }) }]));
	const dictionary = await openDictionary(site);
	const unused = new Map([['exceptions.csv', new Set(given.keys())], ['old-forms.csv', new Set(old.keys())], ['entries.csv', new Set(entries.keys())]]);
	const index = {};
	for (const family of FAMILIES) {
		const text = files.get(family.id + '.laws');
		if (!text) {
			console.log(`${family.id}: no laws`);
			continue;
		}
		const { file, errors } = readLaws(family, text);
		if (errors.length) throw new Error(errors.join('\n'));
		// a language that the data has no laws for yet does not appear, so either side can be first
		const info = { ...family, languages: family.languages.filter(({ id }) => file.langs[id]) };
		const read = info.read ? new Map(csv(files.get(info.read)).map((row) => [row.Entry, row])) : null;
		const { words, noted, unread, open } = dictionary.testWords(info, text, { given, old }, read);
		if (![...words.values()].some((w) => w.length)) {
			console.log(`${info.id}: the tables have no old words yet that the laws could be tested on`);
			continue;
		}
		if (open) console.log(`${info.id}: ${open} old words have no row in ${info.read} and are read as the laws fit them best`);
		if (unread.length) console.log(`${info.id}: ${unread.length} rows of ${info.read} are about another form than the entry has now: ${unread.slice(0, 20).join(', ')}`);
		const heads = [...new Set([...words.values()].flat().map((w) => w.head))].sort((a, b) => a.place - b.place);
		addOlder([...labsOf(info, text)].map(([id, lab]) => [lab, words.get(id)]));
		const told = heads.filter((h) => entries.has(h.id));
		for (const h of told) tell(h, entries.get(h.id));
		const tested = await Promise.all(info.languages.map(({ id }) => inWorker({ family: info.id, text, lang: id, words: words.get(id) })));
		const at = new Map(heads.map((h, i) => [h, i]));
		// only those other forms of an old word are kept that a later word continues
		const continued = new Map(heads.map((h) => [h, new Set()]));
		info.languages.forEach(({ id }, i) => words.get(id).forEach((w, j) => continued.get(w.head).add(olderIn(tested[i].why[j]))));
		for (const h of heads) if (h.also) h.also = h.also.filter(({ form }) => continued.get(h).has(form));
		const idle = told.filter((h) => entries.get(h.id).old && !h.also.some(({ from }) => !from));
		if (idle.length) console.log(`entries.csv: no word goes back to the form of ${idle.length} entries: ${idle.slice(0, 20).map(({ id }) => id).join(', ')}`);
		const written = [
			['laws.txt', text],
			['old.bin', lines(heads.map(packHead))],
			['given.bin', lines([...noted, ...told.map(({ id }) => ({ id, ...entries.get(id) }))].map(packGiven))],
			...info.languages.flatMap(({ id }, i) => [[`${id}.bin`, lines(words.get(id).map((w) => packWord(w, at)))], [`${id}-why.bin`, lines(tested[i].why)]]),
			...(OLD_LANGUAGES.some(({ laws }) => laws === info.id) ? [['compared.bin', compared(info, file, heads, tested)]] : [])
		];
		// a folder of its own for each version, so that a page never mixes the files of two
		const hash = createHash('sha256');
		for (const [name, content] of written) hash.update(name + '\0' + content + '\0');
		const folder = `${info.id}-${hash.digest('hex').slice(0, 12)}`;
		mkdirSync(join(out, folder), { recursive: true });
		let size = 0;
		for (const [name, content] of written) {
			const file = name.endsWith('.bin') ? deflateRawSync(content, { level: 9 }) : Buffer.from(content);
			writeFileSync(join(out, folder, name), file);
			size += file.length;
		}
		const through = info.through ?? [];
		index[info.id] = {
			folder,
			languages: info.languages.map(({ id }) => id),
			// the languages of the dictionary that its old words belong to, and those of the words that the laws lead to
			from: [info.old, ...(info.branches ?? []), ...through],
			to: [...new Set([...info.languages.map(languageOf), ...through])]
		};
		for (const { id } of [...noted, ...told]) for (const ids of unused.values()) ids.delete(id);
		info.languages.forEach(({ name }, i) => {
			const { regular, why } = tested[i];
			console.log(`${info.id}: ${name}, ${why.length} words, ${((100 * regular) / why.length).toFixed(1)}% of them regular`);
		});
		console.log(`${info.id}: ${heads.length} old words, ${(size / 1e6).toFixed(1)} MB in ${folder}`);
	}
	for (const [file, ids] of unused) if (ids.size) console.log(`${file}: ${ids.size} rows are about no ${file === 'entries.csv' ? 'old' : 'test'} word: ${[...ids].slice(0, 20).join(', ')}`);
	mkdirSync(out, { recursive: true });
	writeFileSync(join(out, 'index.json'), JSON.stringify(index) + '\n');
	// earlier versions, and nothing else that may lie here
	for (const name of readdirSync(out)) {
		const mine = FAMILIES.some(({ id }) => name.startsWith(id + '-') && /^[0-9a-f]{12}$/.test(name.slice(id.length + 1)));
		if (mine && !Object.values(index).some(({ folder }) => folder === name)) rmSync(join(out, name), { recursive: true });
	}
}

/** How alike the languages are and where the lines between them run. */
function compared(info, file, heads, tested) {
	const by = new Map(heads.map((h) => [h.place, h]));
	const languages = info.languages.map(({ id }, i) => ({ id, seen: new Map([...tested[i].seen].map(([law, places]) => [law, places.map((place) => by.get(place))])) }));
	const { changes, stages } = changesOf(file, languages);
	return JSON.stringify(packComparison(compareByLaws(info.languages.map(languageOf), changes, stages)));
}

function lines(rows) {
	return '[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n';
}

function inWorker(data) {
	return new Promise((resolve, reject) => {
		const worker = new Worker(new URL(import.meta.url), { workerData: data });
		worker.once('message', resolve);
		worker.once('error', reject);
	});
}

/** The files of sound_laws/ by name. */
function lawFiles(path) {
	if (statSync(path).isDirectory())
		return new Map(readdirSync(path).filter((f) => /\.(laws|csv)$/.test(f)).map((f) => [f, readFileSync(join(path, f), 'utf8')]));
	const db = new Database(path, { readonly: true });
	const there = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'law_files'").get();
	return new Map(there ? db.prepare('SELECT name, text FROM law_files').raw().all() : []);
}

/** Rows of a CSV file as objects. */
function csv(text) {
	const rows = [[]];
	for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
		rows.at(-1).push(quoted?.replaceAll('""', '"') ?? plain);
		if (!end) break;
		if (end !== ',') rows.push([]);
	}
	const [head, ...rest] = rows.filter((r) => r.length > 1);
	return rest.map((r) => Object.fromEntries(head.map((name, i) => [name, r[i] ?? ''])));
}

/** Reads the words that a family needs out of the site's database. */
async function openDictionary(path) {
	const db = new Database(path, { readonly: true });
	const { plainText, referenceLabel } = await render();
	const ids = [''];
	for (const [data] of db.prepare('SELECT data FROM ids ORDER BY chunk').raw().iterate()) ids.push(...decodeIdChunk(data));
	const mapOf = (sql) => new Map(db.prepare(sql).raw().all());
	const tags = mapOf('SELECT rowid, txt FROM tags');
	const languages = new Map(db.prepare('SELECT id, rowid, name FROM languages').all().map((l) => [l.id, l]));
	const sources = new Map(db.prepare('SELECT rowid, id, short, source FROM "references"').all().map((r) => [r.rowid, { id: r.id, name: referenceLabel(r) }]));
	const wordsWhere = (condition) =>
		db.prepare(`SELECT c.rid, w.word, g.gloss, g.notes, c.tags, c.refs, c.lang_rid AS lang, c.origin_rid AS origin
			FROM lem_core c JOIN lem_word w USING (rid) JOIN lem_gloss g USING (rid) WHERE ${condition} ORDER BY c.rid`);
	const entry = (r) => ({
		id: ids[r.rid], word: r.word ?? '', gloss: plainText(r.gloss ?? ''), notes: plainText(r.notes ?? ''), tags: readVarints(r.tags).map((t) => tags.get(t)).join(' '),
		// Turner's dictionary is the source of every old word and says nothing about a single one
		sources: [...new Set(readVarints(r.refs))].map((s) => sources.get(s)).filter((s) => s.id !== 'CDIAL')
	});
	return {
		testWords(info, text, { given, old: olds }, read) {
			const heads = new Map();
			const stems = []; // of the old words, whose entries the laws start from
			const unread = new Set(read?.keys());
			const open = new Map(); // the old words that no row of `read` is about, each with its later words
			for (const old of [info.old, ...(info.branches ?? [])]) {
				const { rowid, name } = languages.get(old) ?? {};
				for (const r of wordsWhere('c.lang_rid = ?').iterate(rowid ?? null)) {
					const e = entry(r);
					if (isStem(e.id)) stems.push(r);
					if (isStem(e.id) || !independent(e, info)) continue;
					let head = headOf(e, info.spell, read?.get(e.id));
					if (head) unread.delete(e.id);
					else if (info.branches && e.word.startsWith('*') && waysToRead(e.word, []).length) open.set((head = headOf(e, () => ({ form: '' }))), []);
					else continue;
					heads.set(r.rid, Object.assign(head, old === info.old ? {} : { from: name }));
				}
			}
			[...heads.values()].sort(inOrder).forEach((head, i) => (head.place = i));
			const number = ({ rid }) => Number(ids[rid].slice(ids[rid].lastIndexOf('.') + 1));
			for (const r of stems.sort((a, b) => number(a) - number(b))) if (heads.has(r.origin)) heads.set(r.rid, heads.get(r.origin)); // a stem comes after what it is formed from
			const [inherited, variants] = [REL_REFLEX, REL_VARIANT].map((relation) => wordsWhere(`c.lang_rid = ? AND c.flags & ${RELATION} = ${relation}`));
			for (const id of info.through ?? [])
				for (const r of inherited.all(languages.get(id)?.rowid)) if (heads.has(r.origin)) heads.set(r.rid, heads.get(r.origin));
			const { fam } = readLaws(info, '');
			const found = new Map(info.languages.map((l) => [l.id, []]));
			const noted = []; // the words that the data says something about
			for (const tested of info.languages) {
				const { id, name, called = name } = tested, here = languages.get(languageOf(tested));
				if (!here || (!tested.dialect && here.name !== called)) throw new Error(`src/lib/laws/source.ts calls ${languageOf(tested)} ${called}, the data ${here?.name}`);
				const language = tested.make(id, name, fam);
				const rows = inherited.all(here.rowid);
				if (info.variants) {
					const origin = new Map(rows.map((r) => [r.rid, r.origin]));
					for (const r of variants.iterate(here.rowid)) if (origin.has(r.origin)) rows.push({ ...r, origin: origin.get(r.origin) });
				}
				for (const r of rows) {
					const head = heads.get(r.origin);
					const word = head && wordOf(entry(r), head, language, tested);
					if (!word) continue;
					if (given.has(word.id)) word.given = given.get(word.id);
					if (olds.has(word.id)) {
						const { form, name } = olds.get(word.id), spelled = info.spell(form);
						if (!spelled) throw new Error(`old-forms.csv: the laws cannot read ${form}`);
						word.old = { form: spelled.form, name };
					}
					if (word.given || word.old) noted.push(word);
					found.get(id).push(word);
					open.get(head)?.push([id, word]);
				}
				found.set(id, merge(found.get(id)).sort((a, b) => a.head.place - b.head.place || (a.form < b.form ? -1 : 1)));
			}
			decide(info, text, open);
			return { words: found, noted, unread: [...unread], open: [...open.values()].filter((words) => words.length).length };
		}
	};
}

/** Two of the site's own functions, whose module needs a bundler. */
async function render() {
	const { outputFiles } = await build({
		stdin: { contents: "export { plainText, referenceLabel } from './render';", resolveDir: fileURLToPath(new URL('../src/lib', import.meta.url)) },
		bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'error',
		plugins: [{
			name: 'without a browser',
			setup({ onResolve, onLoad }) {
				onResolve({ filter: /^\$app\/paths$/ }, ({ path }) => ({ path, namespace: 'here' }));
				onLoad({ filter: /.*/, namespace: 'here' }, () => ({ contents: "export const base = '';" }));
			}
		}]
	});
	return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
}
