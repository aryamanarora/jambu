/** match.ts — how the fields of a search strip compare what was typed with one part of an entry. */
import { looseSpelling, typedSpellings } from './spelling.ts';
import { unicodeSearchFold } from './unicodeSearch.ts';

/** Finds a text at the start of its words: ‘eat’ is in ‘to eat’ and ‘eats’, but not in ‘great’. */
export function startsWord(typed: string): (text: string) => boolean {
	const wanted = unicodeSearchFold(typed.trim()).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${wanted}`, 'u');
	return (text) => pattern.test(unicodeSearchFold(text));
}

/** How closely a word is spelled like the typed one: 3 the same without its accents, 2 one of the
 *  usual ways to type it (gaanv for gā̃v), 1 it starts like that, 0 another word. */
export function spelledLike(typed: string): (word: string) => number {
	const bare = (word: string) => unicodeSearchFold(word).replace(/^[*√-]+/, '');
	const plain = bare(typed.trim());
	const loose = typedSpellings(typed).filter((spelling) => spelling.length > 1);
	return (word) => {
		const own = bare(word);
		if (own === plain) return 3;
		const spelling = loose.length ? looseSpelling(word) : '';
		if (loose.includes(spelling)) return 2;
		return own.startsWith(plain) || loose.some((start) => spelling.startsWith(start)) ? 1 : 0;
	};
}
