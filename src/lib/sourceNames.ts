/** sourceNames.ts — what tells sources apart that have the same short name. */
export interface NamedSource {
	title: string;
	/** the language of most of its words */
	language: string;
}

/** The last part of a title, split at its colons, that none of the others has (the four volumes “Registrar
 *  General 2023” end in the name of their state), or else the language (the eleven word lists “Bailey 1908”
 *  are chapters of one book). */
export function apartFrom(others: NamedSource[], { title, language }: NamedSource): string {
	const parts = (title: string) => title.split(': ').reverse();
	return parts(title).find((part, i) => others.every((other) => parts(other.title)[i] !== part)) ?? language;
}
