/** How meanings change: what scripts/meaning_changes.py finds in a small made-up dictionary, how an
 *  address names a change, and the bands of the figure. And since when the words for a meaning are
 *  written down, which scripts/meaning_times.py finds in the same dictionary. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { changeKey, changeOf, meaningName } from '../src/lib/meaning.ts';
import { bandsAcross, bandsDown, bandsTotal, bandWidths } from '../src/lib/stream.ts';

// ── the finder ──────────────────────────────────────────────────────────────

const folder = mkdtempSync(join(tmpdir(), 'jambu-changes-'));
after(() => rmSync(folder, { recursive: true }));

const LANGUAGES = Array.from('ABCDEFGHIJ');
const FLY = 'FLY (MOVE THROUGH AIR)';
const CONCEPTS = ['BOY', 'GIRL', 'CHILD', 'HOLD', 'KEEP', 'GO', 'WALK', 'ROOF', 'CLOTH', 'CLOTHES', 'BANK', 'BUTTOCKS', 'DONKEY', FLY];
const VERBS = ['HOLD', 'KEEP', 'GO', 'WALK', FLY];
const number = (name) => 100 + CONCEPTS.indexOf(name);

const forms = [];
const edges = [];
const meant = [];
const word = (ID, Language_ID, Gloss, names, from, Status = from ? '' : 'entry') => {
	forms.push({ ID, Language_ID, Form: ID, Gloss, Status, Source: 'x' });
	if (from) edges.push({ Child_ID: ID, Parent_ID: from, Kind: 'reflex', Rank: 1 });
	meant.push(...names.map((name) => ({ Form_ID: ID, Concept_ID: number(name) })));
};
/** An old word, and what it means in some languages: ['ABC', 'girl', 'GIRL'] for the first three. */
const family = (id, gloss, names, ...now) => {
	word(id, 'Indo-Aryan', gloss, names);
	for (const [languages, gloss, ...names] of now) for (const k of languages) word(`${id}_${k}${names[0] ?? ''}`, k, gloss, names, id);
};
// all languages have a word for every meaning
for (const name of CONCEPTS) for (const k of LANGUAGES) word(`${name} in ${k}`, k, (VERBS.includes(name) ? 'to ' : '') + name.toLowerCase(), [name], '', 'unlinked');
family('cʰōkara', 'boy', ['BOY'], ['ABCD', 'girl', 'GIRL'], ['EFG', 'boy', 'BOY'], ['AB', 'child', 'CHILD']); // 'child' in two languages alone
family('kuḍa', 'boy, son', ['BOY'], ['DE', 'girl', 'GIRL']); // says the same as the word above
family('bāla', 'boy or girl', ['BOY'], ['FGH', 'girl', 'GIRL']); // names the new meaning already
family('dʰar', 'holds, keeps', ['HOLD', 'KEEP'], ['ABC', 'to walk', 'WALK']); // two old meanings
family('cal', 'goes', [], ['ABC', 'to go', 'GO'], ['DEF', 'to walk', 'WALK']); // a verb as Turner gives it
family('cʰadi', '*covering; a screen', [], ['ABC', 'roof', 'ROOF']); // a meaning that is not in the list
family('paṭa', 'cloth', ['CLOTH'], ['ABC', 'clothes', 'CLOTHES']); // nearly the same
family('ta', 'this thing', [], ['ABC', 'roof', 'ROOF']); // a word of grammar
family('graha', 'bridle; thong; rein; boy', ['BOY'], ['ABC', 'clothes', 'CLOTHES']); // 'boy' comes late in the gloss
family('taṭa', 'slope, shore', [], ['ABC', 'bank', 'BANK']); // the second word of the gloss is nearly the same
// the data goes by the spelling of a gloss, and some English words have two meanings
family('maśaka', 'mosquito', [], ['ABC', 'fly', FLY]);
family('ḍī', 'jumps', [], ['ABC', 'to fly', FLY]);
family('bʰāraka', 'bearer', [], ['ABC', 'ass', 'BUTTOCKS']);
// a set that is headed by a word of today, because no old form is known: nobody knows its old meaning either
family('gadhā', 'boy', ['BOY'], ['ABC', 'donkey', 'DONKEY']);
forms.find(({ ID }) => ID === 'gadhā').Tags = 'not-reconstructed';
// for the texts: a second word for 'boy' in E, and one in F that only mentions him
word('cʰōkaraka', 'E', 'boy', ['BOY'], 'cʰōkara');
word('cʰōkaratva', 'F', 'way of a boy', ['BOY'], 'cʰōkara');
word('cʰōkra', 'Sk', 'boy', ['BOY'], 'cʰōkara');

