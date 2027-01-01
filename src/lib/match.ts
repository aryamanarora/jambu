/** match.ts — how the fields of a search strip compare what was typed with one part of an entry. */
import { typedSpellings, wordSpellings } from './spelling.ts';
import { unicodeSearchFold } from './unicodeSearch.ts';

/** Finds a text at the start of its words: ‘eat’ is in ‘to eat’ and ‘eats’, but not in ‘great’. */
export function startsWord(typed: string): (text: string) => boolean {
	const wanted = unicodeSearchFold(typed.trim()).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${wanted}`, 'u');
	return (text) => pattern.test(unicodeSearchFold(text));
}

const bareMeaning = (text: string) =>
	text
		.replace(/\([^)]*\)|[.?!]/g, ' ')
		.trim()
		.replace(/^(to|an?|the) /, '');
/** How squarely a gloss says the typed meaning: 3 it says nothing else, 2 the meaning is one of several,
 *  1 it only has the word in it, as ‘waterfall’ has ‘water’, 0 it has not even that. */
export function glossedLike(typed: string): (gloss: string) => number {
	const has = startsWord(typed);
	const wanted = bareMeaning(unicodeSearchFold(typed));
	return (gloss) => {
		if (!has(gloss)) return 0;
		const meanings = unicodeSearchFold(gloss).split(/[,;/]/).map(bareMeaning);
		return !meanings.includes(wanted) ? 1 : meanings.length > 1 ? 2 : 3;
	};
}

const bare = (word: string) => unicodeSearchFold(word).replace(/^[*√-]+/, '');
/** The forms by which words are found. After each typed letter a search asks for the same ones again. */
const known = new Map<string, { own: string; loose?: string[] }>();
const KEPT = 100_000;

/** How closely a word is spelled like the typed one: 3 the same without its accents, 2 one of the
 *  usual ways to type it (gaanv for gā̃v), 1 it starts like that, 0 another word. */
export function spelledLike(typed: string): (word: string) => number {
	const plain = bare(typed.trim());
	const { start, whole } = typedSpellings(typed);
	const [starts, loose] = [start, whole].map((spellings) => spellings.filter((spelling) => spelling.length > 1));
	return (word) => {
		let forms = known.get(word);
		if (!forms) {
			if (known.size >= KEPT) known.clear();
			known.set(word, (forms = { own: bare(word) }));
		}
		const { own } = forms;
		if (own === plain) return 3;
		const spellings = loose.length ? (forms.loose ??= wordSpellings(word)) : [];
		if (spellings.some((spelling) => loose.includes(spelling))) return 2;
		return own.startsWith(plain) || spellings.some((spelling) => starts.some((start) => spelling.startsWith(start))) ? 1 : 0;
	};
}
