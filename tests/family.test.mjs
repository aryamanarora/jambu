/** What the page of a word says about the words that come from it. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { devanagari } from '../src/lib/devanagari.ts';
import { around, bestFirst, cutWord, familyFrom, liveliest, outcome, sensesOf, variantsOf } from '../src/lib/family.ts';
import { spelledLike } from '../src/lib/match.ts';
import { dated } from '../src/lib/periods.ts';
import { asInTamil, closelySpelled, looseSpelling, typedSpellings } from '../src/lib/spelling.ts';

const EAT = { id: 1, name: 'EAT' };
const BITE = { id: 2, name: 'BITE' };
let count = 0;
/** A word, as the page gets it: its sounds are pairs of the old one and the new one. */
const reflex = (language, word, gloss, { concepts = [], sounds = [], sources = ['x'], ...lemma } = {}) => ({
	lemma: {
		id: `f${++count}`, word, gloss, relation: 'reflex', tags: '', references: sources.map((id) => ({ id })),
		language_id: language, language: { id: language, name: language, map_marker: /^Old/.test(language) ? '<polygon/>' : '<circle/>' }, ...lemma
	},
	derivation: null,
	concepts,
	segs: sounds.map(([etymonSeg, reflexSeg], pos) => ({ pos, etymonIdx: pos, etymonSeg, reflexSeg, change: etymonSeg === reflexSeg ? 'kept' : '' }))
}); // prettier-ignore
const family = (gloss, reflexes, sounds = '') =>
	familyFrom(gloss, { etymon: [...sounds].map((seg, idx) => ({ idx, seg })), reflexes, derivatives: [] });

test('a gloss is taken apart into its meanings', () => {
	assert.deepEqual(sensesOf('1. hand; 2) the arm (upper)'), ['hand', 'arm']);
	assert.deepEqual(sensesOf('to eat, to be eaten or bite'), ['eat', 'eaten', 'bite']);
	assert.deepEqual(sensesOf('dog (cf. another word'), ['dog'], 'a bracket that never closes');
	assert.deepEqual(sensesOf('id.'), [], 'the same as the word before is no meaning');
	assert.deepEqual(sensesOf('in Konḍa, etc.'), [], 'nor is a remark');
	assert.deepEqual(sensesOf('pl. of gannā'), []);
});

test('glosses that say the same count as one meaning, under the name that they use most', () => {
	const { words, oldSense } = family('eats', [
		reflex('Hindi', 'kʰānā', 'to eat', { concepts: [EAT] }),
		reflex('Marathi', 'kʰāṇẽ', 'eats', { concepts: [EAT] }),
		reflex('Sindhi', 'kʰāiṇu', 'he ate', { concepts: [EAT] }),
		reflex('Nepali', 'kʰānu', 'to bite, to eat', { concepts: [EAT, BITE] }),
		reflex('Odia', 'kʰāibā', 'to bite', { concepts: [BITE] }),
		reflex('Shina', 'kʰoĩ', '')
	]);
	assert.deepEqual(words.map(({ sense }) => sense?.name ?? null), ['eat', 'eat', 'eat', 'eat', 'bite', null]);
	assert.equal(oldSense, words[0].sense);
	assert.equal(oldSense.concept, 1);
});

test('the old meaning has a name even if no word is counted under it', () => {
	const { words, oldSense } = family('plough', [
		reflex('Gorum', 'orel', 'a plow'),
		reflex('Sora', 'ɔrlɔ', 'farming, plowing', { concepts: [{ id: 3, name: 'PLOUGH' }, { id: 4, name: 'CULTIVATE' }] })
	]);
	assert.deepEqual([oldSense, words[0].sense.name], [{ name: 'plough', concept: 3 }, 'plow']);
});

test('an inherited word with the old meaning stands for its language', () => {
	const { words, oldSense } = family('village', [
		reflex('Hindi', 'grām', 'village', { relation: 'borrowed' }),
		reflex('Hindi', 'gavaī', 'rustic'),
		reflex('Hindi', 'gāũ', 'village'),
		reflex('Hindi', 'gā̃v', 'village', { sources: ['x', 'y'] })
	]);
	assert.deepEqual(bestFirst(words, oldSense).map(({ word }) => word), ['gā̃v', 'gāũ', 'gavaī', 'grām']);
	assert.deepEqual(words.map(({ kind }) => kind), ['loan', 'inherited', 'inherited', 'inherited']);
});

