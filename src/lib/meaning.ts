/**
 * meaning.ts — what the page of a meaning shows: the word of each language for it, and the older
 * words that these come from. scripts/meaning_words.py chooses them.
 */

/** An older word that words for this meaning come from. */
export interface Origin {
	/** public id of its entry; '' if it has none */
	id: string;
	word: string;
	/** id of its language */
	language: string;
	gloss: string;
	/** how many languages of today have a word from it */
	languages: number;
	/** the entry has no headword, and `word` is the first of the words that it lists */
	group: boolean;
}

export interface MeaningLanguage {
	id: string;
	name: string;
	clade: string;
	long: number | null;
	lat: number | null;
	/** no longer spoken, or reconstructed */
	old: boolean;
	/** how many words Jambu has of it */
	words: number;
}

export interface OtherWord {
	word: string;
	origin: number;
	loan: boolean;
}
export interface MeaningWord extends OtherWord {
	language: MeaningLanguage;
	/** how its origin is known; -1 in `origin` means that it is not */
	known: 'no' | 'linked' | 'guessed';
	/** the language that gave a loan, if that is not the language of the origin; '?' if nobody says */
	giver: string;
	others: OtherWord[];
}

export interface Meaning {
	id: number;
	name: string;
	topic: string;
	definition: string;
	/** how many words of all languages Jambu has for it */
	forms: number;
	/** the most widespread first */
	origins: Origin[];
	/** one for each language, in the usual order of languages */
	words: MeaningWord[];
}

/** The same with everything that repeats written once: a page holds it as one short string. */
export type PackedMeaning = Omit<Meaning, 'origins' | 'words'> & { packed: string };

export type LanguageRow = [id: string, name: string, clade: string, long: number | null, lat: number | null, old: 0 | 1, words: number];
type OtherRow = [word: string, origin: number, loan: 0 | 1];
/** As scripts/meaning_words.py writes them. */
export type OriginRow = [id: string, word: string, language: string, gloss: string, languages: number, group?: 1];
export type WordRow = [language: string, word: string, origin: number, known: 0 | 1 | 2, loan: 0 | 1, giver: string, ...others: OtherRow[]];
export interface PackedWords {
	origins: OriginRow[];
	words: WordRow[];
	languages: LanguageRow[];
}

const KNOWN = ['no', 'linked', 'guessed'] as const;
const otherWord = ([word, origin, loan]: OtherRow): OtherWord => ({ word, origin, loan: !!loan });

export function unpackMeaning({ packed, ...rest }: PackedMeaning): Meaning {
	const { origins, words, languages }: PackedWords = JSON.parse(packed);
	const byId = new Map(
		languages.map(([id, name, clade, long, lat, old, words]): [string, MeaningLanguage] => [
			id,
			{ id, name, clade, long, lat, old: !!old, words }
		])
	);
	return {
		...rest,
		origins: origins.map(([id, word, language, gloss, languages, group]) => ({ id, word, language, gloss, languages, group: !!group })),
		words: words.map(([language, word, origin, known, loan, giver, ...others]) => ({
			language: byId.get(language)!,
			word,
			origin,
			loan: !!loan,
			known: KNOWN[known],
			giver,
			others: others.map(otherWord)
		}))
	};
}

/** A row of the list of all meanings. */
export type MeaningRow = [id: number, name: string, topic: number, category: string, languages: number, words: number];
export interface MeaningList {
	topics: string[];
	meanings: MeaningRow[];
}
/** For each loose spelling (spelling.ts) of a word: the meanings that it expresses, and in how many
 *  languages, one after the other. */
export type MeaningsBySpelling = Record<string, number[]>;
/** They are kept in one file for each beginning of a spelling. */
export const spellingStart = (spelling: string): string => spelling.replaceAll(' ', '').slice(0, 2);
