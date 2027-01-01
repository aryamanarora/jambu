/** The isoglosses: how alike languages are, which sounds and words draw lines between them, the colours
 *  and regions of the map, and the file that the page fetches. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { areasOf, bordersOf, boxAround, holds, partWith, regionsOf } from '../src/lib/areas.ts';
import { conditionalOdds, couplingModel, mainAxes } from '../src/lib/coupling.ts';
import {
	clearest, clearness, coloursOf, COMMON, compareSounds, compareWords, fatesOf, groupsOf, likeGroups, likeSounds, oldLanguageOf,
	packComparison, partOf, unpackComparison, usual
} from '../src/lib/isoglosses.ts'; // prettier-ignore
import { placedName, placedSounds, readPlaced } from '../src/lib/language.ts';

/** Two dozen old words: k, p, t or m with a vowel, and ṭ, n or l with the ending -a. */
const OLD = ['k', 'p', 't', 'm'].flatMap((first) => ['ṭ', 'n', 'l'].flatMap((middle) => ['a', 'ā'].map((vowel) => [first, vowel, middle, 'a'])));
const olds = OLD.map((sounds, i) => ({ id: `old${i}`, word: sounds.join(''), language: 'Sanskrit', heirs: 1 }));
let rid = 0;
/** The words of a language in which these sounds have changed. All have lost the ending. */
const wordsWith = (changes = {}, count = OLD.length) =>
	OLD.slice(0, count).map((sounds, i) => {
		const pairs = sounds.map((sound, k) => [sound, k === 3 ? '' : (changes[sound] ?? sound)]);
		return { rid: ++rid, id: '', word: pairs.map(([, now]) => now).join(''), gloss: '', native: '', kind: 0, loan: false, older: olds[i], heirs: 0, sources: [0], dialects: [], sounds: { from: olds[i], pairs } };
	});
const alike = (...languages) => likeSounds(languages.map((words) => fatesOf(placedSounds(words, true))));

test('a sound is named with its place in the word', () => {
	assert.deepEqual([0, 1, 2].map((at) => placedName('kṣ', at)), ['kṣ-', '-kṣ-', '-kṣ']);
	for (const at of [0, 1, 2]) assert.deepEqual(readPlaced(placedName('kṣ', at)), { sound: 'kṣ', at });
});

test('languages are the more alike the more old sounds became the same in both', () => {
	const { like, common } = alike(wordsWith(), wordsWith({ ṭ: 'ṛ' }), wordsWith({ ṭ: 'ṛ', n: 'ṇ' }));
	assert.deepEqual(like, [[100, 85, 70], [85, 100, 85], [70, 85, 100]], 'without weights the lowest would be 78'); // prettier-ignore
	assert.deepEqual(common[0], [100, 24, 24]);
	const lost = alike(wordsWith({ l: '', ṭ: 'ṛ' }), wordsWith({ l: '' }), wordsWith());
	assert.equal(lost.like[0][1], 82, 'a sound that both have lost brings them no closer');
	const few = alike(wordsWith(), wordsWith({}, COMMON - 1), wordsWith({}, COMMON));
	assert.deepEqual([few.like[0], few.common[0][1]], [[100, NaN, 100], COMMON - 1], 'too few old words in common');
});

test('a new ending says nothing about an old word', () => {
	const [word] = wordsWith({}, 1);
	const own = (pairs) => fatesOf(placedSounds([{ ...word, sounds: { from: olds[0], pairs } }], false)).get('old0');
	const sounds = (...pairs) => own(pairs)?.map((fate) => [...fate].join());
	assert.deepEqual(sounds(['k', 'k'], ['a', 'a'], ['ṭ', 'ṛ'], ['a', 'ā']), ['k', 'a', 'ṛ'], 'a final vowel is one');
	assert.deepEqual(sounds(['k', 'k'], ['a', 'ā'], ['ṭ', 'ṭ'], ['a', 'n'], ['t', 't'], ['i', 'i']), ['k', 'ā', 'ṭ'], 'it begins where a vowel is now a consonant');
	assert.equal(fatesOf(placedSounds([{ ...word, word: 'kaṭ karnā' }], true)).size, 0, 'two words are none that lives on');
});

