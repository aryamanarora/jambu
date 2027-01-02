/**
 * The database's way to the visitor, on a small made-up dictionary: CLDF tables → compact database →
 * site database → packed files → the site's own queries. A few words are written out below for the
 * things that pages show; some thousands more are generated, so that tables span several blocks and
 * the engine has to work with parts of them missing.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import Database from 'better-sqlite3';
import { build } from 'esbuild';
import { openEngine, openSite } from '../scripts/node_query.mjs';
import { fromColumns } from '../src/lib/columns.ts';
import { readsByColumn } from '../src/lib/pageCodec.ts';
import { startsWord } from '../src/lib/match.ts';
import { looseSpelling } from '../src/lib/spelling.ts';
import { unicodeSearchFold } from '../src/lib/unicodeSearch.ts';
import { NO_SEARCH } from '../src/lib/wordSearch.ts';

const folder = mkdtempSync(join(tmpdir(), 'jambu-test-'));
after(() => rmSync(folder, { recursive: true }));
const script = (name) => fileURLToPath(new URL(`../scripts/${name}`, import.meta.url));
const run = (program, ...args) => execFileSync(program, args, { stdio: 'pipe' });

// ── the dictionary ──────────────────────────────────────────────────────────

const FORM = ['ID', 'Language_ID', 'Form', 'Gloss', 'Native', 'Phonemic', 'Original', 'Cognateset', 'Description', 'Tags', 'Source', 'Etymology', 'Redirect', 'Status'];
const forms = [];
const edges = [];
const word = (ID, Language_ID, Form, Gloss, more = {}) => {
	const row = { ID, Language_ID, Form, Gloss, Source: 'survey[p. 1]', ...more };
	forms.push(row);
	return row;
};
const link = (Child_ID, Parent_ID, Kind, Pos = '', Rank = 1, Note = '', Source = '') => edges.push({ Child_ID, Parent_ID, Kind, Rank, Pos, Source, Note });
const entry = { Status: 'entry', Source: 'CDIAL' };

word('1', 'Indo-Aryan', 'gr̥há', 'house', { ...entry, Tags: 'm RV', Etymology: '<b>gr̥há</b> m. ‘house’ RV.' });
word('2', 'Indo-Aryan', 'páti', 'lord; master', { ...entry, Tags: 'm' });
word('3', 'Indo-Aryan', 'gr̥hapati', 'householder', entry);
link('3', '1', 'component', 1);
link('3', '2', 'component', 2);
word('4', 'Indo-Aryan', 'gr̥hagr̥ha', 'house by house', entry); // repeats its component
link('4', '1', 'component', 1);
link('4', '1', 'component', 2);
link('4', '1', 'derived');
word('5', 'Indo-Aryan', 'gr̥hā', '', { ...entry, Redirect: '1' }); // retired: points to 1
word('d1', 'PDr', '*ghar-', 'hut', { Status: 'entry', Source: 'dedr[1]' });

word('d2', 'PDr', '*paẓ-am', 'ripe fruit', { Status: 'entry', Source: 'dedr[2]' });
word('t_fruit', 'Tamil', 'paṛ̆am', 'ripe fruit'); // pazham for most people
link('t_fruit', 'd2', 'reflex');
word('t_shield', 'Tamil', 'param', 'shield', { Status: 'unlinked' });

// an entry that is divided into stems: d3.2 and, formed from that, d3.3; d3.10 shows that they are in the order of their numbers
word('d3', 'PDr', '*iṟ-', 'to go down', { Status: 'entry', Source: 'dedr[3]' });
word('t_godown', 'Tamil', 'iṟu', 'to go down');
link('t_godown', 'd3', 'reflex');
const stem = (id, parent, form, gloss) => {
	word(id, 'PDr', form, gloss, { Source: 'dedr[3];survey' });
	for (const kind of ['derived', 'reflex']) link(id, parent, kind);
};
stem('d3.10', 'd3', '*iṟ-av-', 'slope');
stem('d3.2', 'd3', '*iṟ-aŋk-', 'to descend');
stem('d3.3', 'd3.2', '*iṟ-aŋk-al-', 'descent');
word('t_descend', 'Tamil', 'iṟaṅku', 'to descend');
link('t_descend', 'd3.2', 'reflex');
word('t_descent', 'Tamil', 'iṟaṅkal', 'descent');
link('t_descent', 'd3.3', 'reflex');
word('k_descend', 'Kannada', 'iṟaku', 'to descend', { Description: 'rare' });
link('k_descend', 'd3.2', 'reflex', '', 1, 'probably borrowed from Tamil', 'dedr[3];survey');
word('k_descend2', 'Kannada', 'iṟagu', 'to descend');
link('k_descend2', 'k_descend', 'variant');
word('k_slope', 'Kannada', 'iṟavu', 'slope');
link('k_slope', 'd3.10', 'reflex');

word('h_house', 'H', 'ghar', 'house, home', { Native: 'घर', Phonemic: 'ɡʱər', Tags: 'm', Source: 'survey[p. 5];CDIAL', Description: 'also “family”' });
link('h_house', '1', 'reflex');
word('h_variant', 'H', 'ghara', 'house');
link('h_variant', 'h_house', 'variant');
word('p_house', 'P', 'gharu', 'house', { Tags: 'm' });
link('p_house', '1', 'reflex');
word('p_variant', 'P', 'ghara', 'house');
link('p_variant', 'p_house', 'variant');
word('p_loan', 'P', 'makān-ghar', 'dwelling', { Native: 'ਮਕਾਨ-ਘਰ' });
link('p_loan', 'h_house', 'borrowed');
word('t_hut', 'Tamil', 'kari', 'hut'); // Dravidian, but it has been compared with 1
link('t_hut', 'd1', 'reflex');
link('t_hut', '1', 'borrowed', '', 2, 'Turner compares gr̥há');
word('h_everyhouse', 'H', 'gharghar', 'in every house'); // another language, and the component twice
link('h_everyhouse', '1', 'component', 1);
link('h_everyhouse', '1', 'component', 2);
link('h_everyhouse', '1', 'derived');
word('h_lord', 'H', 'gharpati', 'householder'); // has an origin of its own, so not a derivative
link('h_lord', '3', 'reflex');
link('h_lord', '1', 'component', 1);
word('p_doubtful', 'P', 'garāṁ', 'village', { Status: 'unlinked' }); // only an alternative says it is formed from 1
link('p_doubtful', '1', 'derived', '', 2);
word('h_building', 'H', 'makān', 'house (building)', { Status: 'unlinked' });
word('p_milk', 'P', 'ਦੁੱਧ', 'milk', { Status: 'unlinked' }); // its source has no other letters
word('h_owner', 'H', 'makāndār', 'landlord', { Status: 'unlinked' }); // linked to no older word, but to that one
link('h_owner', 'h_building', 'derived');
word('h_owner2', 'H', 'makāndārin', 'landlady');
link('h_owner2', 'h_owner', 'variant');
word('ii_run', 'Indo-ir', '*dram-', 'to run', entry); // both dictionaries below keep their headword
word('s_run', 'Indo-Aryan', '√dram', 'run', { ...entry, Etymology: '<b>√dram</b> ‘run’' });
link('s_run', 'ii_run', 'reflex');
word('i_run', 'PIr', '*dram', 'to run', { Status: 'entry', Source: 'survey' });
link('i_run', 'ii_run', 'reflex');
// a set of Jambu's own, with a word of today at its head because no old form is known
word('j1', 'Indo-Aryan', 'popaṭ', 'parrot', { Status: 'entry', Tags: 'not-reconstructed' });
word('p_parrot', 'P', 'popaṭ', 'parrot');
link('p_parrot', 'j1', 'reflex');
word('t_parrot', 'Tamil', 'popaṭu', 'parrot');
link('t_parrot', 'j1', 'borrowed');

// Generated families, seeded so that every run is the same.
let state = 7;
const random = (n) => (state = (state * 48271) % 2147483647) % n;
const pick = (list) => list[random(list.length)];
const SYLLABLES = 'ka kʰā ga gʰi ṅu ca ñā ṭi ḍʰu ṇa ta dʰā na pā bʰu ma yā ra lu vi śa ṣa sa ha r̥ aṁ é ā́ ô ḷa'.split(' ');
const MEANINGS = ['water', 'watery soup', 'to water (plants)', 'Water-lily', 'fire', 'fire, spark', 'under water', 'hot water', 'árbol', 'wood; tree', 'tree-trunk', 'to go', '', 'person who fetches water'];
const spell = (n) => Array.from({ length: n }, () => pick(SYLLABLES)).join('');
for (let i = 0; i < 1600; i++) {
	const id = `g${i}`;
	word(id, 'Indo-Aryan', `${spell(3)}-${i}`, pick(MEANINGS), { ...entry, Etymology: `<b>${spell(4)}</b> ${spell(9)}` });
	for (let k = random(12); k > 0; k--) {
		const child = `${id}_${k}`;
		word(child, pick(['H', 'P', 'Pk']), `${spell(2)}${i}.${k}`, pick(MEANINGS), {
			Description: random(4) ? '' : `${spell(2)}, see ${pick(MEANINGS)}`,
			Tags: pick(['', 'm', 'f', 'm pl', 'dialect:P:ludh:Ludhiana']),
			Source: pick(['CDIAL', 'survey', `survey[p. ${k}]`])
		});
		link(child, id, random(9) ? 'reflex' : 'borrowed');
	}
	if (i % 3 === 0) word(`${id}_u`, 'P', `${spell(2)}-u${i}`, pick(MEANINGS), { Status: 'unlinked' });
}
// Texts longer than a page of the database: their blocks stay as SQLite wrote them.
const LONG = Array.from({ length: 5000 }, () => spell(3)).join(' ');
word('long', 'Indo-Aryan', 'dīrghatama', `long story: ${LONG}`, { ...entry, Description: `${LONG} at last` });
const byId = new Map(forms.map((f) => [f.ID, f]));

/** A long article fills pages of its own; the same text under two words is stored once. */
const ARTICLE = Array.from({ length: 900 }, (_, i) => `§${i} ${spell(6)}`).join('\n');
const texts = [
	{ Form_ID: 'h_house', Position: 1, Kind: 'etymology', Format: 'text', Content: 'From gr̥há, with *a for r̥.', Source: 'survey[p. 5];CDIAL;dedr[p. 11]' },
	{ Form_ID: 'h_house', Position: 2, Kind: 'comparison', Format: 'html', Content: ARTICLE, Source: 'dedr[p. 9]' },
	{ Form_ID: 'p_house', Position: 1, Kind: 'comparison', Format: 'html', Content: ARTICLE, Source: '' }
];

