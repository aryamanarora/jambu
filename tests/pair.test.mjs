/** The comparison of two languages: old words, sounds and meanings that they have in common. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
	closeness, correspondences, lean, likeness, sameMeanings, sensesOf, sharedWords, sortMeant, sortShared, unpackMeanings
} from '../src/lib/pair.ts'; // prettier-ignore

const older = (word, language = 'Sanskrit', above = null, heirs = 1) => ({ id: `${language} ${word}`, word, language, heirs, older: above });
/** ‘k:k a: ·:ā’ is a k that stayed, an a that was lost and a new ā. */
const pairs = (text) => text.split(' ').map((pair) => pair.split(':').map((sound) => (sound === '·' ? '' : sound).normalize('NFC')));
let rid = 0;
const word = (from, spelling, gloss = '', sounds = '', more = {}) => ({
	rid: ++rid, id: '', word: spelling, gloss, native: '', kind: 0, loan: false, older: from, heirs: 0, sources: [0], dialects: [],
	sounds: sounds ? { from, pairs: pairs(sounds) } : null, ...more
}); // prettier-ignore
const SANSKRIT = { id: 'Sanskrit', name: 'Sanskrit' };
const lexicon = (...words) => ({ words, old: SANSKRIT });
const spelled = (rows) => rows.map(({ old, words }) => `${old.word}: ${words.map((list) => list.map(({ word }) => word).join(' ')).join(', ')}`);

test('two languages are as close as the origins of their everyday words are alike', () => {
	const origins = (n, make) => Array.from({ length: 150 }, (_, i) => (i < n ? make(i) : 0));
	assert.deepEqual(closeness(origins(100, () => 1), origins(80, (i) => (i < 60 ? 1 : 2))), { both: 80, percent: 75 });
	assert.equal(closeness(origins(100, () => 1), origins(49, () => 1)), null, 'too few to say anything');
	assert.equal(closeness(undefined, origins(100, () => 1)), null);
});

test('a language leans to one of two that it has clearly more in common with', () => {
	assert.deepEqual([[82, 55], [70, 60], [55, 50], [54, 50], [50, 50], [50, 55], [46, 76]].map(lean), [-3, -2, -1, 0, 0, 1, 3]);
	assert.equal(lean([4, 14]), 0, 'a few loans make no language closer');
	assert.equal(lean([4, 24]), 3);
});

test('glosses are compared by the words in them that say something', () => {
	assert.deepEqual([...sensesOf('to cook rice (in a pot)')], ['cook', 'rice']);
	assert.deepEqual([...sensesOf('cooking, cooks')], ['cook']);
	assert.ok(sensesOf('brother-in-law').has('brotherinlaw'));
	assert.deepEqual([...sensesOf('of what kind?')], ['what']);
	assert.deepEqual([...sensesOf('my')], ['my'], 'what has nothing else counts too');
	assert.equal(sensesOf('').size, 0);
	assert.deepEqual([likeness('kan', 'kan'), likeness('kan', 'xyz'), likeness('kaan', 'kan')], [1, 0, 0.75]);
});

test('the words of both languages meet at the nearest word that they come from', () => {
	const [ear, wheel, salt] = [older('karṇa'), older('cakra'), older('lavaṇa')];
	const prakrit = older('cakka', 'Prakrit', wheel);
	const rows = sharedWords([
		lexicon(word(ear, 'kān', 'ear'), word(prakrit, 'cāk', 'wheel'), word(salt, 'lon', 'salt'), word(older('ghoṭa'), 'ghoṛā', 'horse'), word(null, 'kitāb', 'book')),
		lexicon(word(ear, 'kannā', 'border'), word(ear, 'kān', 'the ear'), word(prakrit, 'ʦāk', 'potter’s wheel'), word(wheel, 'cakra', 'circle'), word(salt, 'loṇ', 'swamp'))
	]);
	assert.deepEqual(spelled(rows.slice(0, 3)), ['karṇa: kān, kān kannā', 'cakka: cāk, ʦāk', 'lavaṇa: lon, loṇ'], 'the most alike in front');
	assert.deepEqual(rows.map(({ differs }) => differs), [false, false, true, true]);
	assert.deepEqual(rows.map(({ own, taken }) => [own, taken]), Array(4).fill([null, false]));
	assert.deepEqual(spelled(rows.slice(3)), ['cakra: cāk, cakra'], 'no word stands without its nearest relative');
	// one step further up, if only that is common
	const further = sharedWords([lexicon(word(prakrit, 'cāk')), lexicon(word(wheel, 'cakra'))]);
	assert.deepEqual([spelled(further), further[0].differs], [['cakra: cāk, cakra'], false], 'nothing is known about what they mean');
});

