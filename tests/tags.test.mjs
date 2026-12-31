import assert from 'node:assert/strict';
import test from 'node:test';

// What vite.config.ts builds into the site.
globalThis.__JAMBU_TAGS__ = {
	m: ['gender', 'masculine'],
	'Pashto-noun-class-3': ['grammatical', 'Pashto noun class 3 (Raverty 1867)'],
	RV: ['source', 'Ṛgveda'],
	Epic: ['era', 'Epic period']
};
const { tagCategory, tagLabel } = await import('../src/lib/tags.ts');
const shown = (tag) => [tagCategory(tag), tagLabel(tag)];

test('tags are shown with the name and in the group that the data gives them', () => {
	for (const [tag, listed] of Object.entries(globalThis.__JAMBU_TAGS__)) assert.deepEqual(shown(tag), listed);
});

test('a tag that the data does not list is an attestation source, shown as it is', () => {
	assert.deepEqual(shown('KātyŚr'), ['source', 'KātyŚr']);
	assert.deepEqual(shown('constructor'), ['source', 'constructor']);
	assert.deepEqual(shown('loan:Persian'), ['source', 'loan:Persian']);
});

test('families of tags need no row in the list', () => {
	assert.deepEqual(shown('dialect:Phal:biori:Upper%20Biori'), ['dialect', 'Upper Biori']);
	assert.deepEqual(shown('dialect:Phal:x:100%'), ['dialect', '100%']);
	assert.deepEqual(shown('ext:kk'), ['grammatical', 'ext:kk']);
	assert.deepEqual(shown('morpheme:extension'), ['grammatical', 'morpheme:extension']);
});
