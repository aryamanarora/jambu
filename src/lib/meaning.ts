/**
 * meaning.ts — what the page of a meaning shows: the word of each language for it, and the older
 * words that these come from. scripts/meaning_words.py chooses them. And how the meaning changed,
 * which scripts/meaning_changes.py finds out, and since when its words are written down, from
 * scripts/meaning_times.py.
 */

import { BRANCHES, branchOf } from './branches.ts';

/** Meanings are named in capitals in the data, such as TASTE (SOMETHING) or MONDAY. */
export const meaningName = (name: string): string =>
	name.toLowerCase().replace(PROPER, (words) => words.replace(/\b[a-z]/g, (letter) => letter.toUpperCase()));
const PROPER =
	/\b(i|(mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|june|july|august|(sept|nov|dec)ember|october|christmas|buddha|orion|ursa major|jew|han chinese|americas)\b/g;

/** The first of the meanings in a gloss, without what stands in brackets: a whole one can be as long as a page. */
export const firstMeaning = (gloss: string): string =>
	(gloss.replace(/\([^()]*\)|\[[^[\]]*\]/g, '').split(/[,;:]/).map((part) => part.replace(/^[\s*]+|\s+$/g, '')).find(Boolean) ?? '').slice(0, 60);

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

/** An old word whose meaning changed. */
export interface ChangedWord {
	/** public id of its entry */
	id: string;
	word: string;
	gloss: string;
	/** the words of today that have the new meaning, those of the largest languages first */
	now: { language: string; name: string; word: string }[];
}

/** A meaning that turned into the one of the page, or one that it turned into. */
export interface MeaningChange {
	/** the number of the other meaning; 0 if it is not in the list */
	id: number;
	name: string;
	/** in how many languages of today */
	languages: number;
	/** those of the most languages first */
	words: ChangedWord[];
}

/** A word with this meaning, and the earliest text that a dictionary cites it from. */
export interface DatedWord {
	language: string;
	/** of the language */
	name: string;
	word: string;
	/** public id */
	id: string;
	text: string;
	/** the years in which the text can have been written, negative before our era */
	from: number;
	to: number;
}
/** An old word with the first dated word of each language that comes from it, the earliest of them first. */
export interface DatedOrigin {
	/** its place in the list of origins; -1 if no language has it on the map */
	origin: number;
	/** public id of its entry; '' if it has none */
	id: string;
	word: string;
	gloss: string;
	words: DatedWord[];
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
	/** what its words used to mean, the most widespread changes first */
	before: MeaningChange[];
	/** what its old words mean now */
	after: MeaningChange[];
	/** since when its words are written down, by origin, the most important first */
	times: DatedOrigin[];
}

export type LanguageRow = [id: string, name: string, clade: string, long: number | null, lat: number | null, old: 0 | 1, words: number];
type OtherRow = [word: string, origin: number, loan: 0 | 1];
/** As scripts/meaning_words.py writes them. */
export type OriginRow = [id: string, word: string, language: string, gloss: string, languages: number, group?: 1];
export type WordRow = [language: string, word: string, origin: number, known: 0 | 1 | 2, loan: 0 | 1, giver: string, ...others: OtherRow[]];
export type ChangeRow = [
	id: number,
	name: string,
	languages: number,
	words: [id: string, word: string, gloss: string, now: [language: string, word: string][]][]
];
/** As scripts/meaning_times.py writes it. */
export type TimeRow = [
	origin: number,
	id: string,
	word: string,
	gloss: string,
	words: [language: string, word: string, id: string, text: string, from: number, to: number][]
];
export interface PackedWords {
	origins: OriginRow[];
	words: WordRow[];
	languages: LanguageRow[];
	before: ChangeRow[];
	after: ChangeRow[];
	times: TimeRow[];
	/** names of the languages that only the changes and the dated words have */
	others: [id: string, name: string][];
}
/** A meaning with everything that repeats written once, as its page fetches it. */
export type PackedMeaning = Omit<Meaning, keyof PackedWords> & PackedWords;

const KNOWN = ['no', 'linked', 'guessed'] as const;
const otherWord = ([word, origin, loan]: OtherRow): OtherWord => ({ word, origin, loan: !!loan });

export function unpackMeaning({ origins, words, languages, before, after, times, others, ...rest }: PackedMeaning): Meaning {
	const byId = new Map(
		languages.map(([id, name, clade, long, lat, old, words]): [string, MeaningLanguage] => [
			id,
			{ id, name, clade, long, lat, old: !!old, words }
		])
	);
	const names = new Map([...languages.map(([id, name]): [string, string] => [id, name]), ...others]);
	const change = ([id, name, languages, words]: ChangeRow): MeaningChange => ({
		id,
		name,
		languages,
		words: words.map(([id, word, gloss, now]) => ({
			id,
			word,
			gloss,
			now: now.map(([language, word]) => ({ language, name: names.get(language)!, word }))
		}))
	});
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
		})),
		before: before.map(change),
		after: after.map(change),
		times: times.map(([origin, id, word, gloss, words]) => ({
			origin,
			id,
			word,
			gloss,
			words: words.map(([language, word, id, text, from, to]) => ({ language, name: names.get(language)!, word, id, text, from, to }))
		}))
	};
}

