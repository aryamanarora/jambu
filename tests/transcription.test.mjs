import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
	ambiguous,
	CONSONANT_COLUMNS,
	CONSONANT_GROUPS,
	CONSONANTS,
	lettersIn,
	MARKS,
	meantBy,
	soundName,
	spellingsOf,
	VOWEL_COLUMNS,
	VOWELS
} from '../src/lib/transcription.ts';

const chart = JSON.parse(readFileSync(new URL('../src/lib/transcriptionChart.json', import.meta.url), 'utf8'));
const letters = [...CONSONANTS, ...VOWELS].flatMap(({ cells }) => cells.flat().map(({ letter }) => letter));
const inWord = (word) => [...lettersIn(word)].sort().join(' ');

test('every row of the letters has a cell for each column, and every letter stands there once', () => {
	for (const { name, cells } of CONSONANTS) assert.equal(cells.length, CONSONANT_COLUMNS.length, name);
	for (const { name, cells } of VOWELS) assert.equal(cells.length, VOWEL_COLUMNS.length, name);
	assert.equal(
		CONSONANT_GROUPS.reduce((sum, [, columns]) => sum + columns, 0),
		CONSONANT_COLUMNS.length
	);
	assert.equal(new Set(letters).size, letters.length);
	assert.ok(letters.every((letter) => soundName(letter)));
	assert.ok(letters.every((letter) => [...lettersIn(letter)].includes(letter.normalize('NFC'))));
});

test('a letter is counted with its marks and its aspiration', () => {
	assert.equal(inWord('ṭʰaṇḍā'), 'a ā ḍ ṇ ṭʰ');
	assert.equal(inWord('ʦ̣ʰūri'), ['i', 'r', 'ū', 'ʦ̣ʰ'].sort().join(' '));
	assert.equal(inWord('ēṛ̆u'), ['u', 'ē', 'ṛ̆'.normalize('NFC')].sort().join(' '));
	assert.equal(inWord('kāma'), inWord('kāma'.normalize('NFD')));
	assert.equal(inWord('ইসির'), '', 'another script');
});

test('signs at a letter are found, and do not make it another vowel', () => {
	assert.equal(inWord('ā̃kʰ'), 'kʰ nasal ā');
	assert.equal(inWord('áǎĕ'), 'a accent e short');
	assert.equal(inWord('ak°tᵘ'), 'a k small t');
	assert.equal(inWord('kr̩ta'), 'a k syllabic t');
	assert.equal(inWord('saṁ duḣkʰa'), 'a anusvara d kʰ s u visarga');
	assert.equal(inWord('kʷadʸa'), 'a d k palatalised rounded');
	assert.equal(inWord('aᵑga'), 'a g prenasal');
});

test('a long consonant is one letter written twice', () => {
	assert.ok(lettersIn('pakkā').has('long'));
	assert.ok(lettersIn('accʰā').has('long'));
	assert.ok(lettersIn('kaṇṇa').has('long'));
	assert.ok(!lettersIn('patṭā').has('long'), 'two different letters');
	assert.ok(!lettersIn('kaalu').has('long'), 'a vowel');
});

test('sounds have names', () => {
	assert.equal(soundName('ṇ'), 'retroflex nasal');
	assert.equal(soundName('cʰ'), 'palatal aspirated affricate');
	assert.equal(soundName('ʦ̣'), 'retroflex voiceless affricate');
	assert.equal(soundName('ā'), 'long low central vowel');
	assert.equal(soundName('nasal'), 'nasal vowels');
});

test('a spelling is looked up in the tables of the sources', () => {
	const spellings = { ṭʰ: { ṭh: 4, Th: 2 }, c: { ch: 2, c: 9 }, cʰ: { ch: 3 }, ã: { ã: 5 }, N: { N: 7 } };
	assert.deepEqual(meantBy(' ch ', spellings), [
		{ letter: 'cʰ', key: 'cʰ', tables: 3 },
		{ letter: 'c', key: 'c', tables: 2 }
	]);
	assert.deepEqual(meantBy('ã', spellings), [{ letter: 'ã', key: 'nasal', tables: 5 }]);
	assert.deepEqual(meantBy('Ch', spellings), meantBy('ch', spellings), 'a capital at the start');
	assert.deepEqual(meantBy('N', spellings), [], 'not a letter of Jambu');
	assert.deepEqual(meantBy('', spellings), []);
	assert.deepEqual(
		spellingsOf(spellings).map(({ letter }) => letter),
		['ṭʰ', 'cʰ']
	);
	assert.deepEqual(ambiguous({ ...spellings, c: { ch: 3 } }), [{ spelling: 'ch', meant: [{ letter: 'c', key: 'c', tables: 3 }, { letter: 'cʰ', key: 'cʰ', tables: 3 }] }]); // prettier-ignore
});

test('the chart has the spellings of the common letters', () => {
	assert.ok(chart.profiles > 200);
	for (const [letter, ipa] of [['ṇ', 'ɳ'], ['ś', 'ʃ'], ['y', 'j'], ['v', 'w'], ['ā', 'aː']]) assert.ok(chart.letters[letter][ipa] > 50, letter); // prettier-ignore
	const keys = new Set([...letters.map((letter) => letter.normalize('NFC')), ...MARKS.map(({ key }) => key)]);
	assert.ok(ambiguous(chart.letters).every(({ meant }) => meant.every(({ key }) => !key || keys.has(key))));
});
