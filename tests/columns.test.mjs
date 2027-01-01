/** JSON that stands by columns (src/lib/columns.ts) gives back exactly what went in. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { fromColumns, toColumns } from '../src/lib/columns.ts';

const there = (value) => JSON.parse(JSON.stringify(toColumns(value)));
const back = (value) => fromColumns(there(value));

test('everything comes back as it was', () => {
	const hindi = { id: 'H', name: 'Hindi', lat: 27.5 };
	for (const value of [
		null,
		0,
		'a',
		true,
		[],
		{},
		[[]],
		[[], [1], [], [1, 2]],
		[null, null],
		[1, 2, 2, 2, 3],
		['a', 'a', 'a', null, 'b'],
		[true, false, null],
		[{ a: 1 }, { b: 2 }, {}, { a: null }],
		[{ a: 1 }, null, { a: 1 }],
		[1, 'one', { one: 1 }, [1]],
		new Map(),
		new Map([['x', { texts: [] }], ['y', { texts: [{ id: 'rv', from: -1500 }] }]]),
		[{ language: hindi, word: 'ghar', sources: [{ id: 'CDIAL' }] }, { language: hindi, word: 'ghoṛā', sources: [] }, { language: hindi, word: 'ghar' }],
		{ words: [{ changes: [{ from: 'g', to: 'gʱ' }, { from: 'a', to: '' }] }, { changes: [] }] }
	])
		assert.deepEqual(back(value), value);
});

test('a field without a value is left out, and null stays null', () => {
	assert.deepEqual(back([{ a: undefined, b: null }, { a: 1, b: undefined }]), [{ b: null }, { a: 1 }]);
	assert.deepEqual(Object.keys(back({ a: undefined, b: 1 })), ['b']);
});

test('places of any size survive', () => {
	// 60,000 different texts, each twice: their places pass the characters that cannot stand alone
	const many = Array.from({ length: 60000 }, (_, i) => `w${i}`);
	assert.deepEqual(back([...many, ...many]), [...many, ...many]);
	const lists = [Array.from({ length: 60000 }, () => 7), [1]];
	assert.deepEqual(back(lists), lists);
});

test('what repeats stands there once', () => {
	const source = { id: 'CDIAL', short: 'Turner 1962–1966' };
	const text = JSON.stringify(there(Array.from({ length: 50 }, (_, i) => ({ id: i, source }))));
	assert.equal(text.split('Turner').length, 2);
});
