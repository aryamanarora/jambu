/** What the page of a language makes of its words: their order, the search, the places of its dialects and the shades of its map. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { placeOf, roundSteps, rowsOf, shadesOf, sorted, stepNames } from '../src/lib/language.ts';
import { glossedLike } from '../src/lib/match.ts';

const older = (word, heirs = 1) => ({ id: word, word, language: 'Sanskrit', heirs });
let rid = 0;
const word = (from, spelling, gloss, more = {}) => ({
	rid: ++rid, word: spelling, gloss, native: '', kind: from ? 0 : 1, older: from, heirs: 0, sources: [0], dialects: [], ...more
}); // prettier-ignore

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
	const homes = [word(null, 'ghar-bār', 'home'), word(null, 'ghar-bār', 'home', { kind: 2 })];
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
