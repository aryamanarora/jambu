/** What the maps of the meanings and of the languages are made of: areas, words on them, groups, and
 *  the fields that search beside them. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { areasOf, holds, placeLabels, spreadOut } from '../src/lib/areas.ts';
import { BRANCHES, branchOf, COLOURS, FAMILIES, familyOf, groupColours, groupName } from '../src/lib/branches.ts';
import { CLADE_ORDER } from '../src/lib/clades.ts';
import { spelledLike, startsWord } from '../src/lib/match.ts';

let state = 11;
const random = (n) => (state = (state * 48271) % 2147483647) % n;
const sites = Array.from({ length: 90 }, () => ({ x: 60 + random(500), y: 60 + random(300), reach: 45 }));

test('a place on the map belongs to the nearest language, and to nobody far from all of them', () => {
	const areas = areasOf(sites);
	let nobody = 0;
	for (let i = 0; i < 3000; i++) {
		const [x, y] = [random(620), random(420)];
		const away = areas.map((area) => Math.hypot(area.x - x, area.y - y));
		const order = [...away.keys()].sort((a, b) => away[a] - away[b]);
		if (away[order[1]] - away[order[0]] < 0.01) continue; // on the border
		const owners = [...areas.keys()].filter((k) => holds(areas[k].shape, [x, y, x, y]));
		if (away[order[0]] < 44.8) assert.deepEqual(owners, [order[0]], `${x} ${y}`);
		if (away[order[0]] > 45) assert.deepEqual(owners, [], `${x} ${y}`), nobody++;
	}
	assert.ok(nobody > 100);
});

test('languages of one and the same place each get some land', () => {
	const areas = areasOf([1, 2, 3, 4].map(() => ({ x: 100, y: 100, reach: 30 })));
	assert.deepEqual([areas[0].x, areas[0].y], [100, 100]);
	assert.equal(new Set(areas.map(({ x, y }) => `${x} ${y}`)).size, 4);
	for (const { x, y, shape } of areas) assert.ok(holds(shape, [x, y, x, y]));
});

test('words on a map never cover each other, the buttons or the edge', () => {
	const words = areasOf(sites).map((area, i) => ({ x: area.x, y: area.y, text: 'gā̃v'.repeat(1 + (i % 3)), size: 14, quiet: i % 4 === 0, area }));
	const buttons = [560, 0, 620, 90];
	for (const width of [620, 599]) {
		const placed = placeLabels(words, { width, height: 420, taken: [buttons], dot: 2, measure: (text, size) => (text.length * size) / 2.5 });
		assert.ok(placed.length > 30 && placed.length < words.length, `${placed.length} words found room`);
		const boxes = [buttons, ...placed.map(({ box }) => box)];
		boxes.forEach((a, i) => {
			for (const b of boxes.slice(i + 1)) assert.ok(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1], `${a} and ${b}`);
		});
		for (const { box, inside, label, line } of placed) {
			assert.ok(box[0] >= 0 && box[1] >= 0 && box[2] <= width && box[3] <= 420);
			if (inside) assert.ok(holds(label.area.shape, [box[0], box[1] + 2, box[2], box[3] - 2]));
			if (width < 600) assert.equal(line, undefined, 'a phone has no room for words with a line');
		}
	}
});

test('the first words on a map are those of large languages in different parts of it', () => {
	const places = [
		{ x: 5, y: 0, words: 9000 },
		{ x: 0, y: 0, words: 10000 },
		{ x: 300, y: 0, words: 10 },
		{ x: 300, y: 4, words: 9 }
	];
	assert.deepEqual(spreadOut(places), [1, 2, 0, 3]);
});

test('every clade of the data belongs to one family, and the living ones to one branch', () => {
	const old = FAMILIES.flatMap((family) => family.old);
	const living = BRANCHES.flatMap((branch) => branch.clades);
	assert.deepEqual([...old, ...living].sort(), [...CLADE_ORDER].sort());
	assert.equal(new Set(BRANCHES.map(({ name }) => name)).size, BRANCHES.length);
	assert.equal(new Set(CLADE_ORDER.map(groupName)).size, CLADE_ORDER.length, 'no two clades have the same name');
	const about = (clade) => [FAMILIES[familyOf(clade)].name, BRANCHES[branchOf(clade)]?.name];
	assert.deepEqual(about('Migratory'), ['Indo-Aryan', 'Romani and Domari']);
	assert.deepEqual(about('OIA'), ['Indo-Aryan', undefined]);
	assert.deepEqual(about('a new one'), ['Other families', 'Other families']);
});

test('only as many groups are coloured as can be told apart', () => {
	const fills = Array.from({ length: COLOURS + 3 }, (_, i) => groupColours(i).fill);
	assert.equal(new Set(fills).size, COLOURS + 1);
	assert.deepEqual(fills.slice(COLOURS), ['--a0', '--a0', '--a0']);
	assert.equal(groupColours(-1).fill, '--a0');
});

test('a field finds the beginnings of words, whatever marks they carry', () => {
	assert.deepEqual(['to eat', 'eats', 'great', 'meat', 'drink; eat'].map(startsWord('Eat')), [true, true, false, false, true]);
	assert.ok(startsWord('kasmir')('Kaśmīrī'));
	assert.ok(startsWord('(old')('Hindi (Old)'), 'signs are only signs');
});

test('words are found as people type them', () => {
	const like = (typed, word) => spelledLike(typed)(word);
	assert.equal(like('gav', 'gā̃v'), 3);
	assert.equal(like('gaanv', 'gā̃v'), 2);
	assert.equal(like('shakkar', 'śakkar'), 2);
	assert.equal(like('grama', '*grā́ma'), 3);
	assert.equal(like('gaa', 'gā̃v'), 1);
	assert.equal(like('jal', 'gā̃v'), 0);
});

test('what a whole region has stands once on the map, and beside a name only what else there is', async () => {
	const bundle = await build({ entryPoints: [new URL('../src/lib/outcomeMarks.ts', import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'esm' });
	const { outcomeMarks } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
	const KINDS = { kʰ: 0, cʰ: 1 };
	// three languages beside each other, one of them with two sounds, and one between them that has another
	const places = [['A', 76, 27, ['kʰ']], ['B', 77, 27, ['kʰ', 'cʰ']], ['C', 76.5, 27.8, ['kʰ']], ['A language with a long name', 77.6, 27.8, ['cʰ']]];
	const { marks, regions } = outcomeMarks(
		places.map(([name, long, lat, has], i) => ({ id: `${i}`, long, lat, language: [`${i}`, name, '', long, lat, 100 * i, 0, 0], has, group: KINDS[has[0]], fill: `--a${1 + KINDS[has[0]]}`, ink: `--t${1 + KINDS[has[0]]}` })),
		({ ink }) => ink
	);
	assert.deepEqual(marks.map(({ text }) => text), ['A', 'B kʰ ~ cʰ', 'C', 'A language with a lo… cʰ']);
	assert.deepEqual(marks.map(({ quiet }) => quiet), [true, false, true, false], 'the names with nothing to say come last');
	assert.deepEqual(marks[3].parts, ['A language with a lo… ', 'cʰ', '']);
	assert.deepEqual(regions.map(({ text, ink }) => [text, ink]), [['kʰ', '--t1']]);
	assert.ok(regions[0].size > 13 && regions[0].size <= 34);
});
