import assert from 'node:assert/strict';
import test from 'node:test';
import { apartFrom } from '../src/lib/sourceNames.ts';

const apart = (...sources) => sources.map((one) => apartFrom(sources.filter((other) => other !== one), one));
const source = (title, language = '') => ({ title, language });

test('sources of one name are told apart by their titles', () => {
	assert.deepEqual(apart(source('Linguistic Survey of India: Bihar'), source('Linguistic Survey of India: Tamil Nadu', 'Saurashtra')), ['Bihar', 'Tamil Nadu']);
	assert.deepEqual(apart(source('The Koch of Bangladesh: a survey', 'Koch'), source('The Hajong of Bangladesh: a survey', 'Hajong')), [
		'The Koch of Bangladesh',
		'The Hajong of Bangladesh'
	]);
});

test('and by their languages where several have the same title', () => {
	const book = 'The Languages of the Northern Himalayas: Being Studies in the Grammar of Himalayan Dialects';
	assert.deepEqual(apart(source(book, 'Kotguru'), source(book, 'Poguli'), source('Sansi glossaries', 'Sansi')), ['Kotguru', 'Poguli', 'Sansi glossaries']);
});