/** The old languages, and then those of today by their branches. In each the words of the most widespread
 *  origin come first. */
export function byBranch(words: MeaningWord[]): { title: string; words: MeaningWord[] }[] {
	const place = ({ origin }: MeaningWord) => (origin < 0 ? 1e6 : origin);
	const living = words.filter(({ language }) => !language.old);
	return [
		{ title: 'Old languages', words: words.filter(({ language }) => language.old) },
		...BRANCHES.map(({ name: title }, i) => ({ title, words: living.filter(({ language }) => branchOf(language.clade) === i) }))
	]
		.filter(({ words }) => words.length)
		.map(({ title, words }) => ({
			title,
			words: words.sort((a, b) => place(a) - place(b) || a.language.name.localeCompare(b.language.name))
		}));
}

/** The words of the largest languages, for a line that has no room for all of them. */
export const ofLargest = (words: MeaningWord[], n: number): MeaningWord[] =>
	[...words].sort((a, b) => b.language.words - a.language.words).slice(0, n);

/** What a change looks like to the two functions below: old words, each with the id of its entry first. */
type OldWords = { words: { id: string }[] };

/** The change that an old word went through. An address names a change by one of its old words, as
 *  the numbers of old meanings are not lasting: which one is listed depends on the data. */
export const changeOf = <C extends OldWords>(changes: C[], word: string): C | undefined =>
	changes.find(({ words }) => words[0].id === word) ?? changes.find(({ words }) => words.some(({ id }) => id === word));

/** The old word to name a change by: the first that leads back to it. */
export const changeKey = <C extends OldWords>(changes: C[], change: C): string =>
	(change.words.find(({ id }) => changeOf(changes, id) === change) ?? change.words[0]).id;

/** A row of the list of all meanings. */
export type MeaningRow = [id: number, name: string, topic: number, category: string, languages: number, words: number];
export interface MeaningList {
	topics: string[];
	meanings: MeaningRow[];
}
/** A row of the list of all changes of meaning; `was` names it on the page of the new meaning. */
export type ChangeListRow = [old: string, id: number, name: string, topic: number, languages: number, was: string];
export interface ChangeList {
	topics: string[];
	changes: ChangeListRow[];
}
/** For each loose spelling (spelling.ts) of a word: the meanings that it expresses, and in how many
 *  languages, one after the other. */
export type MeaningsBySpelling = Record<string, number[]>;
/** They are kept in one file for each beginning of a spelling. */
export const spellingStart = (spelling: string): string => spelling.replaceAll(' ', '').slice(0, 2);
