/**
 * server/isoglosses.ts — BUILD-TIME comparison of all languages with each other, by what became of the old
 * sounds in them and by the old words that their everyday words come from. The page of the isoglosses
 * fetches each comparison as one packed file. src/lib/isoglosses.ts says how the languages are compared.
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { compareSounds, compareWords, EVERYDAY_WORDS, OLD_LANGUAGES, packComparison, type Comparison } from '$lib/isoglosses';
import { unpackLexicon } from '$lib/language';
import { once } from './db';
import { headwordMeanings } from './headwords';
import { heirsWithSounds, languageWords, timeOf } from './languages';
import { comparedByWords, everydayMeanings } from './meanings';

export const comparisonNames = [EVERYDAY_WORDS, ...OLD_LANGUAGES.filter(({ sounds }) => sounds).map(({ id }) => id)];

/** Without what is in brackets and all that follows: a whole gloss can be as long as a page. */
const firstMeaning = (gloss: string): string =>
	(gloss.replace(/\([^()]*\)|\[[^[\]]*\]/g, '').split(/[,;:]/).map((part) => part.replace(/^[\s*]+|\s+$/g, '')).find(Boolean) ?? '').slice(0, 60);

function comparisonBySounds(old: string): Comparison {
	const languages = heirsWithSounds(old).map((id) => {
		const { words } = unpackLexicon(JSON.parse(inflateRawSync(languageWords(id)!).toString()));
		return { id, living: !timeOf(id), words: words.filter(({ sounds }) => sounds) };
	});
	return compareSounds(languages, (id) => firstMeaning(headwordMeanings().get(id) ?? ''));
}

/** For /isoglosses/….bin. */
export function comparisonFile(name: string): Buffer | null {
	if (!comparisonNames.includes(name)) return null;
	return once(`isoglosses ${name}`, () => {
		const comparison = name === EVERYDAY_WORDS ? compareWords(everydayMeanings(), comparedByWords()) : comparisonBySounds(name);
		return deflateRawSync(JSON.stringify(packComparison(comparison)), { level: 9 });
	});
}