test('a variant keeps the meaning of its word, and nothing is said about its sounds', () => {
	const { words: [goat] } = family('goat', [reflex('Burushaski', 'ʦʰī̌r', 'goat', { sounds: [['ʦʰ', 'ʦʰ']], variants: [{ id: 'nager', word: 'ʦʰigír', gloss: '' }] })]);
	assert.deepEqual(variantsOf(goat).map(({ word, gloss, sense, segs, lemma }) => [lemma.id, word, gloss, sense, segs]), [['nager', 'ʦʰigír', 'goat', goat.sense, []]]);
	assert.deepEqual(variantsOf({ ...goat, lemma: { ...goat.lemma, variants: undefined } }), []);
});

test('a word is cut into its sounds with the accents that are printed on it', () => {
	assert.deepEqual(cutWord('grā́ma', ['g', 'r', 'ā', 'm', 'a']), ['g', 'r', 'ā́', 'm', 'a']);
	assert.deepEqual(cutWord('kʰā́dati', ['kʰ', 'ā', 'd', 'a', 't', 'i']), ['kʰ', 'ā́', 'd', 'a', 't', 'i']);
	assert.deepEqual(cutWord('aj̈[ga]', ['a', 'j', 'g', 'a']), ['a', 'j̈', '[g', 'a]']);
	assert.equal(cutWord('grāma', ['g', 'r', 'o', 'm', 'a']), null, 'these are not its sounds');
	assert.equal(cutWord('grāma', ['g', 'r', 'ā', 'm']), null, 'one is missing');
});

test('what became of a sound is told, and shown inside the word', () => {
	const sounds = (new_) => [...'gama'].map((old, i) => [old, new_[i]]);
	const { sounds: heads, words } = family('village', [
		reflex('Hindi', 'gāv', 'village', { sounds: sounds(['g', 'ā', 'v', '']) }),
		reflex('Bihari', 'gāu', 'village', { sounds: sounds(['g', 'ā', 'u', '']) }),
		reflex('Awadhi', 'gāv', 'village', { sounds: sounds(['g', 'ā', 'v', '']) }),
		reflex('Bengali', 'gāu', 'village', { sounds: sounds(['g', 'ā', 'u', '']) }),
		reflex('Sindhi', 'gā', 'village')
	], 'gama[');
	assert.deepEqual(heads.map(({ seg }) => seg), [...'gama'], 'a bracket is no sound');
	assert.deepEqual(words.map((word) => outcome(word, 2)), ['v', 'u', 'v', 'u', undefined]);
	assert.equal(outcome(words[0], 3), '');
	assert.deepEqual(around(words[0], 2), ['gā', 'v', '']);
	assert.equal(around(words[0], 3), null, 'nothing is left of it');
	assert.equal(liveliest({ sounds: heads, words }), 2);
}); // prettier-ignore

test('Sanskrit words are spelled in Devanagari', () => {
	const written = { grā́ma: 'ग्राम', hásta: 'हस्त', áśva: 'अश्व', 'r̥ṣi': 'ऋषि', 'vr̥kṣá': 'वृक्ष', dʰūmá: 'धूम', 'aṁśú': 'अंशु', 'vāk-': 'वाक्' };
	for (const [word, letters] of Object.entries(written)) assert.equal(devanagari(word), letters);
	assert.equal(devanagari('ʦovṛang'), null);
});

test('old words have the time of their language or of their first texts', () => {
	assert.deepEqual(dated({ language_id: 'Indo-Aryan', tags: 'masc RV Early-Vedic' }, 'Indo-Aryan'), { name: 'Rigveda', from: -1500, to: -1000 });
	assert.equal(dated({ language_id: 'Pa' }, 'Pali').name, 'Pali');
	assert.equal(dated({ language_id: 'Indo-Aryan', tags: 'masc' }, 'Indo-Aryan'), null, 'no text is named');
	assert.equal(dated({ language_id: 'H' }, 'Hindi'), null);
});

test('ts, dz and zh are found as they are typed and as the letters that Jambu has for them', () => {
	assert.deepEqual(typedSpellings('batsa').start, ['batsa', 'baca']);
	assert.deepEqual(typedSpellings('gaanv').start, ['gav']);
	assert.deepEqual(typedSpellings('?'), { start: [], whole: [] });
	assert.deepEqual(typedSpellings('d3672'), { start: [], whole: [] }, 'the number of an entry is no word');
	assert.equal(spelledLike('tsovrang')('ʦovṛang'), 2);
	assert.equal(spelledLike('batsa')('batsa'), 3);
	assert.equal(spelledLike('tsovrang')('sovrang'), 0);
	assert.deepEqual(typedSpellings('pazham').whole, ['pazham', 'pazam']);
	assert.deepEqual(['*paẓam', 'paṛ̆am', 'paɻam', 'mazhab', 'param'].map(spelledLike('pazham')), [2, 2, 2, 0, 0]);
	assert.deepEqual(['mazhab', 'maẕhab', 'ʒaba'].map((word, i) => spelledLike(['mazhab', 'mazhab', 'zhaba'][i])(word)), [3, 3, 2]);
	assert.deepEqual(['paṛ̆am', 'paṛ̆ama'].map(spelledLike('param')), [3, 1]);
});