const TEXTS = { hymn: ['', ''], epic: [-300, 300], law: [-200, 200], poem: [1500, 1500], songs: [1000, 1600] };
/** the texts of a word, the earliest first */
const CITED = {
	cʰōkara: ['epic'], // the other Sanskrit word is from a text that was surely written before this one
	cʰōkra: ['law', 'epic'],
	cʰōkara_EBOY: ['songs'], // can be older than 1500, but is not surely
	cʰōkaraka: ['poem', 'songs'],
	cʰōkara_FBOY: ['hymn'], // nobody knows when that was
	cʰōkaratva: ['epic'],
	cʰōkara_GBOY: ['songs'],
	cʰōkara_AGIRL: ['poem'],
	kuḍa: ['songs', 'hymn'],
	'BOY in A': ['epic'] // no word of another language is related to it
};

const table = (name, columns, rows) => {
	const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
	const lines = [columns, ...rows.map((row) => columns.map((column) => row[column]))];
	writeFileSync(join(folder, 'cldf', `${name}.csv`), lines.map((line) => line.map(quote).join(',')).join('\n') + '\n');
};
mkdirSync(join(folder, 'cldf'));
table('forms', ['ID', 'Language_ID', 'Form', 'Gloss', 'Native', 'Phonemic', 'Original', 'Cognateset', 'Description', 'Tags', 'Source', 'Etymology', 'Redirect', 'Status'], forms);
table('edges', ['Child_ID', 'Parent_ID', 'Kind', 'Rank', 'Pos', 'Source', 'Note'], edges);
table('entry-texts', ['Form_ID', 'Position', 'Kind', 'Format', 'Content', 'Source'], []);
table('languages', ['ID', 'Name', 'Glottocode', 'Latitude', 'Longitude', 'Clade', 'Location', 'Quality'], [
	{ ID: 'Indo-Aryan', Name: 'Indo-Aryan', Latitude: 34, Longitude: 72, Clade: 'OIA' },
	{ ID: 'Sk', Name: 'Sanskrit', Latitude: 34, Longitude: 72, Clade: 'OIA' },
	...LANGUAGES.map((ID, i) => ({ ID, Name: `Language ${ID}`, Latitude: 20 + i, Longitude: 77, Clade: 'W. Hindi' }))
]);
table('dialects', ['ID', 'Tag', 'Language_ID', 'Source_Language_ID', 'Name', 'Glottocode', 'Latitude', 'Longitude', 'Clade', 'Location', 'Quality'], []);
table('tags', ['Tag', 'Name', 'Category', 'Note'], []);
table('references', ['ID', 'Short', 'Source', 'Progress', 'Provenance', 'Editor', 'OCR', 'Etymology_Provenance'], [{ ID: 'x', Short: 'X', Source: 'X' }]);
table('form-id-aliases', ['Legacy_ID', 'Form_ID'], [{ Legacy_ID: 'old', Form_ID: 'kuḍa' }]);
table('comparisons', ['ID', 'Entry_ID', 'Compared_Entry_ID', 'Relation', 'Direction', 'Confidence', 'Source', 'Evidence'], []);
table('concepts', ['ID', 'Name', 'Category'], CONCEPTS.map((Name) => ({ ID: number(Name), Name, Category: VERBS.includes(Name) ? 'verb' : 'noun' })));
table('form_concepts', ['Form_ID', 'Concept_ID'], meant);
table('alignments', ['Form_ID', 'Origin_ID', 'Pos', 'Etymon_Idx', 'Etymon_Seg', 'Reflex_Seg', 'Change', 'Prev_Seg', 'Next_Seg'], []);
table('texts', ['ID', 'Title', 'Author', 'Language_ID', 'Kind', 'From', 'To', 'Circa', 'Date_Source', 'Note', 'Tags', 'Words'], Object.entries(TEXTS).map(([ID, [From, To]]) => ({ ID, Title: `The ${ID}`, Language_ID: 'Indo-Aryan', Kind: 'text', From, To })));
table('attestations', ['Form_ID', 'From', 'To', 'Earliest_Text_ID', 'Text_IDs'], Object.entries(CITED).map(([Form_ID, texts]) => {
	const [From, To] = TEXTS[texts[0]];
	return { Form_ID, From, To, Earliest_Text_ID: texts[0], Text_IDs: texts.join(' ') };
}));

const run = (script, ...args) => execFileSync('python3', [fileURLToPath(new URL(`../scripts/${script}`, import.meta.url)), ...args], { stdio: 'pipe' });
const [compact, meanings] = ['compact.db', 'meanings.db'].map((name) => join(folder, name));
run('build_static_db.py', compact, '--cldf', join(folder, 'cldf'));
for (const script of ['meaning_words.py', 'meaning_changes.py', 'meaning_times.py']) run(script, compact, meanings);
const db = new Database(meanings, { readonly: true });
const [found, dated] = ['changes', 'times'].map((name) => new Map(db.prepare(`SELECT id, data FROM ${name}`).all().map(({ id, data }) => [id, JSON.parse(data)])));
db.close();
const changes = (name, side) => (found.get(number(name))?.[side] ?? []).map(([id, name, languages, words]) => [CONCEPTS[id - 100] ?? id, name, languages, words.map(([id]) => id)]);

