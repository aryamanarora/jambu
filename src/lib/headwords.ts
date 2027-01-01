/**
 * headwords.ts — the list of all headwords: the old words of the dictionaries, and later ones for which
 * no older word is known, each with the languages that have words from it. src/lib/server/headwords.ts
 * packs them while the site is built, in the order of a dictionary. The page reads them as a whole, so
 * that its search needs no database.
 */
import { glossKey, letterOf } from './language.ts';

/** The language of the headwords of Turner's dictionary, Sanskrit words and reconstructed ones. */
export const OLD_INDO_ARYAN = 'Indo-Aryan';

/** Where a Sanskrit word is first found, and what is known of the others. Words of today can share an
 *  entry although no old form of theirs is known. One of them stands at its head then. */
export const EARLIEST = [
	'Rigveda',
	'Later Vedic texts',
	'Epic and classical texts',
	'Medieval texts',
	'Only in old lexica',
	'No text cited',
	'Reconstructed',
	'No old form known'
];
export const NO_OLD_FORM = EARLIEST.length - 1;

export interface HeadwordLanguage {
	id: string;
	name: string;
	/** how many headwords it has */
	words: number;
}
export interface Headword {
	/** its public id */
	id: string;
	word: string;
	gloss: string;
	/** Its dictionary gives no meaning, and this is the commonest one of the words from it. */
	guessed: boolean;
	/** place in the list of languages */
	language: number;
	/** place in EARLIEST */
	earliest: number;
	/** it is not formed from another headword */
	root: boolean;
	/** it is compared with a word of another family */
	compared: boolean;
	/** in how many other languages it lives on */
	count: number;
	/** which ones, as places in the list of those languages */
	heirs: number[];
	/** under which it stands */
	letter: string;
}

/** The small part, which is written into the page. */
export interface HeadwordsPage {
	total: number;
	/** those with the most headwords first */
	languages: HeadwordLanguage[];
	/** how many headwords there are of each of EARLIEST */
	earliest: number[];
	/** the first letters, in the order of the list */
	letters: string[];
	/** the first block of the list */
	first: Headword[];
}

/** The headwords as columns, in the order of a dictionary. */
export interface PackedHeadwords {
	/** a line for each headword */
	words: string;
	glosses: string;
	ids: string;
	language: number[];
	earliest: number[];
	/** 1 for a word that is not formed from another, 2 for one that is compared, 4 for a guessed meaning, or
	 *  the sum of these */
	marks: number[];
	/** the ids of the languages in which they live on, those with the most of them first */
	below: string[];
	/** the places in that list, each as the step from the one before */
	heirs: number[][];
	/** how many of them stand under each letter */
	letters: [letter: string, words: number][];
}
export interface Headwords {
	words: Headword[];
	/** the ids of the languages in which they live on */
	below: string[];
}

export function unpackHeadwords(packed: PackedHeadwords): Headwords {
	const [glosses, ids] = [packed.glosses, packed.ids].map((text) => text.split('\n'));
	const letters = packed.letters.flatMap(([letter, count]) => Array<string>(count).fill(letter));
	const words = packed.words.split('\n').map((word, i): Headword => {
		let place = -1;
		const heirs = packed.heirs[i].map((step) => (place += step));
		const mark = packed.marks[i];
		return {
			id: ids[i],
			word,
			gloss: glosses[i],
			guessed: (mark & 4) > 0,
			language: packed.language[i],
			earliest: packed.earliest[i],
			root: (mark & 1) > 0,
			compared: (mark & 2) > 0,
			count: heirs.length,
			heirs,
			letter: letters[i]
		};
	});
	return { words, below: packed.below };
}

export type HeadwordOrder = 'languages' | 'word' | 'meaning' | 'age';

/** Headwords from the order of the dictionary in another one: the most widespread first, by their
 *  meanings, or the oldest first. */
export function ordered(words: Headword[], order: HeadwordOrder): Headword[] {
	if (order === 'word') return words;
	if (order === 'languages') return [...words].sort((a, b) => b.count - a.count);
	if (order === 'age') return [...words].sort((a, b) => a.earliest - b.earliest || b.count - a.count);
	const LAST = '\uffff';
	const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
	return words
		.map((word) => {
			const key = glossKey(word.gloss) || LAST;
			return { key, letter: letterOf(key), word };
		})
		.sort((a, b) => compare(a.letter, b.letter) || compare(a.key, b.key) || b.word.count - a.word.count)
		.map(({ word, letter }) => (word.letter === letter ? word : { ...word, letter }));
}