const LANGUAGES = [{}, { ṭ: 'ṛ' }, { ṭ: 'ṛ' }, { ṭ: 'ṛ', n: 'ṇ' }, {}, { ṭ: 'ḍ' }];
const bySounds = compareSounds(
	LANGUAGES.map((changes, i) => ({ id: `L${i}`, living: i < 5, words: wordsWith(changes) })),
	(id) => (id === 'old0' ? 'mat' : '')
);
const sound = (name) => bySounds.features.find((feature) => feature.name === name);

test('what became of a sound is counted in every language, and old words show it', () => {
	assert.deepEqual(bySounds.features.map(({ name }) => name).sort(), ['-a-', '-l-', '-n-', '-ā-', '-ṭ-', 'k-', 'm-', 'p-', 't-', '-a'].sort());
	const { outcomes, cells, examples } = sound('-ṭ-');
	assert.deepEqual(outcomes.map(({ word }) => word), ['ṛ', 'ṭ', 'ḍ'], 'the most widespread first');
	assert.deepEqual(cells, [1, 0, 0, 0, 1, 2].map((outcome) => ({ total: 8, to: [[outcome, 8]] })));
	assert.ok(examples.length === 5 && examples.every(({ word }) => word.includes('ṭ')));
	assert.deepEqual(examples[0], { id: 'old0', word: 'kaṭa', gloss: 'mat' });
	assert.deepEqual(groupsOf(sound('-ṭ-'), [0, 1, 2, 3, 4]), [{ outcome: 0, languages: [1, 2, 3] }, { outcome: 1, languages: [0, 4] }]);
	const few = compareSounds(LANGUAGES.map((changes, i) => ({ id: `L${i}`, living: i < 4, words: wordsWith(changes) })), () => '');
	assert.deepEqual(few.features, [], 'four living languages are not worth a map');
	assert.deepEqual(usual({ total: 9, to: [[0, 5], [1, 3], [2, 1]] }), [0, 1], 'what is in every third word is usual too'); // prettier-ignore
});

const origins = [{ id: '1', word: 'agní' }, { id: '2', word: 'áṅgāra' }, { id: '3', word: '*tī' }]; // prettier-ignore
/** sixty everyday meanings, all with the same few origins */
const everyday = (...counts) => counts.flatMap((count, i) => Array(count).fill(i));
const byWords = compareWords(
	[{ id: '221', name: 'fire', origins }, { id: '948', name: 'water', origins: origins.slice(0, 2) }], // prettier-ignore
	{ A: [2, 1, ...everyday(0, 45, 13)], B: [2, 0, ...everyday(0, 58)], C: [1, 1, ...everyday(18, 40)] }
);

test('the reconstruction of a branch does not take the place of that of the family', () => {
	assert.equal(oldLanguageOf('Dravidian', new Map([['PSD1', 900], ['PDr', 600]])), 'PDr'); // prettier-ignore
	assert.equal(oldLanguageOf('Dravidian', new Map([['PSD1', 900], ['PDr', 60]])), 'PSD1', 'too few words to say much'); // prettier-ignore
	assert.equal(oldLanguageOf('Nuristani', new Map([['PNur', 190], ['Indo-Aryan', 1650]])), 'Indo-Aryan'); // prettier-ignore
	assert.equal(oldLanguageOf('Burushaski', new Map()), undefined);
});

