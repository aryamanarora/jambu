/** What the page of a language makes of its words: the sounds, the order and the search. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { arrange, inGroups, mainOutcomes, outcomesOf, placeOf, roundSteps, rowsOf, shadesOf, sorted, soundsOf, stepNames } from '../src/lib/language.ts';
import { glossedLike } from '../src/lib/match.ts';

/** ‘k:k a: ·:ā’ is a k that stayed, an a that was lost and a new ā. */
const pairs = (text) => text.split(' ').map((pair) => pair.split(':').map((sound) => (sound === '·' ? '' : sound).normalize('NFC')));
const became = (text) => outcomesOf(pairs(text)).map(({ name, to }) => `${name}>${to || '∅'}`).join(' ');

test('consonants that stand side by side count as one sound', () => {
	assert.equal(became('p:p r: á:a s:· t:tʰ a:'), 'pr>p a>a st>tʰ a>∅');
	assert.equal(became('ā:a ṇ:· ·:ṇ ḍ:ḍ a:ā'), 'ā>a ṇḍ>ṇḍ a>ā');
	assert.equal(became('k:k A:a t:t'), 'k>k t>t', 'a capital stands for a sound that nobody knows');
});

test('a lost sound and a new one beside it belong together where one can come from the other', () => {
	assert.equal(became('c:c i:ī k: k:k ·:a ·:ṛ a: ḍ:'), 'c>c i>ī kk>k a>a ḍ>ṛ', '*cikkaḍ- and cīkaṛ');
	assert.equal(became('k:k a:ā̃ r: d:d ·:a ·:v á: m: a:'), 'k>k a>ā̃ rd>d a>a m>v a>∅', 'kardáma and kā̃dav');
	assert.equal(became('d:d ā:ā k: ·:n a:'), 'd>d ā>ā k>∅ a>∅', 'an n comes from no k');
	assert.equal(became('t:t i: ·:u'), 't>t i>∅', 'a u is no i');
});

test('a new ending says nothing about the old sounds', () => {
	assert.equal(became('u:u b:b b: a:a l:l ·:n ·:ā'), 'u>u bb>b a>a l>l', '*ubbal and ubalnā');
	assert.equal(became('a:ā p: p:p a: ·:ā'), 'a>ā pp>p a>∅', '*appa and āpā');
	assert.equal(became('b:b ā:ā s: ·:n ·:ā'), 'b>b ā>ā s>∅');
});

const older = (word, heirs = 1) => ({ id: word, word, language: 'Sanskrit', heirs });
let rid = 0;
const word = (from, spelling, gloss, sounds = '', more = {}) => ({
	rid: ++rid, word: spelling, gloss, native: '', kind: from ? 0 : 1, older: from, heirs: 0, sources: [0], dialects: [],
	sounds: sounds ? { from, pairs: pairs(sounds) } : null, ...more
}); // prettier-ignore
const table = (words, living = true) =>
	Object.fromEntries(
		soundsOf(words, living).map(({ name, places }) => [
			name,
			places.map((place) => (place ? place.outcomes.map(({ to, count }) => `${to || '∅'}${count}`).join(' ') : ''))
		])
	);

test('sounds are counted by old words, at the start, in the middle and at the end', () => {
	const [ear, work, hand] = [older('karṇa'), older('karman'), older('kara')];
	const words = [
		word(ear, 'kān', 'ear', 'k:k a:ā r: ṇ:n a:'),
		word(ear, 'kanna', 'ear', 'k:k a:a r: ṇ:nn a:a'),
		word(ear, 'kāna', 'one-eyed', 'k:k a:ā r: ṇ:n a:a'), // the same old word with the same outcome
		word(work, 'kām', 'work', 'k:k a:ā r: m:m a: n:'),
		word(hand, 'kar', 'hand', 'k:k a:a r:r a:'),
		word(null, 'kitāb', 'book')
	];
	assert.deepEqual(table(words), { k: ['k3', '', ''], a: ['', 'ā2 a2 ∅1', '∅2 a1'], 'rṇ': ['', 'n1 nn1', ''] });
	const k = soundsOf(words, true).find(({ name }) => name === 'k');
	assert.deepEqual(k.places[0].outcomes[0].words.map(({ word }) => word), ['kān', 'kanna', 'kāna', 'kām', 'kar']);
});

test('the endings of verbs do not count, since dictionaries name verbs by different forms', () => {
	const verb = (stem, gloss) => word(older(`${stem}ati`), `${stem}nā`, gloss, `${[...stem].map((sound) => `${sound}:${sound}`).join(' ')} a:n t: i:ā`);
	const words = [verb('kar', 'to do'), verb('mar', 'to die'), verb('car', '(of cattle) to graze'), verb('gir', 'falls')];
	assert.deepEqual(table(words).r, ['', 'r4', '']);
	assert.equal(table(words).t, undefined, 'nor does that of a verb whose gloss is copied from the old word');
	assert.deepEqual(table(words, false).t, ['', '∅4', ''], 'old languages name verbs as Sanskrit does');
});