const table = (name, columns, rows) => {
	const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
	const lines = [columns, ...rows.map((row) => columns.map((column) => row[column]))];
	writeFileSync(join(folder, 'cldf', `${name}.csv`), lines.map((line) => line.map(quote).join(',')).join('\n') + '\n');
};
mkdirSync(join(folder, 'cldf'));
table('forms', FORM, forms);
table('edges', ['Child_ID', 'Parent_ID', 'Kind', 'Rank', 'Pos', 'Source', 'Note'], edges);
table('entry-texts', ['Form_ID', 'Position', 'Kind', 'Format', 'Content', 'Source'], texts);
table('languages', ['ID', 'Name', 'Glottocode', 'Latitude', 'Longitude', 'Clade', 'Location', 'Quality'], [
	{ ID: 'Indo-Aryan', Name: 'Indo-Aryan', Latitude: 34, Longitude: 72, Clade: 'OIA' },
	{ ID: 'Indo-ir', Name: 'Proto-Indo-Iranian', Latitude: 46, Longitude: 57, Clade: 'OIA' },
	{ ID: 'PIr', Name: 'Proto-Iranian', Latitude: 39, Longitude: 60, Clade: 'Old Iranian' },
	{ ID: 'PDr', Name: 'Proto-Dravidian', Latitude: 14, Longitude: 76, Clade: 'Old Dravidian' },
	{ ID: 'H', Name: 'Hindi', Latitude: 28.7, Longitude: 77.1, Clade: 'W. Hindi' },
	{ ID: 'P', Name: 'Punjabi', Latitude: 30, Longitude: 75.7, Clade: 'Punjabic' },
	{ ID: 'Pk', Name: 'Prakrit', Clade: 'MIA' },
	{ ID: 'Tamil', Name: 'Tamil', Latitude: 10.5, Longitude: 78.8, Clade: 'S. Dravidian I' },
	{ ID: 'Kannada', Name: 'Kannada', Latitude: 13.6, Longitude: 76.1, Clade: 'S. Dravidian I' }
]);
table('dialects', ['ID', 'Tag', 'Language_ID', 'Source_Language_ID', 'Name', 'Glottocode', 'Latitude', 'Longitude', 'Clade', 'Location', 'Quality'], [
	{ ID: 'ludh', Tag: 'dialect:P:ludh:Ludhiana', Language_ID: 'P', Source_Language_ID: 'ludh', Name: 'Ludhiana', Latitude: 30.9, Longitude: 75.9, Clade: 'Punjabic' }
]);
table('tags', ['Tag', 'Name', 'Category', 'Note'], [
	{ Tag: 'm', Name: 'masculine', Category: 'gender' },
	{ Tag: 'RV', Name: 'Ṛgveda', Category: 'source' }
]);
table('references', ['ID', 'Short', 'Source', 'Progress', 'Provenance', 'Editor', 'OCR', 'Etymology_Provenance'], [
	{ ID: 'CDIAL', Short: 'T1966', Source: 'Turner. *A comparative dictionary*.', OCR: 'No' },
	{ ID: 'survey', Short: 'S1990', Source: 'A survey.', OCR: 'No' },
	{ ID: 'dedr', Short: 'B1984', Source: 'Burrow and Emeneau.', OCR: 'No' }
]);
table('old-addresses', ['Legacy_ID', 'Form_ID'], [
	...Array.from({ length: 1500 }, (_, i) => ({ Legacy_ID: `0-${i * 3}`, Form_ID: `g${i % 700}` })),
	{ Legacy_ID: 'old house', Form_ID: 'h_house' }
]);
table('comparisons', ['ID', 'Entry_ID', 'Compared_Entry_ID', 'Relation', 'Direction', 'Confidence', 'Source', 'Evidence'], [
	{ ID: 'c1', Entry_ID: 'd1', Compared_Entry_ID: '1', Relation: 'loan', Direction: 'undetermined', Confidence: 'medium', Source: 'dedr[1]', Evidence: 'cf. Skt. gr̥há' }
]);
const [HOUSE, HUT, DESCEND] = [1252, 1678, 2014]; // their numbers in Concepticon
table('concepts', ['ID', 'Name', 'Category'], [
	{ ID: HOUSE, Name: 'HOUSE', Category: 'noun' }, { ID: HUT, Name: 'HUT', Category: 'noun' }, { ID: DESCEND, Name: 'GO DOWN (DESCEND)', Category: 'verb' }
]);
table('form_concepts', ['Form_ID', 'Concept_ID'], [
	...['1', 'h_house', 'p_house', 'h_building'].map((Form_ID) => ({ Form_ID, Concept_ID: HOUSE })), { Form_ID: 'p_house', Concept_ID: HUT },
	...['t_godown', 'd3.2', 't_descend', 'k_descend'].map((Form_ID) => ({ Form_ID, Concept_ID: DESCEND }))
]);
// Texts, each with the words that are cited from it. A word names its texts in the order of their
// dates, by the year by which each was surely written, and those without a date last.
const works = [
	{ ID: 'songs', Title: 'Songs', Language_ID: 'H', Kind: 'text' },
	{ ID: 'poem', Title: 'Padmāvat', Author: 'Jāyasī', Language_ID: 'H', Kind: 'text', From: 1540, To: 1541, Date_Source: 'dedr[35, 40]; lost2005' },
	{ ID: 'veda', Title: 'R̥gveda', Language_ID: 'Indo-Aryan', Kind: 'text', From: -1500, To: -1000, Date_Source: 'dedr' },
	{ ID: 'hymns', Title: 'Hymns', Language_ID: 'H', Kind: 'corpus', From: 1450, To: 1604, Circa: 'c.', Note: 'collected in 1604' },
	{ ID: 'epic', Title: 'Mahābhārata', Language_ID: 'Indo-Aryan', Kind: 'text', From: -300, To: 300 },
	{ ID: 'unread', Title: 'Unread', Language_ID: 'H', Kind: 'text', From: 1500, To: 1500 }
];
const [CHRONOLOGY, UNDATED] = [['veda', 'epic', 'unread', 'poem', 'hymns'], ['songs']];
const citedFrom = new Map([['1', ['veda', 'epic']], ['h_house', ['poem', 'songs']], ['h_variant', ['songs']]]);
for (const { ID } of forms)
	if (/^g\d+(_\d+)?$/.test(ID) && random(3)) {
		const own = [...CHRONOLOGY, ...UNDATED].filter((id) => id !== 'unread' && !random(3));
		if (own.length) citedFrom.set(ID, own);
	}
const yearsOf = (ids) => {
	const dated = works.filter((work) => ids.includes(work.ID) && work.To);
	return dated.length ? { from: Math.min(...dated.map((w) => w.From)), to: Math.min(...dated.map((w) => w.To)) } : { from: null, to: null };
};
const OWN_YEAR = { from: 1545, to: 1545 }; // of one quotation
table('texts', ['ID', 'Title', 'Author', 'Language_ID', 'Kind', 'From', 'To', 'Circa', 'Date_Source', 'Note', 'Tags', 'Words'], works);
table('attestations', ['Form_ID', 'From', 'To', 'Earliest_Text_ID', 'Text_IDs'], [...citedFrom].map(([Form_ID, ids]) => {
	const { from, to } = Form_ID === 'h_house' ? OWN_YEAR : yearsOf(ids);
	return { Form_ID, From: from, To: to, Earliest_Text_ID: ids[0], Text_IDs: ids.join(' ') };
}));

run('python3', script('build_static_db.py'), join(folder, 'compact.db'), '--cldf', join(folder, 'cldf'));
run('python3', script('site_db.py'), join(folder, 'compact.db'), join(folder, 'site.db'));
run('node', script('pack_site_db.mjs'), join(folder, 'site.db'), join(folder, 'pack'));
for (const name of ['meaning_words.py', 'meaning_changes.py', 'meaning_times.py']) run('python3', script(name), join(folder, 'compact.db'), join(folder, 'meanings.db'));
// so few languages show no change of meaning, so here is one as the script writes it
const changes = new Database(join(folder, 'meanings.db'));
changes.prepare('INSERT INTO changes VALUES (?, ?)').run(
	HOUSE,
	JSON.stringify({ before: [[0, 'lair', 2, [['1', 'gr̥há', 'lair', [['P', 'gharu'], ['Tamil', 'kari']]]]]], after: [[HUT, '', 1, [['d1', '*ghar-', 'house', [['H', 'ghar']]]]]] })
);
changes.close();

