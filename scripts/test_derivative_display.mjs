import assert from 'node:assert/strict';
import test from 'node:test';
import { byLanguage, familyFrom } from '../src/lib/family.ts';

// Which words count as derivatives is tested in tests/siteDatabase.test.mjs.
test('the displayed language count includes languages that only have a compound or derivative', () => {
	const form = (id) => {
		const language = { id, name: id, order: 1, map_marker: '' };
		return { lemma: { id, word: 'x', gloss: '', tags: '', relation: 'reflex', language_id: id, language }, derivation: null, concepts: [], segs: [] };
	};
	const built = (id) => ({ ...form(id), derivation: 'component' });
	// the number of languages in the head of a word's page, and the lists below it
	const count = (reflexes, derivatives) => byLanguage(familyFrom('', { etymon: [], reflexes, derivatives })).length;
	assert.equal(count([], [built('Pothwari'), built('Pothwari')]), 1);
	assert.equal(count([form('Hindi')], [built('Hindi'), built('Pothwari'), built('Punjabi')]), 3);
	assert.equal(count([], []), 0);
});
