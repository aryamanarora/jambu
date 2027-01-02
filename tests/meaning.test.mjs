/** The list of the words of all languages on the page of a meaning. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { byBranch, ofLargest } from '../src/lib/meaning.ts';

const word = (name, clade, origin, words = 1, old = false) => ({ language: { id: name, name, clade, old, words }, origin });
const names = (words) => words.map(({ language }) => language.name);

test('the words stand by branches, the old languages first, and in each the commonest origin first', () => {
	const words = [
		word('Tamil', 'S. Dravidian I', 1),
		word('Nepali', 'E. Pahari', -1), // not known where it comes from
		word('Pali', 'MIA', 0, 1, true),
		word('Kumaoni', 'C. Pahari', 2),
		word('Garhwali', 'C. Pahari', 0),
		word('Dogri', 'W. Pahari', 0),
		word('Garo', 'a family that is not listed', 3)
	];
	assert.deepEqual(
		byBranch(words).map(({ title, words }) => [title, ...names(words)]),
		[
			['Old languages', 'Pali'],
			['Pahari', 'Dogri', 'Garhwali', 'Kumaoni', 'Nepali'],
			['South Dravidian I', 'Tamil'],
			['Other families', 'Garo']
		]
	);
	assert.deepEqual(byBranch([]), []);
});

test('a closed branch names its largest languages', () => {
	const words = [word('Kholosi', 'Sindhic', 0, 300), word('Sindhi', 'Sindhic', 0, 9000), word('Kutchi', 'Sindhic', 0, 2000)];
	assert.deepEqual(names(ofLargest(words, 2)), ['Sindhi', 'Kutchi']);
	assert.deepEqual(names(words), ['Kholosi', 'Sindhi', 'Kutchi'], 'which leaves the order of the list as it is');
});
