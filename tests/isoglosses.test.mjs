/** The isoglosses: how alike languages are, which sound laws and words draw lines between them, the
 *  colours and borders of the map, and the file that the page fetches. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { areasOf, bordersOf, boxAround, partWith } from '../src/lib/areas.ts';
import { conditionalOdds, couplingModel, mainAxes } from '../src/lib/coupling.ts';
import {
	clearest, clearness, coloursOf, compareByLaws, compareWords, groupsOf, likeGroups, NO_LAW, packComparison, partOf, unpackComparison
} from '../src/lib/isoglosses.ts'; // prettier-ignore

/** A law and the languages that have it, by their places, each with the number of old words on which it can be seen. */
const law = (id, name, seen) => ({ id, name, seen: new Map(seen) });
const byLaws = compareByLaws(
	['H', 'P', 'M', 'S'],
	[
		{ id: 'v-b', name: 'v becomes b', laws: [law('v-b', 'v becomes b', [[0, 30], [1, 12]])], examples: [{ id: '11', word: 'vā́ta', gloss: 'wind' }] }, // prettier-ignore
		{ id: 'flap', name: 'ḍ becomes ṛ', laws: [law('flap', 'ḍ becomes ṛ', [[0, 8], [2, 0]]), law('flap-long', 'ḍ becomes ṛ after a long vowel', [[1, 9]])], examples: [] }, // prettier-ignore
		{ id: 'final', name: 'Final vowels are lost', laws: [law('final', 'Final vowels are lost', [[0, 50], [1, 50], [2, 40], [3, 1]])], examples: [] } // prettier-ignore
	],
	[{ name: 'Middle Indo-Aryan', date: '', from: 0 }, { name: 'The languages of today', date: 'about 1000', from: 1 }] // prettier-ignore
);

test('languages are the more alike the more of their sound changes they share', () => {
	assert.deepEqual(byLaws.like, [[100, 100, 67, 33], [100, 100, 67, 33], [67, 67, 100, 50], [33, 33, 50, 100]]); // prettier-ignore
	assert.deepEqual(byLaws.common[0], [100, 3, 2, 1], 'a change counts for both, also if its conditions differ');
	const { like } = compareByLaws(['a', 'b'], [{ id: 'x', name: 'x', laws: [], examples: [] }]);
	assert.ok(Number.isNaN(like[0][1]), 'without any law nobody can tell');
});

test('each language has a change by one of its laws, or not at all', () => {
	const [vb, flap, final] = byLaws.features;
	assert.deepEqual(vb.outcomes, [{ id: 'v-b', word: 'v becomes b' }, NO_LAW]);
	assert.deepEqual(vb.cells, [{ outcome: 0, words: 30 }, { outcome: 0, words: 12 }, { outcome: 1, words: 0 }, { outcome: 1, words: 0 }]); // prettier-ignore
	assert.deepEqual(flap.cells.map(({ outcome }) => flap.outcomes[outcome].id), ['flap', 'flap-long', 'flap', '']);
	assert.equal(flap.cells[2].words, 0, 'a language has a law that none of the tested words shows');
	assert.deepEqual(final.outcomes.map(({ id }) => id), ['final'], 'no language is without it');
	assert.deepEqual(groupsOf(flap, [0, 1, 2, 3]), [{ outcome: 0, languages: [0, 2] }, { outcome: 1, languages: [1] }, { outcome: 2, languages: [3] }]); // prettier-ignore
});

const origins = [{ id: '1', word: 'agní' }, { id: '2', word: 'áṅgāra' }, { id: '3', word: '*tī' }]; // prettier-ignore
/** sixty everyday meanings, all with the same few origins */
const everyday = (...counts) => counts.flatMap((count, i) => Array(count).fill(i));
const byWords = compareWords(
	[{ id: '221', name: 'fire', origins }, { id: '948', name: 'water', origins: origins.slice(0, 2) }], // prettier-ignore
	{ A: [2, 1, ...everyday(0, 45, 13)], B: [2, 0, ...everyday(0, 58)], C: [1, 1, ...everyday(18, 40)] }
);

test('languages are as close as the origins of their everyday words are alike', () => {
	assert.deepEqual(byWords.languages, ['A', 'B', 'C']);
	assert.deepEqual([byWords.common[0][1], byWords.like[0][1]], [59, 78]);
	assert.deepEqual(byWords.like[1][2], NaN, 'fewer than fifty in common');
	const [fire, water] = byWords.features;
	assert.deepEqual([fire.id, fire.name, fire.outcomes.map(({ word }) => word)], ['221', 'fire', ['áṅgāra', 'agní']]);
	assert.deepEqual(fire.cells.map(({ outcome }) => outcome), [0, 0, 1]);
	assert.deepEqual(water.cells, [{ outcome: 0, words: 1 }, null, { outcome: 0, words: 1 }], 'its origin is not known in B');
});

test('a comparison survives packing', () => {
	const thereAndBack = (comparison) => unpackComparison(JSON.parse(JSON.stringify(packComparison(comparison))));
	for (const comparison of [byLaws, byWords, compareByLaws([], [])]) assert.deepEqual(thereAndBack(comparison), comparison);
	assert.deepEqual([byLaws, byWords].map((comparison) => packComparison(comparison).single), [false, true], 'the number of words is left out where it is always 1');
	const cells = [null, { outcome: 1, words: 12 }, null, { outcome: 0, words: 3 }];
	const none = [0, 1, 2, 3].map((a) => [0, 1, 2, 3].map((b) => (a === b ? 100 : NaN)));
	const sparse = { ...byLaws, like: none, common: none.map((row) => row.map((value) => value || 0)), features: [{ ...byLaws.features[0], cells }] };
	assert.deepEqual(thereAndBack(sparse), sparse, 'with languages of which nothing is known');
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
	assert.deepEqual(lines.map(({ feature }) => feature.name), ['halves', 'pairs'], 'without what all have alike, and what is known of few');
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

test('a border runs halfway between two neighbours', () => {
	const borders = bordersOf(areasOf([0, 20, 40, 200].map((x) => ({ x, y: 0, reach: 15 }))));
	assert.deepEqual([...new Set(borders.map(({ between }) => between.join()))], ['0,1', '1,2']);
	for (const { between, from, to } of borders) for (const [x] of [from, to]) assert.ok(Math.abs(x - (between[0] ? 30 : 10)) < 1e-9);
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
