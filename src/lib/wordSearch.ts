/** wordSearch.ts — what can be asked of a word on the page of all words and on that of a source. */
const NOTHING = { word: '', meaning: '', language: '', from: '', kind: '', note: '', source: '', any: '' };
/** What each field has in it. An empty one asks nothing. */
export type WordSearch = typeof NOTHING;
export const NO_SEARCH: Readonly<WordSearch> = NOTHING;

/** How a word is linked to an older one, or to the words that it is built from. */
export const LINKS = {
	inherited: 'Inherited',
	borrowed: 'Borrowed',
	old: 'An old word itself',
	built: 'Built from other words',
	unlinked: 'Not linked yet',
	lent: 'Borrowed by others'
};
export type Link = keyof typeof LINKS;

/** Words of one origin come one after the other unless another order is chosen. */
export type WordOrder = 'origin' | 'word' | 'meaning' | 'language';

/** How many of the found words each language and each source has, and which old words most of them
 *  come from; always the largest number first. */
export interface WordTally {
	languages: Counted[];
	sources: Counted[];
	origins: (Counted & { gloss: string; language: string })[];
}
export interface Counted {
	id: string;
	name: string;
	words: number;
	/** what tells it from others of the same name */
	apart?: string;
}