test('the table leaves out what rests on few words, but no cluster', () => {
	const sound = (name, ...places) => ({
		name,
		places: places.map((counts) => (counts ? { total: counts.reduce((sum, n) => sum + n, 0), outcomes: counts.map((count, i) => ({ to: `x${i}`, count, words: [] })) } : null))
	});
	const { rows, others } = arrange([sound('a', null, [2000], [3]), sound('k', [900], [4, 3], null), sound('ñ', null, [2], null), sound('kṣ', [60], [4], null), sound('ṣṇ', null, [3], null)]);
	assert.deepEqual(rows.map((row) => row.map((cell) => cell && `${cell.name} ${cell.places.map((place) => place?.total ?? '-')}`)), [
		['k 900,-,-', null, null, null, null],
		['a -,2000,-', null, null, null, null]
	]);
	assert.deepEqual(others.map(({ name, places }) => [name, ...places.map((place) => place?.total ?? 0)]), [['kṣ', 60, 0, 0], ['ṣṇ', 0, 3, 0]]);
	const main = (...counts) => mainOutcomes({ total: counts.reduce((sum, n) => sum + n, 0), outcomes: counts.map((count) => ({ count })) }).length;
	assert.equal(main(50, 30, 10, 7, 3), 4);
	assert.equal(main(90, 5, 5), 1);
	assert.equal(main(...Array(40).fill(1)), 0, 'where every word is different there is nothing to say');
});

test('the sounds to choose from stand as in a grammar, and those it has no place for at the end', () => {
	const sounds = ['a', 't', 'ʣ', 'k', 'ʦ', 'kʰ', 'ī', 'n'];
	assert.deepEqual(inGroups(sounds), [['k', 'kʰ'], ['t', 'n'], ['a'], ['ī'], ['ʣ', 'ʦ']]);
	assert.deepEqual(inGroups([]), []);
});

test('words stand as in a dictionary', () => {
	const kinds = ['Sanskrit, undated', 'Not linked yet', 'Built from other words'].map((name) => ({ name, loan: false, words: 0 }));
	const words = ['ṭāl', 'kʰel', 'kal', '*kāl', 'tal', 'kāl', 'ə̃gur', 'āl', 'al', ''].map((spelling) => word(null, spelling, spelling));
	assert.deepEqual(sorted(rowsOf(words, kinds), 'word').map(({ row }) => row.word), ['al', 'āl', 'ə̃gur', 'kal', '*kāl', 'kāl', 'kʰel', 'tal', 'ṭāl', '']);

	const [ear, water] = [older('kárṇa', 9), older('udaká', 5)];
	const list = [
		word(null, 'pānī', 'water'),
		word(water, 'pānī', 'water'), // from another source, which knows its origin
		word(ear, 'kān', 'the ear'),
		word(null, 'dauṛnā', 'to run'),
		word(water, 'pānī', 'brightness')
	];
	const rows = rowsOf(list, kinds);
	assert.deepEqual(rows.map(({ word, words }) => [word, words.length]), [['pānī', 2], ['kān', 1], ['dauṛnā', 1], ['pānī', 1]]);
	assert.equal(rows[0].words[0].older, water, 'the one with an origin speaks for both');
	const homes = [word(null, 'ghar-bār', 'home'), word(null, 'ghar-bār', 'home', '', { kind: 2 })];
	assert.equal(rowsOf(homes, kinds)[0].words[0], homes[1], 'or else the one that is linked to its parts');
	assert.deepEqual(sorted(rows, 'meaning').map(({ row }) => row.gloss), ['brightness', 'the ear', 'to run', 'water']);
	const byOlder = sorted(rows, 'older');
	assert.deepEqual(byOlder.map(({ row, letter }) => [row.word, letter]), [['kān', 'k'], ['pānī', 'u'], ['pānī', 'u'], ['dauṛnā', '…']]);
});

test('a search for a meaning finds the words that say just that first', () => {
	const water = glossedLike('water');
	assert.deepEqual(
		['water', 'Water.', 'to water', 'the water (of a well)', 'liquid, water', 'waterfall', 'cold water', 'underwater', 'fire'].map(water),
		[3, 3, 3, 3, 2, 1, 1, 0, 0]
	);
	assert.deepEqual(['to run', 'run', 'runs, flees'].map(glossedLike('to run')), [3, 0, 0]);
});

test('a dialect says where it is spoken as far as its name does not', () => {
	const at = (name, location) => placeOf({ name, location });
	assert.equal(at('Bagri', 'Hanumangarh, Rajasthan; Lexibank coordinates'), 'Hanumangarh, Rajasthan');
	assert.equal(at('Rajkot', 'Rajkot, Gujarat'), 'Gujarat');
	assert.equal(at('Rajkot', 'Rajkot survey site'), '');
	assert.equal(at('Kachi', 'LSI v1.0 coordinate'), '', 'a remark is no place');
	assert.equal(at('Kachi', 'Sibi (Pakistan)'), 'Sibi');
});

test('the map has round steps between its lowest and its highest value', () => {
	assert.deepEqual(shadesOf([...Array(40).keys()].map((n) => 2 * n)), [20, 40, 60]);
	assert.deepEqual(shadesOf([8000, 4000, 300, 20]), [2000, 4000, 6000]);
	assert.deepEqual(shadesOf([5]), []);
});

test('one language with very many words does not make all others look the same', () => {
	assert.deepEqual(roundSteps([...Array(40).keys()].map((n) => Math.round(1.25 ** n)).concat([20000, 70000, 131936])), [100, 1000, 5000]);
	assert.deepEqual(roundSteps([1, 1, 1, 2, 1, 3, 1, 1]), [2], 'no shade for a step that all of them reach');
	assert.deepEqual(roundSteps([2, 117480]), [100000]);
	assert.deepEqual(roundSteps([5]), []);
	assert.deepEqual(roundSteps([]), []);
	assert.deepEqual(stepNames([500, 2000]), ['under 500', '500–1,999', '2,000 and more']);
	assert.deepEqual(stepNames([2, 3], '%'), ['1%', '2%', '3% and more']);
	assert.deepEqual(stepNames([]), []);
});