const { queries } = await openSite(join(folder, 'pack'), { also: ['./wordPage', './firstWords'] });
const list = (mode, params = {}, more = {}) => queries.fetchLemmaList({ mode, params, ...more });
/** Every row of a list, page by page. */
async function wholeList(mode, params, more) {
	const ids = [];
	for (let page = 1; ; page++) {
		const { rows, count } = await list(mode, { ...params, page }, more);
		ids.push(...rows.map((row) => row.id));
		if (!rows.length || ids.length >= count) {
			assert.equal(ids.length, count);
			return ids;
		}
	}
}

/** The modules that read the database while the site is built. */
const server = await (async () => {
	process.env.JAMBU_DB = join(folder, 'site.db');
	process.env.JAMBU_MEANINGS = join(folder, 'meanings.db');
	const { outputFiles } = await build({
		stdin: {
			contents:
				['db', 'firstWords', 'headwords', 'isoglosses', 'languages', 'meanings', 'sources', 'wordPages', 'words'].map((name) => `export * from './${name}'; `).join('') +
				"export { EARLIEST, unpackHeadwords } from '$lib/headwords'; export { unpackComparison } from '$lib/isoglosses'; export { unpackLexicon } from '$lib/language'; export { unpackMeaning } from '$lib/meaning'; export { unpackMeanings } from '$lib/pair';",
			resolveDir: fileURLToPath(new URL('../src/lib/server', import.meta.url))
		},
		bundle: true,
		write: false,
		format: 'esm',
		platform: 'node',
		logLevel: 'error',
		alias: { $lib: fileURLToPath(new URL('../src/lib', import.meta.url)) },
		banner: { js: 'const $state = (value) => value;' }, // as Svelte has it while the site is built
		plugins: [
			{
				name: 'without SvelteKit',
				setup({ onResolve, onLoad }) {
					onResolve({ filter: /^better-sqlite3$/ }, ({ path }) => ({ path: import.meta.resolve(path), external: true }));
					onResolve({ filter: /^\$app\// }, ({ path }) => ({ path, namespace: 'here' }));
					onLoad({ filter: /.*/, namespace: 'here' }, () => ({ contents: "export const browser = false, dev = false, base = '';" }));
				}
			}
		]
	});
	return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
})();

/** Without the fields that have no value. */
const plain = (value) => {
	if (value instanceof Map) return new Map([...value].map(([key, one]) => [key, plain(one)]));
	if (Array.isArray(value)) return value.map(plain);
	if (typeof value !== 'object' || value === null) return value;
	return Object.fromEntries(Object.entries(value).flatMap(([key, one]) => (one === undefined ? [] : [[key, plain(one)]])));
};

// ── the tests ───────────────────────────────────────────────────────────────

test('the site database holds everything the compact one does', () => {
	run('node', script('verify_site_db.mjs'), join(folder, 'compact.db'), join(folder, 'site.db'));
});

test('the check notices a value that got lost', () => {
	run('cp', join(folder, 'site.db'), join(folder, 'damaged.db'));
	const db = new Database(join(folder, 'damaged.db'));
	db.exec("UPDATE lem_gloss SET gloss = 'x' WHERE rid = 900");
	db.close();
	assert.throws(() => run('node', script('verify_site_db.mjs'), join(folder, 'compact.db'), join(folder, 'damaged.db')), /gloss of word 900/);
});

test('a word comes with its language, sources, texts and origin', async () => {
	const lemma = await queries.getLemma('h_house');
	assert.equal(lemma.word, 'ghar');
	assert.equal(lemma.native, 'घर');
	assert.equal(lemma.phonemic, 'ɡʱər');
	assert.equal(lemma.notes, 'also “family”');
	assert.equal(lemma.language.name, 'Hindi');
	assert.equal(lemma.relation, 'reflex');
	assert.equal(lemma.origin_lemma.id, '1');
	assert.equal(lemma.origin_lemma.word, 'gr̥há');
	assert.deepEqual(lemma.references.map((r) => [r.id, r.locator ?? '']).sort(), [['CDIAL', ''], ['survey', 'p. 5']]);
	assert.deepEqual(
		lemma.text_blocks.map((t) => [t.kind, t.format, t.content, ...t.sources.map((r) => `${r.id} ${r.locator ?? ''}`)]),
		[
			['etymology', 'text', 'From gr̥há, with *a for r̥.', 'survey p. 5', 'CDIAL ', 'dedr p. 11'],
			['comparison', 'html', ARTICLE, 'dedr p. 9']
		],
		'a text has all of its sources, in its own order'
	);
	assert.equal((await queries.getLemma('p_house')).text_blocks[0].content, ARTICLE, 'a text shared by two words');
	assert.match((await queries.getLemma('1')).etymology, /‘house’ RV\./);
	assert.equal(await queries.getLemma('no such word'), null);
});

test('retired ids lead to the word that replaced them', async () => {
	assert.equal((await queries.getLemma('old house')).id, 'h_house');
	assert.equal((await queries.getLemma('0-0')).id, 'g0');
	assert.equal((await queries.getLemma(`0-${3 * 1499}`)).id, 'g99');
	assert.equal(await queries.getLemma('0-1'), null);
});

test('a word formed from an entry twice is shown once, and its links all survive', async () => {
	const { reflexes, derivatives } = await queries.getDescendants('1');
	const shown = (rows) => rows.map((r) => r.lemma.id).sort();
	assert.deepEqual(shown(reflexes), ['h_house', 'p_house', 't_hut'], 'with a word that is only compared with it');
	assert.equal(reflexes.find((r) => r.lemma.id === 't_hut').lemma.secondary, 1);
	// not the Old Indo-Aryan compounds, a word with an origin of its own, or a mere proposal
	assert.deepEqual(shown(derivatives), ['h_everyhouse']);
	assert.equal(derivatives[0].derivation, 'component');

	const links = new Database(join(folder, 'site.db'), { readonly: true })
		.prepare('SELECT kind, pos FROM edges JOIN lem_word ON rid = key / 4096 WHERE lem_word.word = ? ORDER BY key')
		.raw();
	assert.deepEqual(links.all('gharghar'), [[5, 1], [5, 2], [6, null]]);
});

test('compounds in the same language are derived terms, counted once', async () => {
	const { ancestors, derived } = await queries.getEntryGraph('1');
	assert.deepEqual(ancestors, []);
	assert.deepEqual(derived.map((d) => d.id), ['3', '4']);
	assert.deepEqual((await queries.getEntryGraph('3')).ancestors.map((a) => a.id), ['1', '2']);
	assert.deepEqual((await queries.getDerivedTree('1')).map((d) => d.id), ['3', '4']);
	const { rows } = await list('entries', { form: 'gr̥há' });
	assert.equal(rows.find((row) => row.id === '1').derived_count, 2);
});

test('variants, loans, ancestors and proposals', async () => {
	assert.deepEqual((await queries.getEntryVariants('p_house')).map((l) => l.id), ['p_variant']);
	assert.deepEqual((await queries.getBorrowedReflexes('h_house')).map((l) => l.id), ['p_loan']);
	assert.deepEqual((await queries.getAncestryChain('p_loan')).map((level) => level.map((a) => a.id)), [['h_house'], ['1']]);
	assert.deepEqual(
		(await queries.getAlternates('t_hut')).map((a) => [a.id, a.kind, a.rank, a.note]),
		[['1', 'borrowed', 2, 'Turner compares gr̥há']]
	);
	const [comparison] = await queries.getCrossFamilyComparisons('1');
	assert.equal(comparison.other_id, 'd1');
	assert.equal(comparison.reference.id, 'dedr');
});

test('the words of a stem stand on the page of its entry, and count for it', async () => {
	const shown = ({ reflexes, derivatives, stems }) => [
		reflexes.map(({ lemma, stem }) => `${lemma.word} ${stem ?? ''}`).sort(),
		derivatives.length,
		stems.map(({ id, word, gloss }) => `${id} ${word} ${gloss}`)
	];
	assert.deepEqual(shown(await queries.getDescendants('d3')), [
		['iṟu ', 'iṟaṅku d3.2', 'iṟaku d3.2', 'iṟaṅkal d3.3', 'iṟavu d3.10'].sort(),
		0,
		['d3.2 *iṟ-aŋk- to descend', 'd3.3 *iṟ-aŋk-al- descent', 'd3.10 *iṟ-av- slope']
	]);
	assert.deepEqual(shown(await queries.getDescendants('d3.2')), [['iṟaṅku ', 'iṟaku ', 'iṟaṅkal d3.3'].sort(), 0, ['d3.3 *iṟ-aŋk-al- descent']]);
	assert.deepEqual((await queries.getDerivedTree('d3')).length, 0, 'they are no words that are built from it');
	assert.deepEqual((await queries.getAncestryChain('t_descent')).map((level) => level.map((a) => a.id)), [['d3.3'], ['d3.2'], ['d3']]);
	const [entry, loan] = [await queries.getLemma('d3'), await queries.getLemma('k_descend')];
	assert.deepEqual([entry.reflex_count, entry.lang_count, entry.clades], [5, 2, 'Old Dravidian,S. Dravidian I']);
	assert.equal(loan.notes, 'rare\n\nProbably borrowed from Tamil (S1990).');
	// in all that goes by entries, the words of two stems have the same origin
	const { rows } = await queries.compareLanguages('Tamil', 'Kannada');
	assert.deepEqual(rows.map(({ entryId, left, right }) => [entryId, left.length, right.length]), [['d3', 3, 2]]);
	const [meaning] = await queries.compareLanguageConcepts('Tamil', 'Kannada');
	assert.deepEqual(meaning.sharedEtyma.map(({ word }) => word), ['*iṟ-']);
	assert.deepEqual((await queries.getConceptReflexes('d3', String(DESCEND))).map((l) => l.id).sort(), ['k_descend', 't_descend', 't_godown']);
	const { rows: heads } = await list('entries', {}, { conceptId: String(DESCEND) });
	assert.deepEqual(heads.map((row) => [row.id, row.concept_match]), [['d3', 4]]);
	const lexicon = (id) => server.unpackLexicon(JSON.parse(inflateRawSync(server.languageWords(id)).toString()));
	const above = (word) => (word ? [word.id, ...above(word.older)] : []);
	assert.deepEqual(['iṟu', 'iṟaṅkal'].map((spelling) => above(lexicon('Tamil').words.find(({ word }) => word === spelling).older)), [['d3'], ['d3.3', 'd3.2', 'd3']]);
	assert.ok(!server.allEntryIds().some(({ entry }) => entry.startsWith('d3.')), 'a stem has no finished page');
});

test('the meanings that words are linked to', async () => {
	const { reflexes } = await queries.getDescendants('1');
	assert.deepEqual(reflexes.find((r) => r.lemma.id === 'p_house').concepts.map((c) => c.name), ['HOUSE', 'HUT']);
	assert.deepEqual((await queries.getConceptReflexes('1', String(HOUSE))).map((l) => l.id), ['1', 'h_house', 'p_house']);
	const said = async (language) => (await queries.getWordsForMeaning(HOUSE, language)).map((l) => [l.id, l.origin_lemma?.word ?? '']).sort();
	assert.deepEqual(await said('H'), [['h_building', ''], ['h_house', 'gr̥há']]);
	assert.deepEqual(await said('Tamil'), []);
	const { rows } = await list('entries', {}, { conceptId: String(HOUSE) });
	assert.deepEqual(rows.map((row) => [row.id, row.concept_match]), [['1', 3]]);
});

test('prerendered pages say the same as the queries in the browser', async () => {
	const headwords = await wholeList('entries', {});
	assert.deepEqual(server.allEntryIds().map((e) => e.entry), [...headwords, 'h_house'], 'the last one gave Punjabi a loan');
	assert.equal(server.resolveEntryId('old house'), 'h_house');
	assert.equal(server.getEntryMeta('no such word'), null);
	for (const id of ['1', '3', '4', 'd1', 'h_house', 'p_house', 'h_building', 'g5', 'g5_1']) {
		const [before, after, graph] = [server.getEntryMeta(id), await queries.getLemma(id), await queries.getEntryGraph(id)];
		for (const field of ['id', 'word', 'gloss', 'native', 'phonemic', 'notes', 'tags', 'etymology', 'relation', 'origin_lemma_id', 'text_blocks'])
			assert.deepEqual(before[field] ?? null, after[field] ?? null, `${field} of ${id}`);
		const [cited, shown] = [before, after].map(({ references }) => references.map((r) => [r.id, r.short, r.source, r.locator ?? '']));
		assert.deepEqual(cited, shown, `references of ${id}`);
		assert.deepEqual(server.getEntryGraph(id), graph);
	}
	assert.equal(server.globalStats().forms, (await list('reflexes')).count);

	// the page of a meaning: the likeliest everyday word of each language first, with its origin
	const house = server.unpackMeaning(server.meaning(HOUSE));
	assert.deepEqual([house.name, house.topic, house.forms], ['HOUSE', 'The house', 4]);
	assert.deepEqual(house.origins, [{ id: '1', word: 'gr̥há', language: 'Indo-Aryan', gloss: 'house', languages: 2, group: false }]);
	assert.deepEqual(
		house.words.map((w) => [w.language.name, w.word, w.origin, w.known, w.others.map((o) => [o.word, o.origin])]),
		[
			['Punjabi', 'gharu', 0, 'linked', []],
			['Hindi', 'ghar', 0, 'linked', [['makān', -1]]]
		]
	);
	const said = (language, name, word) => ({ language, name, word });
	assert.deepEqual(house.before, [
		{ id: 0, name: 'lair', languages: 2, words: [{ id: '1', word: 'gr̥há', gloss: 'lair', now: [said('P', 'Punjabi', 'gharu'), said('Tamil', 'Tamil', 'kari')] }] }
	]);
	assert.deepEqual(house.after.map(({ id, name, words }) => [id, name, words[0].now]), [[HUT, 'hut', [said('H', 'Hindi', 'ghar')]]]);
	const dated = (language, name, word, id, text, from, to) => ({ language, name, word, id, text, from, to });
	assert.deepEqual(house.times, [
		{ origin: 0, id: '1', word: 'gr̥há', gloss: 'house', words: [dated('Indo-Aryan', 'Indo-Aryan', 'gr̥há', '1', 'R̥gveda', -1500, -1000), dated('H', 'Hindi', 'ghar', 'h_house', 'Padmāvat', 1545, 1545)] }
	]);
	assert.deepEqual(server.changeList(), { topics: ['Motion', 'The house'], changes: [['lair', HOUSE, 'house', 1, 2, '1']] });
	assert.equal(server.meaning(1), null, 'a meaning that no word has');
	assert.deepEqual(server.meaningList().meanings.map(([id, name, , , languages]) => [id, name, languages]), [[DESCEND, 'GO DOWN (DESCEND)', 2], [HOUSE, 'HOUSE', 2], [HUT, 'HUT', 1]]);
	assert.deepEqual(server.meaningsBySpelling('gh'), { ghar: [HOUSE, 1], gharu: [HOUSE, 1, HUT, 1] });
	assert.deepEqual(server.dialectPlaces(), { P: ['Ludhiana'] });
	assert.deepEqual(server.languageList().find(([id]) => id === 'P').slice(0, 3), ['P', 'Punjabi', 'Punjabic']);

	// the page of a language: what its words come from, who recorded them, and its words in one file
	const own = (id) => current.filter((f) => f.Language_ID === id);
	for (const id of ['P', 'H', 'Tamil', 'Indo-Aryan']) {
		const page = server.languagePage(id);
		const { words } = server.unpackLexicon(JSON.parse(inflateRawSync(server.languageWords(id)).toString()));
		assert.deepEqual(words.map((w) => w.word).sort(), own(id).map((f) => f.Form.normalize('NFC')).sort(), `words of ${id}`);
		assert.equal(page.kinds.reduce((sum, kind) => sum + kind.words, 0), words.length);
		page.kinds.forEach((kind, i) => assert.equal(words.filter((w) => w.kind === i).length, kind.words, `${kind.name} in ${id}`));
		for (const [i, source] of page.sources.entries()) {
			assert.equal(source.words, own(id).filter((f) => cites(f, source.id)).length, `${source.id} in ${id}`);
			assert.equal(words.filter((w) => w.sources.includes(i)).length, source.words);
		}
		for (const { word, older } of words.filter((w) => w.older?.id)) assert.equal(older.word, byId.get(older.id).Form.normalize('NFC'), `origin of ${word}`);
		// what the words of two languages find each other by
		assert.deepEqual(words.flatMap((w) => w.id || []).sort(), own(id).filter((f) => heirsAbroad(f).length).map((f) => f.ID).sort(), `words of ${id} that others come from`);
		for (const { older } of words.filter((w) => w.older?.id)) assert.equal(older.older?.id ?? '', olderThan(older.id), `what lies above ${older.word}`);
		assert.ok(words.every((w) => w.loan === page.kinds[w.kind].loan));
		const found = (spelling) => words.find((w) => w.word === spelling);
		const kindOf = (spelling) => page.kinds[found(spelling).kind];
		if (id === 'H') {
			assert.deepEqual(page.kinds.slice(-2).map(({ name, loan, words }) => [name, loan, words]), [['Built from other words', false, 3], ['Not linked yet', false, 1]]);
			const built = ['gharghar', 'makāndār', 'makāndārin']; // a word that is built from others does not count as one of theirs
			assert.deepEqual(built.map((word) => [kindOf(word).name, found(word).older]), built.map(() => ['Built from other words', null]));
		}
		if (id === 'Tamil') assert.deepEqual([kindOf('popaṭu').name, found('popaṭu').older.language], ['Loans from Indo-Aryan', 'Indo-Aryan'], 'no Sanskrit word');
		if (id !== 'P') continue;
		assert.deepEqual([page.time, page.dialects.map((d) => [d.name, d.words])], [0, [['Ludhiana', current.filter((f) => tagsOf(f)[0].startsWith('dialect:')).length]]]);
		assert.deepEqual([kindOf('gharu').name, kindOf('gharu').loan], ['Sanskrit, in the Rigveda', false]);
		assert.deepEqual([kindOf('popaṭ').name, kindOf('popaṭ').loan], ['Indo-Aryan, no old form known', false]);
		assert.deepEqual([kindOf('makān-ghar').name, kindOf('makān-ghar').loan, found('makān-ghar').older.word], ['Loans from Indo-Aryan', true, 'ghar']);
	}
	assert.equal(server.languagePage('no such language'), null);
	assert.equal(server.languageWords('no such language'), null);

	// two languages: the words of each for all meanings
	const meant = (id) => server.unpackMeanings(JSON.parse(inflateRawSync(server.languageMeanings(id)).toString()));
	assert.deepEqual([...meant('P')], [[HOUSE, { word: 'gharu', loan: false, old: { id: '1', word: 'gr̥há' }, guessed: false }], [HUT, { word: 'gharu', loan: false, old: { id: '1', word: 'gr̥há' }, guessed: false }]]);
	assert.deepEqual([meant('H').get(HOUSE).old, [...meant('Kannada')].map(([id, { old }]) => [id, old.id])], [{ id: '1', word: 'gr̥há' }, [[DESCEND, 'd3']]], 'the entry of a stem');
	assert.equal(server.languageMeanings('no such language'), null);
	assert.deepEqual(JSON.parse(inflateRawSync(server.everydayFile()).toString()), {}, 'no language has enough everyday words here');
	assert.equal(server.everyday().P[0], 1);

	// all languages with each other, by the old words that those come from
	const { languages } = server.unpackComparison(JSON.parse(inflateRawSync(server.comparisonFile('everyday')).toString()));
	assert.deepEqual(languages, [], 'too few are known here');
	assert.equal(server.comparisonFile('no such comparison'), null);

	// the texts: all that are cited, by date, and the page of one
	const texts = server.textList();
	const order = ['veda', 'epic', 'poem', 'hymns', 'songs'];
	assert.equal(texts.words, citedFrom.size);
	assert.deepEqual(texts.texts.map(([id, , , , , , , , words]) => [id, words]), order.map((id) => [id, citedBy(id).length]));
	assert.deepEqual(texts.texts[3], ['hymns', 'Hymns', '', texts.languages.indexOf('Hindi'), 'corpus', 1450, 1604, 1, citedBy('hymns').length]);
	assert.deepEqual(server.allTextIds(), order.map((text) => ({ text })));
	const poem = server.getText('poem');
	assert.deepEqual(
		poem.datedBy.map(({ reference, id, pages }) => [reference?.short ?? null, id, pages]),
		[['B1984', 'dedr', '35, 40'], [null, 'lost2005', '']]
	);
	assert.deepEqual([poem.words, poem.firsts], [citedBy('poem').length, citedBy('poem', true).length]);
	assert.deepEqual(poem.near.map((text) => text.id), ['veda', 'epic', 'poem', 'hymns'], 'neither undated nor uncited texts');
	assert.equal(poem.languages.reduce((sum, language) => sum + language.words, 0), poem.words);
	assert.equal(poem.sources[0].words, Math.max(...['CDIAL', 'survey'].map((source) => citedBy('poem').filter((id) => cites(byId.get(id), source)).length)));
	assert.deepEqual(server.getText('songs').near, []);
	assert.equal(server.getText('no such text'), null);
	assert.deepEqual(['dedr', 'survey'].map((source) => server.textsDatedBy(source).map((text) => text.id)), [['veda', 'poem'], []]);
});

test('the file with the words of a page says the same as the database', async () => {
	const ids = server.allEntryIds().map(({ entry }) => entry);
	const filed = new Map();
	for (const n of server.wordFiles()) for (const page of queries.fromFile(JSON.parse(inflateRawSync(await server.wordFile(n))))) filed.set(page.entry.id, page);
	assert.deepEqual([...filed.keys()].sort(), [...ids].sort());
	for (const id of ids.filter((id) => !/^g\d/.test(id) || id.endsWith('5'))) {
		const family = await queries.askFamily(id);
		const answers = { entry: await queries.askEntry(id), about: await queries.askAbout(id), family, dates: await queries.askDates(family) };
		assert.deepEqual(filed.get(id), plain(answers), id);
		const { entry, about } = await server.wordPageHead(id);
		assert.deepEqual(plain({ entry, about }), { entry: filed.get(id).entry, about: filed.get(id).about }, `the finished page of ${id}`);
	}
	const { entry, family } = filed.get('1');
	assert.deepEqual([entry.word, entry.references.map(({ short }) => short)], ['gr̥há', ['T1966']]);
	assert.deepEqual(family.reflexes.map(({ lemma }) => [lemma.language.name, lemma.word]).slice(0, 2), [['Hindi', 'ghar'], ['Punjabi', 'gharu']]);
	// any other word, one that has a new id, one that another replaced, and one that is gone
	assert.equal((await queries.wordPage('p_house')).entry.word, 'gharu');
	assert.equal((await queries.wordEntry('old house')).id, 'h_house');
	assert.equal((await queries.wordEntry('5')).redirect_to, '1');
	assert.equal(await queries.wordPage('no such word'), null);
});

test('the files with the first words of a list say the same as the database', async () => {
	const inFile = (file) => fromColumns(JSON.parse(inflateRawSync(file)));
	const same = (file, { rows }, name) => {
		assert.ok(rows.length, name);
		assert.deepEqual(inFile(file), fromColumns(queries.listFile(rows)), name);
	};
	const begins = { order: 'origin', offset: 0, limit: 100 };
	for (const of of ['CDIAL', 'survey', 'dedr']) same(await server.listBegins({ of }), await queries.findWords(NO_SEARCH, { of, ...begins }), of);
	const { start } = server.wordsPage();
	same(await server.listBegins({ start }), await queries.findWords(NO_SEARCH, { start, ...begins }), 'all words');
	for (const { text: textId } of server.allTextIds())
		same(await server.textBegins(textId), await queries.fetchLemmaList({ mode: 'reflexes', textId, params: {}, withOrigin: true }), textId);
	const house = inFile(await server.listBegins({ of: 'CDIAL' })).find(({ id }) => id === '1');
	assert.deepEqual([house.word, house.language, house.references.map(({ id, short }) => [id, short])], ['gr̥há', { id: 'Indo-Aryan', name: 'Indo-Aryan' }, [['CDIAL', 'T1966']]]);
	assert.deepEqual(inFile(await server.listBegins({ of: 'no such source' })), []);
});

test('the finished lists of headwords, words and sources have what the tables have', () => {
	const { words: headwords, below } = server.unpackHeadwords(JSON.parse(inflateRawSync(server.headwordFile())));
	const page = server.headwordsPage();
	assert.deepEqual(headwords.map(({ id }) => id).sort(), idsWhere(isHeadword));
	assert.deepEqual(JSON.parse(inflateRawSync(server.headwordRows())).map(server.idOf), headwords.map(({ id }) => id));
	assert.equal(page.total, headwords.length);
	assert.deepEqual(page.languages.map(({ id, words }) => [id, words]).sort(), Object.entries(countBy(idsWhere(isHeadword), (id) => byId.get(id).Language_ID)).sort());
	const [house, hut] = ['1', 'd1'].map((id) => headwords.find((word) => word.id === id));
	assert.deepEqual([house.heirs.map((place) => below[place]).sort(), house.root, house.compared, house.guessed], [['H', 'P'], true, true, false]);
	assert.deepEqual([hut.heirs.map((place) => below[place]), server.headwordsPage().languages[hut.language].id], [['Tamil'], 'PDr']);
	assert.deepEqual(['1', 'd1', 'j1'].map((id) => server.EARLIEST[headwords.find((word) => word.id === id).earliest]), ['Rigveda', 'Reconstructed', 'No old form known']);
	const nameless = headwords.filter(({ id }) => !byId.get(id).Gloss);
	assert.ok(nameless.length > 50);
	for (const { gloss, guessed, count } of nameless) assert.ok(guessed && (gloss || count < 3), 'a meaning from the descendants');

	// all words, and the sources
	const { total, start, sources } = server.wordsPage();
	assert.equal(total, current.length);
	assert.ok(isHeadword(byId.get(server.idOf(start))));
	assert.deepEqual(sources.map(({ id, words }) => [id, words]), [...['CDIAL', 'survey', 'dedr']].map((id) => [id, idsWhere((f) => cites(f, id)).length]).sort((a, b) => b[1] - a[1]));
	const spoken = (source) => countBy(current.filter((f) => cites(f, source)), (f) => f.Language_ID);
	const all = server.sourcesPage();
	const counted = new Map(new Database(join(folder, 'site.db'), { readonly: true }).prepare('SELECT id, unetymologised_count FROM "references"').raw().all());
	for (const { id, words, languages, entered } of all.sources) {
		assert.deepEqual(Object.fromEntries(languages.map(([place, n]) => [all.languages[place].id, n])), { ...spoken(id) });
		assert.equal(words, idsWhere((f) => cites(f, id)).length);
		assert.equal(entered, words ? 2 : 3);
		const one = server.sourcePage(id);
		assert.deepEqual([one.total, one.of], [words, id]);
		const open = idsWhere((f) => cites(f, id) && hasNoLink(f)).length;
		assert.deepEqual([one.unlinked, counted.get(id)], [open, open], `words of ${id} that are linked to nothing`);
		assert.deepEqual(Object.fromEntries(one.languages.map(({ id, words }) => [id, words])), { ...spoken(id) });
		assert.equal(one.placeless, id === 'dedr', 'only a reconstructed language');
	}
	assert.equal(server.sourcePage('no such source'), null);
});

/** What the lists and searches should find, straight from the tables above. */
const current = forms.filter((f) => !f.Redirect);
const parent = new Map(edges.filter((e) => e.Rank === 1 && ['reflex', 'variant', 'borrowed'].includes(e.Kind)).map((e) => [e.Child_ID, e.Parent_ID]));
const idsWhere = (test) => current.filter(test).map((f) => f.ID).sort();
/** The word of another language that a word comes from, by whatever steps, or ''. Only a stem comes from an entry of its own language. */
const olderThan = (id) => {
	let above = parent.get(id);
	while (above && !id.startsWith('d3.') && byId.get(above).Language_ID === byId.get(id).Language_ID) above = parent.get(above);
	return above ?? '';
};
const heirs = Map.groupBy(current.filter((f) => parent.has(f.ID)), (f) => parent.get(f.ID));
const heirsBelow = (id) => (heirs.get(id) ?? []).flatMap((f) => [f, ...heirsBelow(f.ID)]);
const heirsAbroad = (f) => heirsBelow(f.ID).filter((heir) => heir.Language_ID !== f.Language_ID);
const tagsOf = (f) => (f.Tags ?? '').split(' ');
// h_everyhouse is none: it is only built from 1, and no other language has it
const isHeadword = (f) => (!parent.has(f.ID) && f.Status === 'entry') || ['s_run', 'i_run'].includes(f.ID);
const isBuilt = (f) => edges.some((e) => e.Child_ID === f.ID && e.Rank === 1 && ['component', 'derived'].includes(e.Kind));
const hasNoLink = (f) => f.Status === 'unlinked' && !isBuilt(f);
const countBy = (list, key) => Object.fromEntries(Object.entries(Object.groupBy(list, key)).map(([name, rows]) => [name, rows.length]));
const cites = (f, source) => (f.Source ?? '').split(';').some((s) => s.split('[')[0] === source);

/** The words that are cited from a text, or only those that no earlier one is cited for. */
const citedBy = (text, first = false) =>
	[...citedFrom].filter(([, ids]) => (first ? ids[0] === text : ids.includes(text))).map(([id]) => id).sort();

test('the words of a text, and when a word was first in use', async () => {
	for (const textId of ['veda', 'epic', 'poem', 'hymns', 'songs']) {
		assert.deepEqual((await wholeList('reflexes', {}, { textId })).sort(), citedBy(textId));
		const firsts = await wholeList('reflexes', { earliestOnly: true }, { textId });
		assert.deepEqual(firsts.sort(), textId === 'songs' ? [] : citedBy(textId, true), `earliest from ${textId}`);
	}
	assert.deepEqual(
		(await wholeList('reflexes', { earliestOnly: true, gloss: 'water', origin_lang: 'P' }, { textId: 'epic' })).sort(),
		citedBy('epic', true).filter((id) => byId.get(id).Gloss.toLowerCase().includes('water') && byId.get(id).Language_ID === 'P')
	);
	assert.equal((await list('reflexes', {}, { textId: 'no such text' })).count, 0);

	const { rows } = await list('reflexes', {}, { textId: 'hymns' });
	for (const row of rows) {
		assert.deepEqual(row.dates.texts.map((text) => text.id), citedFrom.get(row.id));
		assert.deepEqual({ from: row.dates.from, to: row.dates.to }, yearsOf(citedFrom.get(row.id)));
	}
	assert.equal((await list('reflexes', {}, { referenceId: 'survey' })).rows[0].dates, undefined, 'only where they are shown');

	const dates = await queries.getTextDates(['1', 'h_house', 'h_variant', 'h_building', 'no such word']);
	assert.deepEqual([...dates.keys()], ['1', 'h_house', 'h_variant']);
	assert.deepEqual([dates.get('1').from, dates.get('1').to], [-1500, -1000]);
	assert.deepEqual([dates.get('h_house').from, dates.get('h_house').to], [1545, 1545], 'the year of the quotation');
	assert.deepEqual([dates.get('h_variant').from, dates.get('h_variant').to], [null, null]);
	const { id, title, author, from, to, circa } = dates.get('h_house').texts[0];
	assert.deepEqual([id, title, author, from, to, circa], ['poem', 'Padmāvat', 'Jāyasī', 1540, 1541, 0]);
	assert.deepEqual((await queries.getCitedTexts()).map((text) => text.id), ['veda', 'epic', 'poem', 'hymns', 'songs']);
});

test('lists', async () => {
	assert.deepEqual((await wholeList('reflexes', {})).sort(), idsWhere(() => true));
	assert.deepEqual((await wholeList('entries', {})).sort(), idsWhere(isHeadword));
	assert.deepEqual((await wholeList('lexicon', {}, { languageId: 'P' })).sort(), idsWhere((f) => f.Language_ID === 'P'));
	assert.deepEqual((await wholeList('reflexes', {}, { referenceId: 'survey' })).sort(), idsWhere((f) => cites(f, 'survey')));
	assert.deepEqual((await wholeList('reflexes', { origin_lang: 'Pk' })).sort(), idsWhere((f) => f.Language_ID === 'Pk'));
	assert.deepEqual((await wholeList('reflexes', { tags: 'm pl' })).sort(), idsWhere((f) => ['m', 'pl'].every((t) => tagsOf(f).includes(t))));
	assert.deepEqual((await wholeList('reflexes', { unetymologised: true })).sort(), idsWhere(hasNoLink));
	assert.deepEqual(
		(await wholeList('reflexes', { source: 'S1990', gloss: 'fire', origin_lang: 'H' })).sort(),
		idsWhere((f) => cites(f, 'survey') && f.Gloss.includes('fire') && f.Language_ID === 'H')
	);
	assert.deepEqual((await wholeList('entries', { crossFamilyOnly: true })).sort(), ['1', 'd1']);
	const words = (await wholeList('reflexes', { sort: 'desc-word', origin_lang: 'H' })).map((id) => byId.get(id).Form);
	assert.deepEqual(words, words.toSorted((a, b) => (a < b ? 1 : a > b ? -1 : 0)));
	// a word whose origin is stored far away shows it all the same
	const { rows } = await list('lexicon', {}, { languageId: 'P', withOrigin: true });
	for (const row of rows) assert.equal(row.origin_lemma?.id, parent.get(row.id));
});

test('searches find what is there, with and without diacritics', async () => {
	const ways = [
		['reflexes', false, (text) => (text ?? '').toLowerCase()],
		['entries', true, (text) => unicodeSearchFold(text ?? '')]
	];
	for (const [mode, relaxed, change] of ways) {
		const has = (text, needle) => change(text).includes(change(needle));
		const finds = async (search, test) =>
			assert.deepEqual((await wholeList(mode, { ...search, relaxed })).sort(), idsWhere((f) => (!relaxed || isHeadword(f)) && test(f)), JSON.stringify(search));
		// a word, its beginning, its middle, several words, across punctuation, and nothing at all
		for (const gloss of ['water', 'WAT', 'ater', 'to water', 'water (pl', 'tree-t', 'arbol', 'árbol', ';', 'nowhere']) await finds({ gloss }, (f) => has(f.Gloss, gloss));
		for (const notes of ['see fire', 'family”', 'ā', '“']) await finds({ notes }, (f) => has(f.Description, notes));
		for (const form of ['ghar', 'gr̥', 'dha', 'dʰā', 'kʰ', '-12']) await finds({ form }, (f) => has(f.Form, form));
		await finds({ origin: 'pā' }, (f) => parent.has(f.ID) && has(byId.get(parent.get(f.ID)).Form, 'pā'));
	}
	// the search box looks at everything a row shows
	const found = await wholeList('entries', { word: 'householder' });
	assert.deepEqual(found, ['3']);
	assert.ok((await wholeList('entries', { word: 'gharu', relaxed: true })).length === 0);
	assert.ok((await wholeList('reflexes', { word: 'h_house' })).includes('h_house'), 'a public id');
	assert.ok((await wholeList('reflexes', { word: 'Hindi' })).length >= idsWhere((f) => f.Language_ID === 'H').length, 'a language');
	// the fields on the page of a text find the same as those of the list of all words
	for (const [field, name, typed] of [['form', 'word', ['ghar', 'GRHA', 'घर']], ['gloss', 'meaning', ['wat', 'to water', 'tree-t', ';']], ['notes', 'note', ['see fire', 'ka']], ['origin', 'from', ['pa']]])
		for (const text of typed) {
			const { rows } = await queries.findWords({ ...NO_SEARCH, [name]: text }, { order: 'origin', offset: 0, limit: 20_000 });
			assert.deepEqual((await wholeList('reflexes', { [field]: text, relaxed: true })).sort(), rows.map((row) => row.id).sort(), `${field} ${text}`);
		}
});

test('words are found by the parts of their entries', async () => {
	const find = (search, more) => queries.findWords({ ...NO_SEARCH, ...search }, { order: 'origin', offset: 0, limit: 20_000, ...more });
	const finds = async (search, test, more) => {
		const { count, rows } = await find(search, more);
		assert.deepEqual(rows.map((row) => row.id).sort(), idsWhere(test), JSON.stringify(search));
		assert.equal(count, rows.length);
	};
	const spelledLike = (typed) => (f) => looseSpelling(f.Form).startsWith(looseSpelling(typed));
	const borrowed = new Set(edges.filter((e) => e.Kind === 'borrowed' && e.Rank === 1).map((e) => e.Child_ID));
	const inherited = new Set(edges.filter((e) => e.Kind === 'reflex' && e.Rank === 1).map((e) => e.Child_ID));

	for (const word of ['ghar', 'gaa', 'grha', 'makaa']) await finds({ word }, spelledLike(word));
	// gaon, too, is a way to write gā̃o
	await finds({ word: 'pazham' }, (f) => ['d2', 't_fruit'].includes(f.ID));
	await finds({ word: 'param' }, spelledLike('param'));
	await finds({ word: 'makaan' }, (f) => spelledLike('makaan')(f) || looseSpelling(f.Form) === looseSpelling('makaa'));
	// in another script, a word is also found by any part of what is written in that script
	await finds({ word: 'घर' }, spelledLike('ghar'));
	await finds({ word: 'ਘਰ' }, (f) => spelledLike('ghar')(f) || f.ID === 'p_loan');
	await finds({ word: 'ਦੁੱਧ' }, (f) => f.ID === 'p_milk');
	await finds({ word: '-12' }, (f) => f.Form.includes('-12'));
	for (const meaning of ['water', 'wat', 'tree-t', 'arbol', 'house (b']) await finds({ meaning }, (f) => startsWord(meaning)(f.Gloss));
	await finds({ language: 'punjabi' }, (f) => f.Language_ID === 'P');
	await finds({ language: 'Sanskrit' }, (f) => f.Language_ID === 'Indo-Aryan');
	await finds({ language: 'dravidian' }, (f) => ['PDr', 'Tamil', 'Kannada'].includes(f.Language_ID));
	await finds({ language: 'Ludhiana' }, (f) => tagsOf(f).includes('dialect:P:ludh:Ludhiana'));
	for (const from of ['gr̥há [1]', '1']) await finds({ from }, (f) => parent.get(f.ID) === '1');
	await finds({ from: 'grha' }, (f) => parent.has(f.ID) && spelledLike('grha')(byId.get(parent.get(f.ID))));
	await finds({ from: 'Proto-Dravidian' }, (f) => byId.get(parent.get(f.ID))?.Language_ID === 'PDr');
	await finds({ kind: 'old' }, isHeadword);
	await finds({ kind: 'built' }, isBuilt);
	await finds({ kind: 'unlinked' }, hasNoLink);
	for (const kind of ['built', 'unlinked']) for (const { id, built } of (await find({ kind })).rows) assert.equal(built, kind === 'built' ? 1 : 0, id);
	await finds({ kind: 'borrowed' }, (f) => borrowed.has(f.ID));
	await finds({ kind: 'inherited' }, (f) => inherited.has(f.ID));
	await finds({ note: 'see fire' }, (f) => startsWord('see fire')(f.Description ?? ''));
	await finds({ note: 'ludhiana' }, (f) => tagsOf(f).includes('dialect:P:ludh:Ludhiana'));
	for (const source of ['T1966', 'turner', 'A comparative dictionary', 'Turner 1966 [CDIAL]']) await finds({ source }, (f) => cites(f, 'CDIAL'));
	await finds({ meaning: 'water', language: 'Hindi', source: 'survey' }, (f) => f.Language_ID === 'H' && cites(f, 'survey') && startsWord('water')(f.Gloss));
	await finds({ meaning: 'fire', word: 'ka' }, (f) => cites(f, 'survey') && startsWord('fire')(f.Gloss) && spelledLike('ka')(f), { of: 'survey' });
	await finds({}, (f) => cites(f, 'survey'), { of: 'survey' });
	await finds({ word: 'icelandic' }, () => false);
	const anywhere = async (any) => (await find({ any })).rows.map((row) => row.id);
	const [house, one] = await Promise.all(['house', '1'].map(anywhere));
	for (const id of idsWhere((f) => startsWord('house')(f.Gloss))) assert.ok(house.includes(id));
	for (const id of idsWhere((f) => f.ID === '1' || parent.get(f.ID) === '1')) assert.ok(one.includes(id), 'an entry by its number, and its words');
	assert.equal((await find({ meaning: 'house' })).meaning.id, HOUSE, 'a meaning that has a page of its own');
	assert.equal((await find({ meaning: 'householder' })).meaning, undefined);
});

test('the found words come by their families, the closest first', async () => {
	const find = (search, more) => queries.findWords({ ...NO_SEARCH, ...search }, { order: 'origin', offset: 0, limit: 20_000, ...more });
	const ids = ({ rows }) => rows.map((row) => row.id);
	// spelled like it: ghar and *ghar-. The words with the origin of ghar come with it.
	assert.deepEqual(ids(await find({ word: 'ghar' })), ['h_house', 'p_house', 'd1', 'h_variant', 'p_variant', 'h_lord', 'h_everyhouse']);
	const familyOf = (id) => parent.get(id) ?? (isHeadword(byId.get(id)) ? id : null);
	const water = await find({ meaning: 'water' });
	const families = ids(water).map(familyOf);
	const runs = families.filter((family, i) => family !== families[i - 1]);
	assert.equal(runs.length, new Set(runs).size, 'each family once');
	const sizes = runs.map((family) => families.filter((other) => other === family).length);
	assert.deepEqual(sizes.slice(0, -1), sizes.slice(0, -1).toSorted((a, b) => b - a), 'the largest first, and words without an origin last');
	assert.equal(runs.at(-1), null);
	ids(water).forEach((id, i) => assert.ok(families[i] !== id || families[i - 1] !== id, 'the old word before those that come from it'));
	const pages = await Promise.all([0, 40, 80].map((offset) => find({ meaning: 'water' }, { offset, limit: 40 })));
	assert.deepEqual(pages.flatMap(ids), ids(water).slice(0, 120));

	// all words, with those before the first headword at the end
	const { start } = server.wordsPage();
	const everything = await find({}, { start });
	assert.equal(everything.rows[0].id, server.idOf(start));
	assert.deepEqual(ids(everything).sort(), idsWhere(() => true));
	assert.deepEqual(ids(await find({}, { start, offset: everything.count - 30, limit: 40 })), ids(everything).slice(-30));
	const spelled = (await find({ language: 'Hindi' }, { order: 'word' })).rows.map((row) => row.word);
	assert.deepEqual(spelled, spelled.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
	const spoken = (await find({ meaning: 'fire' }, { order: 'language' })).rows.map((row) => row.language.id);
	assert.equal(spoken.filter((id, i) => id !== spoken[i - 1]).length, new Set(spoken).size);

	// what the found words have in common
	const { languages, sources, origins } = await queries.tallyWords({ ...NO_SEARCH, meaning: 'water' });
	const found = ids(water).map((id) => byId.get(id));
	const counted = (list) => Object.fromEntries(list.map(({ id, words }) => [id, words]));
	assert.deepEqual(counted(languages), countBy(found, (f) => f.Language_ID));
	for (const { id, words } of sources) assert.equal(words, found.filter((f) => cites(f, id)).length);
	assert.deepEqual(origins.map(({ words }) => words), sizes.slice(0, 8));
	// a variant of a word that comes from nothing has no older word either
	assert.deepEqual(ids(await find({ word: 'makandar' })), ['h_owner', 'h_owner2']);
	assert.deepEqual((await queries.tallyWords({ ...NO_SEARCH, word: 'makandar' })).origins, []);
	for (const { id, words, name } of origins) assert.deepEqual([families.filter((family) => family === id).length, byId.get(id).Form.normalize('NFC')], [words, name]);
	const fromSurvey = await queries.tallyWords({ ...NO_SEARCH, meaning: 'water' }, 'survey');
	assert.deepEqual(counted(fromSurvey.languages), countBy(found.filter((f) => cites(f, 'survey')), (f) => f.Language_ID));
});

test('sources of one name are told apart by the language of most of their words', async () => {
	const book = { short: 'B1908', source: 'T\\. Grahame Bailey\\.\n*The Languages of the Northern Himalayas*\\.\nLondon, 1908\\.' };
	const grammar = { ...book, id: 'dedr', source: 'George Grierson\\.\n*A Grammar*\\.\nLondon, 1908\\.' };
	const apart = await queries.tellApart([{ ...book, id: 'CDIAL' }, grammar, { ...book, id: 'survey' }]);
	const mostly = (source) => {
		const [[most]] = Object.entries(countBy(current.filter((f) => cites(f, source)), (f) => f.Language_ID)).sort((a, b) => b[1] - a[1]);
		return { H: 'Hindi', P: 'Punjabi' }[most] ?? most;
	};
	assert.deepEqual([...apart], [['CDIAL', mostly('CDIAL')], ['survey', mostly('survey')]]);
	assert.equal(new Set(apart.values()).size, 2);
});

test('the search box finds headwords and their descendants, however they are typed', async () => {
	const { heads, headCount } = await queries.suggestWords('gr̥HAA');
	assert.deepEqual(heads.map((h) => [h.id, h.old, h.languages]), [['1', 'gr̥há', 2], ['3', 'gr̥hapati', 1], ['4', 'gr̥hagr̥ha', 0]]);
	assert.equal(headCount, 3, 'the retired gr̥hā is not among them');
	assert.deepEqual(heads.map((h) => h.exact), [true, false, false]);

	const fruit = await queries.suggestWords('pazham');
	assert.deepEqual([fruit.heads.map((h) => h.old), fruit.later.map((h) => h.word)], [['*paẓ-am'], ['paṛ̆am']]);

	// a headword and descendants of others can be spelled alike
	const ghar = await queries.suggestWords('ghar');
	assert.deepEqual(ghar.heads.map((h) => h.id), ['d1']);
	const [first, second] = ghar.later;
	assert.deepEqual(first, { id: '1', old: 'gr̥há', word: 'ghar', gloss: 'house', language: 'Hindi', languages: 1, loan: false, exact: true });
	assert.deepEqual([second.word, second.languages], ['ghara', 2], 'then longer words, the most widespread first');

	const loans = async (typed) => (await queries.suggestWords(typed)).later.map((h) => [h.word, h.loan]);
	assert.deepEqual(await loans('makaan-ghar'), [['makān-ghar', true]]);
	assert.deepEqual(await loans('gharpati'), [['gharpati', false]]);
	assert.deepEqual((await queries.suggestWords('gh')).later, [], 'two letters are too few to guess the rest');
	assert.deepEqual(await queries.suggestWords('گھر'), { heads: [], headCount: 0, later: [], laterCount: 0 });

	assert.deepEqual((await queries.suggestWords('griha')).heads.map((h) => h.old), ['gr̥há', 'gr̥hapati', 'gr̥hagr̥ha']);
	assert.deepEqual([await loans('gari'), await loans('கரி')], [[['kari', false]], [['kari', false]]], 'Tamil as it is spoken, and in its script');
	const ownScript = await queries.suggestWords('घर');
	assert.deepEqual([ownScript.headCount, ownScript.laterCount], [ghar.headCount, ghar.laterCount]);
	assert.deepEqual(ownScript.later.slice(0, 2).map((h) => [h.word, h.exact]), [['ghara', true], ['ghar', true]], 'with or without the last vowel');
	const numbered = async (typed) => (await queries.suggestNumbered(typed)).map((h) => [h.id, h.old, h.languages]);
	assert.deepEqual(await numbered('1'), [['1', 'gr̥há', 2], ['d1', '*ghar-', 1], ['j1', 'popaṭ', 1]]);
	assert.deepEqual(await numbered('J1'), [['j1', 'popaṭ', 1]]);
	assert.deepEqual([await numbered('D1 '), await numbered('7'), await numbered('ghar')], [[['d1', '*ghar-', 1]], [], []]);
	assert.deepEqual(await numbered('5'), [['5', 'gr̥hā', 0]], 'the page of a retired entry leads on to the one that took its place');
});

test('the search box finds the headwords behind a meaning', async () => {
	const concept = (await queries.getConceptList()).find((c) => c.name === 'HOUSE');
	const found = await queries.suggestHeadsOfConcept(concept.id);
	assert.deepEqual([found[0].id, found[0].old, found[0].gloss], ['1', 'gr̥há', 'house']);
	assert.equal(found.length, Math.min(7, concept.etyma_count));
});

test('columns read straight from their blocks are what SQL finds there', async () => {
	const engine = await openEngine(join(folder, 'pack'));
	const plain = (value) => (value instanceof Uint8Array ? Buffer.from(value).toString('hex') || null : (value ?? null));
	for (const [from, tables, columns] of [
		['lem', 'lem', ['word', 'phonemic', 'native', 'gloss', 'notes', 'locs', 'lang_rid', 'origin_rid', 'counts', 'flags', 'tags', 'refs', 'children']],
		['heads', 'heads JOIN heads_more USING (rid)', ['word', 'gloss', 'lang_rid', 'flags', 'tags', 'children', 'phonemic', 'notes']]
	]) {
		const rows = new Map((await engine.query(`SELECT * FROM ${tables}`)).map((row) => [row.rid, row]));
		const last = Math.max(...rows.keys());
		for (const step of [1, 7, 501]) {
			// among them numbers that no row has
			const rids = Array.from({ length: Math.ceil((last + 600) / step) }, (_, i) => (i + 1) * step);
			const read = await engine.cells(from, rids, columns);
			for (const name of columns) {
				const column = read[name];
				const at = (i) => (Array.isArray(column) ? column[i] : column.bytes.subarray(column.starts[i], column.starts[i + 1]));
				assert.deepEqual(rids.map((_, i) => plain(at(i))), rids.map((rid) => plain(rows.get(rid)?.[name])), `${from}.${name}`);
			}
		}
	}
	const { pack } = engine;
	for (const name of ['heads', 'heads_more', 'lem_gloss'])
		assert.ok(pack.leafBlocks(pack.treeByName.get(name)).some((b) => !readsByColumn(pack.block(b))), `${name} has a block that only SQLite can read`);
});

test('pages about a word read little of the database', async () => {
	let bytes = 0;
	const { queries, engine } = await openSite(join(folder, 'pack'), { onRead: (_volume, from, to) => void (bytes += to - from) });
	await queries.getLemma('g350');
	assert.ok(bytes > 0);
	const total = engine.pack.sizeOf.reduce((sum, size) => sum + size);
	assert.ok(bytes < total / 2, `${bytes} of ${total} bytes`);
});

test('what was fetched is kept, and a damaged copy is fetched again', async () => {
	const kept = new Map();
	let puts = 0;
	const store = {
		get: async (blocks) => new Map(blocks.filter((b) => kept.has(b)).map((b) => [b, kept.get(b)])),
		put: (blocks) => blocks.forEach(([b, data]) => (puts++, kept.set(b, data)))
	};
	let reads = 0;
	const visit = async () => {
		reads = 0;
		const { queries } = await openSite(join(folder, 'pack'), { store, onRead: () => void reads++ });
		assert.equal((await queries.getLemma('g350')).id, 'g350');
		return reads;
	};
	assert.ok((await visit()) > 0);
	assert.equal(await visit(), 0);
	const [block, data] = [...kept][0];
	kept.set(block, data.subarray(1));
	assert.equal(await visit(), 1);
	assert.equal(kept.get(block).length, data.length);
	// storage that fails altogether only means that everything is fetched
	store.get = async () => {
		throw new Error('storage is gone');
	};
	assert.ok((await visit()) > 0);
	assert.ok(puts > 0);
});

test('a question that failed for lack of a connection can be asked again', async () => {
	let offline = true;
	const { queries } = await openSite(join(folder, 'pack'), {
		onRead: () => {
			if (offline) throw new Error('no connection');
		}
	});
	await assert.rejects(queries.getLemma('h_house'), /no connection/);
	await assert.rejects(list.call(null, 'reflexes', {}).then(() => queries.fetchLemmaList({ mode: 'reflexes', params: { gloss: 'fire' } })), /no connection/);
	offline = false;
	assert.equal((await queries.getLemma('h_house')).word, 'ghar');
	assert.equal(
		(await queries.fetchLemmaList({ mode: 'reflexes', params: { gloss: 'fire' } })).count,
		idsWhere((f) => f.Gloss.includes('fire')).length
	);
});

test('any table survives packing: numbers of all sizes, text, bytes, NULL and long values', async () => {
	const file = join(folder, 'odd.db');
	const db = new Database(file);
	db.pragma('page_size = 16384');
	db.exec(`CREATE TABLE ids (chunk INTEGER PRIMARY KEY, data BLOB NOT NULL);
		CREATE TABLE odd (id INTEGER PRIMARY KEY, a, b, c, d, e);
		CREATE TABLE named (name TEXT PRIMARY KEY, n INTEGER) WITHOUT ROWID;`);
	db.prepare('INSERT INTO ids VALUES (1, ?)').run(Buffer.from([1, 2, 3]));
	const values = [
		null, 0, 1, -1, 127, 128, -128, -129, 32768, 8388608, -8388609, 2 ** 31, 2 ** 40, -(2 ** 47), 2 ** 52, 0.5, -1e300,
		'', 'a', 'ā́', 'nul\0inside', '𑀓', 'x'.repeat(5000), 'y'.repeat(40000), Buffer.alloc(0), Buffer.from([0]), Buffer.alloc(3000, 7)
	];
	const insert = db.prepare('INSERT INTO odd VALUES (?, ?, ?, ?, ?, ?)');
	db.transaction(() => {
		for (let i = 0; i < 3000; i++)
			// columns of one kind, of any kind, and close to each other or to the row number
			insert.run(i * 3 + 1, i * 3 + random(50), i % 7 ? spell(3) : null, i < 1000 ? pick(values) : i, pick(values.slice(0, 14)), Buffer.from([i % 256, 1]));
		for (let i = 0; i < 2000; i++) db.prepare('INSERT INTO named VALUES (?, ?)').run(`${spell(3)}-${i}`, i);
	})();
	run('node', script('pack_site_db.mjs'), file, join(folder, 'odd'));
	const engine = await openEngine(join(folder, 'odd'));
	const plain = (rows) => rows.map((row) => Object.values(row).map((v) => (v instanceof Uint8Array ? `bytes ${Buffer.from(v).toString('hex')}` : v)));
	for (const sql of ['SELECT * FROM odd ORDER BY id', 'SELECT * FROM named ORDER BY name'])
		assert.deepEqual(plain(await engine.query(sql)), plain(db.prepare(sql).all()));
	for (const id of [1, 2, 4501, 8998, 9000, 10 ** 6])
		assert.deepEqual(plain(await engine.query('SELECT * FROM odd WHERE id = ?', [id])), plain(db.prepare('SELECT * FROM odd WHERE id = ?').all(id)));
	db.close();
});
