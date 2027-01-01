// Where a book describes a law: "Pischel § 199, 201; Turner § 63; Trumpp p. 13–17".

import type { Book } from './laws.ts';

/** A reference in pieces, to be set one after the other; `title` is the full title of the book, `href` the scan. */
export type Piece = { text: string; title?: string; href?: string };

export function pieces(ref: string, books: Record<string, Book>): Piece[] {
	return ref.split(/(;\s*)/).flatMap((part): Piece[] => {
		const [, name, sign, numbers] = part.match(/^(.+?)\s+(§|p\.)\s*(.+)$/) ?? [];
		const book = books[name];
		if (!book) return [{ text: part, title: books[part]?.title }];
		return [
			{ text: `${name} ${sign}\u00a0`, title: book.title },
			...numbers.split(/(,\s*)/).map((n) => {
				if (!/\d/.test(n)) return { text: n, title: book.title };
				const page = book.pages[(sign === '§' ? '' : 'p') + n.split('–')[0]];
				// an address without a place for the page, such as a DOI, leads to the whole work
				return { text: n, title: book.title, href: (page || !book.scan.includes('{}')) && book.scan.replace('{}', page) || undefined };
			})
		];
	}).filter((p) => p.text);
}