test('languages are as close as the origins of their everyday words are alike', () => {
	assert.deepEqual(byWords.languages, ['A', 'B', 'C']);
	assert.deepEqual([byWords.common[0][1], byWords.like[0][1]], [59, 78]);
	assert.deepEqual(byWords.like[1][2], NaN, 'fewer than fifty in common');
	const [fire, water] = byWords.features;
	assert.deepEqual([fire.id, fire.name, fire.outcomes.map(({ word }) => word)], ['221', 'fire', ['áṅgāra', 'agní']]);
	assert.deepEqual(fire.cells.map((cell) => cell.to[0][0]), [0, 0, 1]);
	assert.deepEqual(water.cells.map((cell) => cell?.to[0][0] ?? null), [0, null, 0], 'its origin is not known in B');
});

test('a comparison survives packing', () => {
	for (const comparison of [bySounds, byWords, compareSounds([], () => '')])
		assert.deepEqual(unpackComparison(JSON.parse(JSON.stringify(packComparison(comparison)))), comparison);
	// what is rare is not listed, but counted
	const cells = [null, { total: 20, to: [[1, 12], [0, 7]] }, null, { total: 3, to: [[0, 3]] }]; // prettier-ignore
	const none = [0, 1, 2, 3].map((a) => [0, 1, 2, 3].map((b) => (a === b ? 100 : NaN)));
	const mixed = { languages: ['a', 'b', 'c', 'd'], like: none, common: none.map((row) => row.map((value) => value || 0)), features: [{ name: 'k-', id: '', outcomes: [{ id: '', word: '' }, { id: '', word: 'g' }], cells, examples: [] }] };
	assert.deepEqual(unpackComparison(JSON.parse(JSON.stringify(packComparison(mixed)))), mixed);
});

test('groups are as alike as their languages are on average', () => {
	const like = [[100, 80, 40, NaN], [80, 100, 50, NaN], [40, 50, 100, NaN], [NaN, NaN, NaN, 100]]; // prettier-ignore
	assert.deepEqual(likeGroups(like, [0, 0, 1, 2], 3), [[100, 45, NaN], [45, 100, NaN], [NaN, NaN, 100]]); // prettier-ignore
	assert.deepEqual(likeGroups(like, [0, -1, 1, -1], 2), [[100, 40], [40, 100]], 'without languages that are in no group'); // prettier-ignore
	assert.deepEqual(partOf(like, [0, 2]), [[100, 40], [40, 100]]); // prettier-ignore
});

test('a line is clear where neighbours have the same and others often do not', () => {
	const { known, near, any } = clearness([0, 0, 1, 1, null], [[0, 1], [1, 2], [2, 3], [3, 4]]); // prettier-ignore
	assert.deepEqual([known, Math.round(near), Math.round(any)], [4, 67, 33]);
	const neighbours = [0, 1, 2, 3, 4, 5, 6].map((i) => [i, i + 1]);
	const values = { same: Array(8).fill(0), pairs: [0, 0, 1, 1, 0, 0, 1, 1], halves: [0, 0, 0, 0, 1, 1, 1, 1], rare: [0, 0, null, null, null, null, null, null], unknown: null };
	const lines = clearest(Object.keys(values).map((name) => ({ name })), ({ name }) => values[name], neighbours);
	assert.deepEqual(lines.map(({ feature }) => feature.name), ['halves', 'pairs', 'same'], 'without what is known of few');
});

test('alike languages have alike colours', () => {
	// they lie on a field of four by four, and are the less alike the further apart they are; of the last nothing is known
	const field = Array.from({ length: 16 }, (_, i) => [i % 4, Math.floor(i / 4)]);
	const distance = ([x, y], [u, v]) => Math.hypot(x - u, y - v);
	const like = [...field, null].map((a, i, all) => all.map((b, k) => (i === k ? 100 : a && b ? 90 - 15 * distance(a, b) : NaN)));
	const colours = coloursOf(like);
	assert.deepEqual(colours, coloursOf(like), 'the same ones each time');
	const parts = colours.map((colour) => colour.match(/^rgba\((\d+), (\d+), (\d+), (0\.\d+)\)$/).slice(1, 4).map(Number));
	const pairs = field.flatMap((a, i) => field.slice(0, i).map((b, k) => [distance(a, b), Math.hypot(...parts[i].map((part, c) => part - parts[k][c]))]));
	const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
	const [near, far] = [pairs.filter(([away]) => away < 1.5), pairs.filter(([away]) => away > 3)];
	assert.ok(mean(far.map(([, other]) => other)) > 2.5 * mean(near.map(([, other]) => other)));
	assert.equal(coloursOf([[100]]).length, 1);
});

