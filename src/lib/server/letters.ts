/**
 * server/letters.ts — BUILD-TIME count of the words of each language that have a letter, with a few
 * everyday words for each letter, for the page of the transcription.
 */
import { deflateRawSync } from 'node:zlib';
import { lettersIn, type LetterCounts, type LetterExample } from '$lib/transcription';
import { getDb, once } from './db';
import { languages } from './languages';
import { usualWords } from './meanings';

/** A share of fewer words says little. */
const LEAST_WORDS = 50;
/** The examples are from languages with more of them, in which the letter is not a slip. */
const ENOUGH_WORDS = 200;
const ENOUGH_WITH_IT = 5;
const EXAMPLES = 8;
/** One word without anything else. */
const PLAIN = /^[\p{Ll}\p{Lo}\p{M}\p{Lm}]{2,14}$/u;

type Word = { word: string; meaning: string };
/** The everyday words of a language by the letters in them. */
function everydayWords(language: string): Map<string, Word[]> {
	const found = new Map<string, Word[]>();
	for (const one of usualWords().get(language) ?? []) {
		if (PLAIN.test(one.word)) for (const letter of lettersIn(one.word)) (found.get(letter) ?? found.set(letter, []).get(letter)!).push(one);
	}
	return found;
}

function countLetters(): LetterCounts {
	const size = new Map<number, number>();
	const letters = new Map<string, Map<number, number>>();
	const rows = getDb().prepare('SELECT lang_rid, word FROM lem WHERE word IS NOT NULL').raw();
	for (const [language, word] of rows.iterate() as IterableIterator<[number, string]>) {
		const found = lettersIn(word);
		if (found.size) size.set(language, (size.get(language) ?? 0) + 1); // the others are in another script
		for (const letter of found) {
			const counts = letters.get(letter) ?? letters.set(letter, new Map()).get(letter)!;
			counts.set(language, (counts.get(language) ?? 0) + 1);
		}
	}
	const listed = [...size].filter(([, words]) => words >= LEAST_WORDS).map(([rid, words]) => ({ rid, words, ...languages().get(rid)! }));
	const wordsOf = listed.map(({ id }) => everydayWords(id));

	/** From the languages where the letter is most frequent, one of each group of languages first. */
	function examplesOf(letter: string, counts: [language: number, words: number][]): LetterExample[] {
		const often = counts
			.filter(([language, words]) => listed[language].words >= ENOUGH_WORDS && words >= ENOUGH_WITH_IT && wordsOf[language].has(letter))
			.sort((a, b) => b[1] / listed[b[0]].words - a[1] / listed[a[0]].words)
			.map(([language]) => language);
		const firstOfGroup = new Map([...often].reverse().map((language) => [listed[language].clade, language]));
		const isFirst = (language: number) => firstOfGroup.get(listed[language].clade) === language;
		const used = new Set<string>();
		return [...often.filter(isFirst), ...often.filter((language) => !isFirst(language))].slice(0, EXAMPLES).map((language) => {
			const words = wordsOf[language].get(letter)!;
			const { word, meaning } = words.find((one) => !used.has(one.meaning)) ?? words[0];
			used.add(meaning);
			return [language, word, meaning];
		});
	}
	const placeOf = new Map(listed.map(({ rid }, place) => [rid, place]));
	return {
		languages: listed.map(({ id, words }) => [id, words]),
		letters: Object.fromEntries(
			[...letters].map(([letter, inLanguages]) => {
				const counts = [...inLanguages].flatMap(([rid, words]): [number, number][] => (placeOf.has(rid) ? [[placeOf.get(rid)!, words]] : []));
				return [letter, { counts, examples: examplesOf(letter, counts) }];
			})
		)
	};
}

/** For /transcription/letters.bin. */
export const letterFile = (): Buffer => once('letters', () => deflateRawSync(JSON.stringify(countLetters()), { level: 9 }));