test('a word can come from the other language', () => {
	const mine = older('khetī', 'Hindi', null, 3);
	const [giver, taker] = [word(null, 'khetī', 'farming', '', { id: mine.id }), word(mine, 'khetī', 'farming', '', { loan: true })];
	const [row] = sharedWords([lexicon(giver), lexicon(taker)]);
	assert.deepEqual([row.own, row.taken, row.old.word], [0, true, 'khetī']);
	assert.deepEqual(sharedWords([lexicon(taker), lexicon(giver)]).map(({ own, taken }) => [own, taken]), [[1, true]]);
	const heir = word(mine, 'khetī', 'farming');
	assert.equal(sharedWords([lexicon(giver), lexicon(heir)])[0].taken, false, 'inherited, not borrowed');
});

test('a word stands beside its loan in the other language and beside its cognate there', () => {
	const palm = older('tāḍa');
	const mine = older('tālā', 'Hindi', palm);
	const lock = word(palm, 'tālā', 'lock', '', { id: mine.id });
	const [taken, cognate] = [word(mine, 'tālā', 'padlock', '', { loan: true }), word(palm, 'ṭāḷẽ', 'lock')];
	assert.deepEqual(spelled(sharedWords([lexicon(lock), lexicon(taken, cognate)])).sort(), ['tālā: tālā, tālā', 'tāḍa: tālā, ṭāḷẽ']);
	assert.deepEqual(spelled(sharedWords([lexicon(taken, cognate), lexicon(lock)])).sort(), ['tālā: tālā, tālā', 'tāḍa: ṭāḷẽ, tālā']);
	assert.deepEqual(spelled(sharedWords([lexicon(lock), lexicon(taken)])), ['tālā: tālā, tālā'], 'without the cognate once');
});

test('old words are sorted as in a dictionary, by how common they are, or by meaning', () => {
	const row = (spelling, heirs, gloss) => {
		const old = older(spelling, 'Sanskrit', null, heirs);
		return [word(old, spelling, gloss), word(old, spelling, gloss)];
	};
	const all = [row('*kakka', 2, 'uncle'), row('āmra', 9, 'mango'), row('aṅga', 5, ''), row('áśva', 9, 'horse')];
	const shared = sharedWords([lexicon(...all.map(([a]) => a)), lexicon(...all.map(([, b]) => b))]);
	const words = (order) => sortShared(shared, order).map(({ old }) => old.word);
	assert.deepEqual(words('old'), ['aṅga', 'áśva', 'āmra', '*kakka'], 'without the stars, and ā after a');
	assert.deepEqual(words('common'), ['áśva', 'āmra', 'aṅga', '*kakka']);
	assert.deepEqual(words('meaning'), ['áśva', 'āmra', '*kakka', 'aṅga'], 'what has no gloss comes last');
});

const compared = (both, ids = ['H', 'M'], living = [true, true]) => correspondences(both, sharedWords(both), ids, living);
/** What stands for what, in how many words, and from which old sounds: ‘l:ḷ 2 (-l- 2/2)’. */
const sounds = (...what) =>
	compared(...what).differing.map(
		({ sounds, count, from }) =>
			`${sounds.map((sound) => sound || '∅').join(':')} ${count} (${from.map(({ name, at, count, total }) => `${at ? '-' : ''}${name}${at < 2 ? '-' : ''} ${count}/${total}`).join(', ')})`
	);
const [FRUIT, DUST, WHEEL, HAND] = [older('phala'), older('dhūli'), older('cakra', 'Sanskrit', null, 5), older('hasta')];
const fruit = [word(FRUIT, 'phal', 'fruit', 'ph:ph a:a l:l a:'), word(FRUIT, 'phaḷ', 'fruit', 'ph:ph a:a l:ḷ a:')];
const dust = [word(DUST, 'dhūl', 'dust', 'dh:dh ū:ū l:l i:'), word(DUST, 'dhūḷ', 'dust', 'dh:dh ū:ū l:ḷ i:')];
const wheel = [word(WHEEL, 'cāk', 'wheel', 'c:c a:ā k:k r: a:'), word(WHEEL, 'ʦāk', 'wheel', 'c:ʦ a:ā k:k r: a:')];

test('sounds that stand for each other are counted by old words', () => {
	const more = word(FRUIT, 'phalvārā', 'orchard', 'ph:ph a:a l:l a: ·:v ·:ā ·:r ·:ā');
	const both = [lexicon(fruit[0], more, dust[0], wheel[0]), lexicon(fruit[1], dust[1], wheel[1])];
	assert.deepEqual(sounds(both), ['l:ḷ 2 (-l- 2/2)', 'c:ʦ 1 (c- 1/1)'], 'a word formed from another does not count again');
	const { words, same } = compared(both);
	assert.equal(words, 3);
	assert.equal(same, 67, 'ph a, dh ū, ā k are the same, l l c are not, and nobody has the final vowels');
});

