/**
 * citation.ts — the parts of a citation. One of the bibliography has a line for each part: authors,
 * title, where and when the work came out, remarks. One of Turner's dictionary is a single line, with
 * the author before the first comma if there is one: ‘Jules Bloch, L'Indo-Aryen. Paris, 1934.’
 */
export interface Citation {
	authors: string;
	title: string;
	/** where and when it came out, if that is not in the title */
	published: string;
}

const WORD = "(?:(?:\\p{Lu}\\.)+|\\p{Lu}[\\p{L}\\p{M}'’-]{1,2}\\.|\\p{Lu}[\\p{L}\\p{M}'’-]+)";
const PERSON = `(?:${WORD} ){1,4}\\p{Lu}[\\p{L}\\p{M}'’-]+`;
/** It begins with people; what else they are called stands in brackets before them. */
const BY_PEOPLE = new RegExp(`^(?:\\(or [^)]*\\) )?(${PERSON}(?: and ${PERSON})*), (.+)$`, 'su');
const YEAR = /\b(?:1[5-9]|20)\d\d\b|\bn\.d\./;

/** A citation as plain text. */
export const plainCitation = (source: string | null): string =>
	(source ?? '')
		.replace(/\\([\\`*{}[\]()#+\-.!_>])/g, '$1')
		.replace(/<[^>]*>/g, '')
		.trim();

export function citationParts(source: string | null): Citation {
	const lines = plainCitation(source).split(/\n|\\n/);
	const clean = (text = '') => text.replace(/\*([^*]+)\*/g, '$1').trim();
	const end = (text = '') => clean(text).replace(/[.\s]+$/, '');
	if (lines.length === 1) {
		const [, authors = '', title = lines[0]] = BY_PEOPLE.exec(lines[0]) ?? [];
		return { authors, title: end(title), published: '' };
	}
	const [authors, title, ...rest] = lines;
	const published = rest.slice(0, YEAR.test(rest[0] ?? '') ? 1 : 2).filter((line) => !line.startsWith('URL:'));
	return { authors: end(authors), title: end(title), published: end(published.join(' ')) };
}