test('a meaning on which languages agree and that the old word did not have is a change', () => {
	assert.deepEqual(changes('GIRL', 'before'), [['BOY', '', 5, ['cʰōkara', 'kuḍa']]]);
	assert.deepEqual(changes('BOY', 'after'), [['GIRL', '', 5, ['cʰōkara', 'kuḍa']]]);
	const [[, , , [[id, form, gloss, now]]]] = found.get(number('GIRL')).before;
	assert.deepEqual([id, form, gloss, now], ['cʰōkara', 'cʰōkara', 'boy', Array.from('ABCD', (k) => [k, `cʰōkara_${k}GIRL`])]);
	assert.deepEqual(changes('CHILD', 'before'), [], 'two languages are too few for one old word');
});

test('verbs, several old meanings, and old meanings that are not in the list', () => {
	assert.deepEqual(changes('WALK', 'before'), [['GO', '', 3, ['cal']], ['HOLD', 'hold, keep', 3, ['dʰar']]]);
	assert.deepEqual(changes('GO', 'before'), [], '‘goes’ is GO');
	assert.deepEqual(changes('ROOF', 'before'), [[0, 'covering', 3, ['cʰadi']]]);
	assert.deepEqual(changes('CLOTHES', 'before'), [[0, 'bridle', 3, ['graha']]]);
	assert.deepEqual(changes('BANK', 'before'), []);
});

test('an English word with two meanings makes no change', () => {
	assert.deepEqual(changes(FLY, 'before'), [[0, 'jumps', 3, ['ḍī']]], 'a mosquito is a fly, but does not become flying');
	assert.deepEqual(changes('BUTTOCKS', 'before'), []);
	assert.deepEqual(changes('DONKEY', 'before'), [[0, 'bearer', 3, ['bʰāraka']]]);
});

// ── since when they are written down ─────────────────────────────────────────

test('of each old word, every language has the one that was surely written first', () => {
	assert.deepEqual(dated.get(number('BOY')), [
		[0, 'cʰōkara', 'cʰōkara', 'boy', [
			['Sk', 'cʰōkra', 'cʰōkra', 'The law', -200, 200],
			['E', 'cʰōkaraka', 'cʰōkaraka', 'The poem', 1500, 1500],
			['G', 'cʰōkara_GBOY', 'cʰōkara_GBOY', 'The songs', 1000, 1600]
		]],
		[-1, 'kuḍa', 'kuḍa', 'boy, son', [['Indo-Aryan', 'kuḍa', 'kuḍa', 'The songs', 1000, 1600]]]
	]);
});

test('a single dated word makes no timeline', () => {
	assert.deepEqual([...dated.keys()], [number('BOY')], 'GIRL has one');
});

// ── names ───────────────────────────────────────────────────────────────────

test('an old word leads to its change', () => {
	const change = (...ids) => ({ words: ids.map((id) => ({ id })) });
	const list = [change('1', '2'), change('1', '3'), change('4', '2')];
	assert.deepEqual(list.map((c) => changeKey(list, c)), ['1', '3', '4']);
	for (const c of list) assert.equal(changeOf(list, changeKey(list, c)), c);
	assert.equal(changeOf(list, '2'), list[0]);
	assert.equal(changeOf(list, '9'), undefined);
});

test('meanings are written small, but not names', () => {
	assert.equal(meaningName('RAIN (PRECIPITATION)'), 'rain (precipitation)');
	assert.equal(meaningName('MONDAY'), 'Monday');
});

// ── the figure ──────────────────────────────────────────────────────────────

test('bands are as wide as their numbers, and all of them find room', () => {
	const [[a, b]] = bandWidths([[20, 10], [5]], 20, 100);
	assert.equal(a, 20);
	assert.equal(b, 10);
	const many = bandWidths([Array(30).fill(60), []], 22, 100);
	assert.ok(bandsTotal(many[0]) <= 100);
	assert.deepEqual(many[1], []);
});

test('bands meet side by side at the meaning', () => {
	const ends = (bands) => bands.map(({ path, width }) => [Number(path.split(' ').at(-1)), width]);
	const widths = [20, 10, 4];
	for (const away of [false, true]) {
		const meet = ends(bandsAcross(widths, [10, 40, 70], 40, 100, away));
		for (let i = 1; i < meet.length; i++) {
			const [[y, w], [next, wide]] = [meet[i - 1], meet[i]];
			assert.ok(Math.abs(next - wide / 2 - (y + w / 2) - 1.2) < 0.11, 'a small gap, and no overlap');
		}
		assert.match(bandsAcross(widths, [10, 40, 70], 40, 100, away)[0].path, away ? /^M100 10C/ : /^M0 10C/);
	}
	// beside the rows of a phone, a band further away from the meaning runs outside of the nearer ones
	const across = (away, rows) => bandsDown(widths, rows, 100, 46, away).map(({ path }) => Number(path.match(/Q([\d.]+) /)[1]));
	const [above, below] = [across(false, [10, 40, 70]), across(true, [130, 160, 190])];
	assert.deepEqual(above, [...above].sort((a, b) => a - b));
	assert.deepEqual(below, [...below].sort((a, b) => b - a));
});