test('the main axes of a table are those along which its rows differ most', () => {
	const round = (table) => table.map((row) => row.map((value) => Math.round(value * 1000) / 1000 + 0));
	assert.deepEqual(round(mainAxes([[2, 0, 0], [0, 3, 0], [0, 0, 1]])), [[0, 1, 0], [1, 0, 0], [0, 0, 1]]); // prettier-ignore
	const apart = mainAxes([[1, 1, -1, -1], [1, 1, -1, -1], [-1, -1, 1, 1], [-1, -1, 1, 1]], 1); // prettier-ignore
	assert.deepEqual(round(apart), [[0.5], [0.5], [-0.5], [-0.5]]);
});

test('languages in which the same old words live on are coupled', () => {
	let state = 5;
	const chance = (percent) => (state = (state * 48271) % 2147483647) % 100 < percent;
	const sets = Array.from({ length: 900 }, () => {
		const first = chance(40);
		return [first && 'x', (first ? chance(80) : chance(20)) && 'y', chance(40) && 'z'].filter(Boolean);
	});
	const model = couplingModel(sets, ['x', 'y', 'z']);
	assert.ok(model[0][1] > 0.4 && Math.abs(model[0][2]) < 0.1 && model[0][1] === model[1][0]);
	const [own, y, z] = conditionalOdds(sets, ['x', 'y', 'z'], 'x');
	assert.equal(own, 0);
	assert.ok(Math.abs(y - Math.log((0.8 / 0.2) * (0.8 / 0.2))) < 0.5 && Math.abs(z) < 0.4, `${y} ${z}`);
});

test('a border runs halfway between two neighbours, and those with the same are one region', () => {
	const areas = areasOf([0, 20, 40, 200].map((x) => ({ x, y: 0, reach: 15 })));
	const borders = bordersOf(areas);
	assert.deepEqual([...new Set(borders.map(({ between }) => between.join()))], ['0,1', '1,2']);
	for (const { between, from, to } of borders) for (const [x] of [from, to]) assert.ok(Math.abs(x - (between[0] ? 30 : 10)) < 1e-9);
	const regions = regionsOf(areas, borders, [7, 7, 8, 7]);
	assert.deepEqual(regions.map(({ value, areas }) => [value, areas]), [[7, [0, 1]], [8, [2]], [7, [3]]]); // prettier-ignore
	for (const { areas: own, middle: [x, y] } of regions) assert.ok(own.some((i) => holds(areas[i].shape, [x, y, x, y])));
});

test('a map moves in on the languages that it is about', () => {
	const near = areasOf([[300, 200], [340, 230], [320, 260]].map(([x, y]) => ({ x, y, reach: 20 }))); // prettier-ignore
	assert.deepEqual(boxAround(near).map(Math.round), [280, 180, 360, 280]);
	const [all, limits] = [[0, 0, 900, 600], { width: 900, height: 600 }];
	const [left, top, right, bottom] = partWith(near, all, limits);
	assert.ok(left < 280 && top < 180 && right > 360 && bottom > 280);
	assert.ok(right - left >= 0.26 * 900 - 1e-9 && bottom - top >= 0.26 * 600 - 1e-9, 'but not too near');
	assert.equal(partWith(areasOf([[50, 50], [850, 550]].map(([x, y]) => ({ x, y, reach: 20 }))), all, limits), null); // prettier-ignore
});
