import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Which words count as derivatives is tested in tests/siteDatabase.test.mjs.
const entrySource = readFileSync(new URL('../src/routes/entries/[entry]/+page.svelte', import.meta.url), 'utf8');

test('the displayed language count includes derivative-only search results', () => {
	const expression = entrySource.match(/const langCount = \$derived\(([^\n]+)\);/);
	assert.ok(expression, 'production language count must exist');
	// Evaluate that exact pure reactive expression with its two input lists. This catches
	// accidentally reverting to filteredReflexes while avoiding a synthetic Svelte harness.
	const count = new Function('shownForms', 'filteredReflexes', `return (${expression[1]});`);
	const form = (language_id) => ({ lemma: { language_id } });
	assert.equal(count([form('Pothwari'), form('Pothwari')], []), 1);
	assert.equal(count([form('Hindi'), form('Pothwari'), form('Punjabi')], [form('Hindi')]), 3);
	assert.equal(count([], []), 0);
});
