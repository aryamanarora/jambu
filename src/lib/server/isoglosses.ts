/**
 * server/isoglosses.ts — BUILD-TIME comparison of all languages with each other by the old words that their
 * everyday words come from, one packed file for the page of the isoglosses. src/lib/isoglosses.ts says how
 * the languages are compared. Those of a family are also compared by their sound laws, in scripts/build_laws.mjs.
 */
import { deflateRawSync } from 'node:zlib';
import { compareWords, EVERYDAY_WORDS, packComparison } from '$lib/isoglosses';
import { once } from './db';
import { comparedByWords, everydayMeanings } from './meanings';

/** For /isoglosses/everyday.bin. */
export const comparisonFile = (name: string): Buffer | null =>
	name !== EVERYDAY_WORDS
		? null
		: once('isoglosses', () => deflateRawSync(JSON.stringify(packComparison(compareWords(everydayMeanings(), comparedByWords()))), { level: 9 }));