test('a sound that one of the two has lost has nothing on its side, and endings do not count', () => {
	const hand = [word(HAND, 'hāth', 'hand', 'h:h a:ā st:th a:'), word(HAND, 'āt', 'hand', 'h: a:ā st:t a:')];
	assert.deepEqual(sounds(hand.map((one) => lexicon(one))), ['h:∅ 1 (h- 1/1)', 'th:t 1 (-st- 1/1)']);
	const longer = [word(FRUIT, 'phalā', 'fruit', 'ph:ph a:a l:l a:ā'), word(FRUIT, 'phal', 'fruit', 'ph:ph a:a l:l a:')];
	assert.deepEqual(sounds(longer.map((one) => lexicon(one))), [], 'a final vowel is mostly an ending');
});

test('a language can be compared with the old one that it comes from', () => {
	const own = word(null, 'phala', 'fruit', '', { id: FRUIT.id });
	const both = [{ words: [own], old: null }, lexicon(word(FRUIT, 'phāḷ', 'fruit', 'ph:ph a:ā l:ḷ a:'))];
	assert.deepEqual(sounds(both, ['Sanskrit', 'M'], [false, true]), ['a:ā 1 (-a- 1/1)', 'l:ḷ 1 (-l- 1/1)']);
	assert.deepEqual(sounds(both.toReversed(), ['M', 'Sanskrit'], [true, false]), ['ā:a 1 (-a- 1/1)', 'ḷ:l 1 (-l- 1/1)']);
});

test('the words that show two sounds stand in front of their rows', () => {
	const other = word(FRUIT, 'phal', 'fruit');
	const both = [lexicon(fruit[0], dust[0], wheel[0]), lexicon(other, fruit[1], dust[1], wheel[1])];
	const shared = sharedWords(both);
	assert.equal(shared[0].words[1][0], other, 'the word that looks the same');
	const pair = correspondences(both, shared, ['H', 'M'], [true, true]).differing.find(({ sounds }) => sounds[1] === 'ḷ');
	assert.deepEqual([pair.count, spelled(pair.rows).sort()], [2, ['dhūli: dhūl, dhūḷ', 'phala: phal, phaḷ phal']]);
	assert.equal(shared[0].words[1][0], other, 'and nothing else is changed');
});

test('only sounds of words in a common row are compared', () => {
	// both are set beside phala, but the second word comes from another one that was formed from it
	const formed = word(older('*phalaka', 'Sanskrit'), 'phaḷī', 'plank', 'ph:ph a:a l:ḷ a:ī');
	formed.sounds.from = FRUIT;
	assert.deepEqual(compared([lexicon(fruit[0]), lexicon(formed)]), { words: 0, same: 0, differing: [] });
});

test('the words of both for a meaning are compared by their old words', () => {
	const packed = (rows) => ({
		ids: rows.map(([id], i) => id - (rows[i - 1]?.[0] ?? 0)),
		words: rows.map(([, word]) => word).join('\n'),
		loans: rows.flatMap(([, , , loan], i) => (loan ? [i] : [])),
		guessed: rows.flatMap(([, , , , guessed], i) => (guessed ? [i] : [])),
		olds: rows.map(([, , old]) => ['', 'jala', 'vāri', 'gṛha'].indexOf(old)),
		oldIds: '1\n2\n3',
		oldWords: 'jala\nvāri\ngṛha'
	});
	const [hindi, marathi] = [
		packed([[3, 'jal', 'jala', 1], [5, 'ghar', 'gṛha'], [9, 'kuttā', ''], [12, 'nām', 'vāri']]),
		packed([[3, 'jaḷ', 'jala', 0, 1], [5, 'vārī', 'vāri'], [9, 'kutrā', 'jala'], [11, 'x', 'jala']])
	].map(unpackMeanings);
	assert.deepEqual(hindi.get(3), { word: 'jal', loan: true, old: { id: '1', word: 'jala' }, guessed: false });
	const list = { topics: ['Animals', 'The house', 'The body'], meanings: [[9, 'DOG', 0, 0, 90, 1], [3, 'WATER', 2, 0, 80, 1], [5, 'HOUSE', 1, 0, 70, 1], [12, 'NAME', 1, 0, 60, 1]] };
	const meant = sameMeanings([hindi, marathi], list);
	assert.deepEqual(meant.map(({ name, same, guessed }) => [name, same, guessed]), [['dog', null, false], ['water', true, true], ['house', false, false]]);
	assert.deepEqual(sortMeant(meant, 'meaning').map(({ name }) => name), ['dog', 'house', 'water']);
	assert.deepEqual(sortMeant(meant, 'topic').map(({ topic }) => topic), ['Animals', 'The body', 'The house']);
	assert.equal(unpackMeanings(packed([])).size, 0);
});