test('ri and ru are also the vowel r̩, unless another vowel stands beside them', () => {
	const like = (typed, ...words) => words.map(spelledLike(typed));
	assert.deepEqual(like('vriksha', 'vr̩kṣá', 'vr̩kṣaka', 'varṣá'), [2, 1, 0]);
	assert.deepEqual(like('krushna', 'kr̩ṣṇá', 'kriṣṇa'), [2, 0]);
	assert.deepEqual(like('Amŕ̩ta', 'amŕ̩ta', 'amrita'), [3, 0]);
	assert.deepEqual([...like('amrita', 'amŕ̩ta'), ...like('rishi', 'ŕ̩ṣi'), ...like('priya', 'priyá', 'prabʰu')], [2, 2, 3, 0]);
	assert.deepEqual(like('pitri', 'pitŕ̩', 'pítriya', 'pitrá', 'pitra-dʰāra'), [2, 1, 0, 0], 'at the end only for a whole word');
	assert.deepEqual(typedSpellings('tri'), { start: ['tri'], whole: ['tri', 'tr'] });
	assert.deepEqual(typedSpellings('marichi').whole, ['marici'], 'after a vowel it is none');
});

test('words in the scripts of India are found like words in Latin letters', () => {
	const words = { घर: 'ghar', गाँव: 'gā̃v', कमरा: 'kamrā', ज़मीन: 'zamīn', वृक्ष: 'vr̩kṣá', ਘਰ: 'kàr', ছেলে: 'cʰele', ઘોડો: 'gʰoḍo', ମାଛ: 'māca', மரம்: 'maram', పండు: 'paṇḍu', ಮರ: 'mara', പഴം: 'paṛ̆am', ගස: 'gasa' }; // prettier-ignore
	const found = Object.entries(words).filter(([typed, word]) => spelledLike(typed)(word) === 2);
	assert.deepEqual(found.map(([typed]) => typed), Object.keys(words).filter((typed) => typed !== 'ਘਰ'), 'kàr is the sound of ਘਰ');
	assert.equal(spelledLike('घर')('gʰara'), 2, 'and in Sanskrit the last vowel is not silent');
	assert.equal(spelledLike('ಮರ')('mar'), 0);
	assert.deepEqual(typedSpellings('گھر'), { start: [], whole: [] }, 'which has no vowels');
});

test('long vowels, doubled consonants and nasals tell words apart that are typed with them', () => {
	const closest = (typed, ...words) => words.filter(closelySpelled(typed));
	assert.deepEqual(closest('kaam', 'kām', 'kam', 'kāma'), ['kām']);
	assert.deepEqual(closest('patta', 'paṭṭā', 'pāṭṭa', 'patā'), ['paṭṭā']);
	assert.deepEqual(closest('kam', 'kām', 'kam'), [], 'many people write kam for both');
	assert.deepEqual(closest('paani', 'pānī', 'pāni', 'panī'), ['pānī', 'pāni'], 'and hardly anyone paanee');
	assert.deepEqual(closest('chaand', 'cā̃d', 'cānd', 'cand', 'cāḍ'), ['cā̃d', 'cānd']);
	assert.deepEqual(closest('chand', 'cā̃d', 'cānd', 'cand', 'cāḍ'), ['cā̃d', 'cānd', 'cand']);
	assert.deepEqual(closest('thambi', 'tampi', 'tappi'), ['tampi']);
	assert.deepEqual(closest('गाँव', 'gā̃v', 'gāv', 'gā̃va'), ['gā̃v', 'gā̃va']);
	assert.deepEqual(closest('घर', 'gʰar', 'gʰara', 'gʰāṛ'), ['gʰar', 'gʰara']);
	assert.deepEqual(closest('veedu', 'vīṭu', 'vīḍu', 'viṭu'), ['vīṭu', 'vīḍu']);
});

test('words of Tamil are typed as they are spoken', () => {
	const typed = { thambi: 'tampi', veedu: 'vīṭu', kudhirai: 'kutirai', saapaadu: 'cāppāṭu', naai: 'nāy', yaanai: 'yāṉai', pazham: 'paẓam', pasi: 'paci' };
	assert.deepEqual(Object.keys(typed).map((word) => looseSpelling(asInTamil(word))), Object.values(typed).map(looseSpelling));
	assert.deepEqual(['ghar', 'bhai', 'घर', 'd12', ''].map(asInTamil), Array(5).fill(undefined));
});
