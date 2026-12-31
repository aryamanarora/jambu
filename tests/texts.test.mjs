import assert from 'node:assert/strict';
import test from 'node:test';
import { isEarlier, kindGroup, KIND_GROUPS, kindOf, namesLike, yearLabel, yearMarks, yearsText } from '../src/lib/texts.ts';

const years = (from, to = from, circa = 0) => ({ from, to, circa });

test('dates are written as one says them', () => {
	const written = [
		[years(1540, 1541), '1540–1541'],
		[years(1574, 1574, 1), 'c. 1574'],
		[years(1501, 1600), '16th century'],
		[years(1401, 1600), '15th–16th century'],
		[years(1701, 1750), '1701–1750'],
		[years(101, 200), '2nd century CE'],
		[years(10, 40, 1), 'c. 10–40 CE'],
		[years(801, 1200), '9th–12th century'],
		[years(-1500, -1000), '1500–1000 BCE'],
		[years(-254, -237), '254–237 BCE'],
		[years(-800, -501), '8th–6th century BCE'],
		[years(-1000, -1000, 1), 'c. 1000 BCE'],
		[years(-400, 300), '4th century BCE – 3rd century CE'],
		[years(-50, 20), '50 BCE – 20 CE'],
		[years(1001, 1100), '11th century'],
		[years(1201, 1300), '13th century'],
		[years(null, null), '']
	];
	for (const [range, text] of written) assert.equal(yearsText(range), text);
	assert.equal(yearsText(years(-400, 300), 'c.'), '4th c. BCE – 3rd c. CE');
	assert.deepEqual([-500, 1, 900, 1200].map(yearLabel), ['500 BCE', '1 CE', '900 CE', '1200']);
});

test('the text that was surely there first is the earlier one', () => {
	assert.ok(isEarlier(years(-1500, -1000), years(-1200, -900)));
	assert.ok(isEarlier(years(1200, 1500), years(1400, 1500)), 'of two with the same last year, the one that may be older');
	assert.ok(isEarlier(years(1800), years(null, null)));
	assert.ok(!isEarlier(years(null, null), years(1800)));
	assert.ok(!isEarlier(years(1540, 1541), years(1540, 1541)));
});

test('an axis has round years that are far enough from each other, and no year 0', () => {
	assert.deepEqual(yearMarks(-1500, 1900, 620), [-1500, -1000, -500, 1, 500, 1000, 1500]);
	assert.deepEqual(yearMarks(1390, 1600, 320), [1400, 1450, 1500, 1550, 1600]);
	for (const [from, to, width] of [[-1500, 1900, 860], [1390, 1600, 200], [-410, -90, 250], [1500, 1700, 500]]) {
		const marks = yearMarks(from, to, width);
		assert.ok(marks.length > 1, `${from} to ${to}`);
		for (let i = 1; i < marks.length; i++) assert.ok(((marks[i] - marks[i - 1]) / (to - from)) * width >= 60);
	}
});

test('a title is found however it is typed', () => {
	const titles = ['R̥gveda', 'Abhijñānaśākuntala', 'Mahābhārata', "Sūrdās's verse in the Ādi Granth", 'Mr̥cchakaṭika', 'Āyāraṅga', 'Śrīkṛṣṇakīrttana'];
	const found = (typed) => titles.filter(namesLike(typed));
	assert.deepEqual(found('rigveda'), ['R̥gveda']);
	assert.deepEqual(found('Rgveda'), ['R̥gveda']);
	assert.deepEqual(found('shakuntala'), ['Abhijñānaśākuntala']);
	assert.deepEqual(found('mahabharat'), ['Mahābhārata']);
	assert.deepEqual(found('soordas'), ["Sūrdās's verse in the Ādi Granth"]);
	assert.deepEqual(found('granth'), ["Sūrdās's verse in the Ādi Granth"]);
	assert.deepEqual(found('mricchakatika'), ['Mr̥cchakaṭika']);
	assert.deepEqual(found('krishnakirtana'), ['Śrīkṛṣṇakīrttana']);
	for (const typed of ['r', 'rg', 'ri']) assert.deepEqual(found(typed), ['R̥gveda'], 'a letter or two only at the start of a word');
	assert.deepEqual(found('xyz'), []);
});

test('a kind is only named where the title does not say it', () => {
	assert.equal(kindOf({ kind: 'text', title: 'Padmāvat' }), '');
	assert.equal(kindOf({ kind: 'inscription', title: 'Kaśeḷī copper-plate inscription' }), '');
	assert.equal(kindOf({ kind: 'inscription', title: 'Sigiri graffiti' }), 'inscription');
	assert.equal(kindOf({ kind: 'lexicon', title: 'Deśīnāmamālā' }), 'dictionary');
	assert.ok(KIND_GROUPS.includes(kindGroup('grammar')) && KIND_GROUPS.includes(kindGroup('something new')));
});
