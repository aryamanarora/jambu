/**
 * firstWords.ts — the words with which a list begins, from a small file beside its page.
 *
 * The pages of a source, of a text and of all words show some of their words before anybody has
 * searched. These are in the file, which is made with the site (server/firstWords.ts), so that such a
 * page needs the database only for a search, for another order and for more words.
 */
import { fromColumns, toColumns } from './columns';
import { packedFile } from './pageFiles';
import type { Language, Lemma, LinkedLemma, Reference, TextDates } from './types';
import { datesOf, only, sourceOf } from './wordPage';

/** So many words of a list are shown at first, and so many more whenever a reader asks. */
export const LISTED = 100;

const WORD = ['id', 'word', 'gloss', 'native', 'notes', 'tags', 'relation', 'built', 'ocr', 'reflex_count', 'lang_count'] as const;
const ORIGIN = ['id', 'word', 'gloss', 'relation', 'reflex_count', 'lang_count', 'ocr'] as const;
const LANGUAGE = ['id', 'name'] as const;

type Spoken = { language?: Pick<Language, (typeof LANGUAGE)[number]> };
/** What these lists show of a word. Whatever the database answers has all of it, and more. */
export type ListedWord = Pick<Lemma, (typeof WORD)[number]> &
	Spoken & {
		origin_lemma?: (Pick<LinkedLemma, (typeof ORIGIN)[number]> & Spoken) | null;
		references?: Pick<Reference, 'id' | 'short' | 'ocr' | 'locator'>[];
		dates?: TextDates;
	};

const spokenIn = (language?: Language) => language && only(language, LANGUAGE);
const listed = ({ language, origin_lemma: origin, references, dates, ...word }: Lemma): ListedWord => ({
	...only(word, WORD),
	language: spokenIn(language),
	origin_lemma: origin && { ...only(origin, ORIGIN), language: spokenIn(origin.language) },
	references: references?.map(sourceOf),
	dates: dates && datesOf(dates)
});

export const listFile = (words: Lemma[]): unknown => toColumns(words.map(listed));
/** The first words of the list on this page. */
export const firstWords = async (page: string): Promise<ListedWord[]> => fromColumns(await packedFile(`${page}/first.bin`)) as ListedWord[];
