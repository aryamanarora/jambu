import assert from 'node:assert/strict';
import test from 'node:test';
import { alignmentGrid } from '../src/lib/alignmentGrid.ts';
import { countListFilters, resultRange } from '../src/lib/listFilters.ts';
import { isUntaggedLoan } from '../src/lib/loans.ts';
import { referenceProgress, unetymologisedPercent } from '../src/lib/referenceStatus.ts';

test('alignment preserves sparse ancestor columns and insertion order without changing input', () => {
	const segments = [-1, 2, -1, 9, 8, -1].map((etymonIdx, i) => Object.freeze({ etymonIdx, reflexSeg: String(i) }));
	Object.freeze(segments);
	const { cells, lead } = alignmentGrid(segments, [2, 5, 8]);
	assert.deepEqual(lead, [segments[0]]);
	assert.deepEqual(cells, [
		{ main: segments[1], post: [segments[2], segments[3]] },
		{ main: null, post: [] },
		{ main: segments[4], post: [segments[5]] }
	]);
});

test('alignment supports dense entry columns, losses and empty ancestors', () => {
	const loss = { etymonIdx: 0, reflexSeg: '', change: 'loss' };
	assert.deepEqual(alignmentGrid([loss], [0]), { cells: [{ main: loss, post: [] }], lead: [] });
	assert.deepEqual(alignmentGrid([loss], []), { cells: [], lead: [loss] });
});

test('filter counts follow the controls available in each list mode', () => {
	const params = { form: 'a', source: 'CDIAL', origin_lang: 'hin', rootsOnly: true, dialect: 'x', notes: 'note' };
	assert.equal(countListFilters(params, 'entries'), 4);
	assert.equal(countListFilters(params, 'entries', false), 3);
	assert.equal(countListFilters(params, 'forms'), 5);
	assert.equal(countListFilters({}, 'forms'), 0);
});

test('result labels handle empty results and partial final pages', () => {
	assert.equal(resultRange(0, 1, 0, 50, 'forms'), '0–0 of 0 forms');
	assert.equal(resultRange(53, 2, 3, 50, 'entries'), '51–53 of 53 entries');
});

test('source progress and percentages share unknown and empty states', () => {
	assert.deepEqual(['Yes', 'Partial', 'No', null].map(referenceProgress), ['ok', 'warn', 'bad', 'bad']);
	const notes = {
		ok: ['Yes; complete printed dictionary', 'Whole dictionary, PDF pp. 17--2205', 'The whole file: 7,955 records', 'All 2,768 indexed records', 'Complete glossary', 'Full'],
		warn: ['Partial: the cited Gutob reflexes', 'Word list only, pp. 267--269', 'Appendix C, pp. 101--120', '1,512 articles'],
		bad: ['No; cited indirectly', 'Not ingested. Cited by others', 'Auxiliary bibliography only', 'Reported authority only', ' ']
	};
	for (const [colour, texts] of Object.entries(notes))
		for (const text of texts) assert.equal(referenceProgress(text), colour, text);
	assert.equal(unetymologisedPercent(0, 0), '—');
	assert.equal(unetymologisedPercent(3, 1), '33.3%');
});

test('a borrowed word is marked unless its own tags already call it a loan', () => {
	const borrowed = (tags) => isUntaggedLoan({ relation: 'borrowed', tags });
	assert.deepEqual([null, '', 'noun uncertain', 'loan-source'].map(borrowed), [true, true, true, true]);
	assert.deepEqual(['noun loanword', 'loan:Arabic m', 'borrowing', 'borrowed:hin'].map(borrowed), [
		false, false, false, false
	]);
	for (const relation of ['reflex', 'variant', 'unlinked', '', null])
		assert.equal(isUntaggedLoan({ relation, tags: null }), false);
});
