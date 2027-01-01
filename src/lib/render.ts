/**
 * render.ts — text/HTML helpers matching neojambu's Jinja filters.
 *
 * NOTE on trust: the Jambu dataset intentionally embeds hand-authored HTML in fields like
 * `word`, `gloss`, and `notes` (see neojambu commit 4319443), and the original templates render
 * them with `| safe`. We reproduce that: these fields are trusted, curated content, rendered raw.
 */
import { marked } from 'marked';
import { citationParts, plainCitation } from './citation';
import { unicodeSearchFold } from './unicodeSearch';
import { base } from '$app/paths';

marked.setOptions({ breaks: false, gfm: true });

// The data prep step (../data/link_refs.py) marks cross-references to other entries as
// `<a data-entry="ID">…</a>` (route-agnostic). Turn those into real, base-prefixed links here.
function linkEntries(h: string): string {
	// strip the stray <html>/<body> wrapper some source entries carry (a BeautifulSoup artifact)
	if (h.includes('<html') || h.includes('<body')) h = h.replace(/<\/?(?:html|body)>/g, '');
	// keep the entry id in data-eref so the hover popover can lazy-load the target
	return h.includes('data-entry')
		? h.replace(/<a data-entry="([^"]*)"/g, `<a class="eref" data-eref="$1" href="${base}/entries/$1"`)
		: h;
}

/** Markdown → HTML, replicating the app's `\n` → paragraph-break preprocessing. */
export function md(text: string | null | undefined): string {
	if (!text) return '';
	// Pybtex's Markdown backend writes a literal LaTeX command for `~` in URLs. Normalise it
	// before parsing so author-homepage links remain valid even in an already-built database.
	// It also keeps the backslash that LaTeX puts before `_`, `&`, `%` and `#`, and escapes the
	// punctuation of a URL that is written out in the text, where a browser takes it literally.
	const normalized = text
		.replace(/\\+textasciitilde\s*/g, '~')
		.replace(/(?:\\\\)+(?=\\?[_&%#])/g, '')
		.replace(/(?:\s|\\\()https?:\/\/\S+/g, (url) => url.replace(/\\(?=[^\w\s])/g, ''))
		// the address that an entry had on the first Jambu site
		.replaceAll('](/parameters/', `](${base}/entries/`);
	return linkEntries(marked.parse(normalized.replace(/\\n/g, '\n\n'), { async: false }) as string);
}

/** Pass-through for fields that already contain trusted HTML (the old `| safe`). */
export function safe(text: string | null | undefined): string {
	return linkEntries(text ?? '');
}

/** The number that a printed dictionary gives an entry (4368, d1234). The other ids (f_…) say
 *  nothing to a reader and are left out beside a word. */
export const entryNumber = (id: string) => (id.startsWith('f_') ? '' : id);

/** The text of such a field alone, for places that show no markup. */
export function plainText(html: string): string {
	return html
		.replace(/<[^>]*>/g, '')
		.replaceAll('&lt;', '<')
		.replaceAll('&gt;', '>')
		.replaceAll('&amp;', '&');
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const escapeText = (value: string) =>
	value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');

/** An article as HTML, in which no line ends after the hyphen of a suffix (-u) or before the number of a word (pád-²). */
export function article(content: string, format: 'html' | 'markdown' | 'text'): string {
	const html = format === 'markdown' ? md(content) : format === 'text' ? escapeText(content) : safe(content);
	// <b>muḍḍha-</b>¹, any other tag, which stays as it is, -<i>u</i> or -ā, and -²
	return html.replace(
		/<(\w+)>[^<\s]*-<\/\1>[¹²³⁴-⁹]+|<[^>]*>|(^|[\s(])(-(?:<(\w+)>[^<\s]+<\/\4>|\p{L}[^<\s]*))|-[¹²³⁴-⁹]+/gu,
		(all, _, before: string = '', whole: string = all) => (/^<.*>$/.test(all) ? all : `${before}<span class="unbroken">${whole}</span>`)
	);
}

export type HighlightQuery = string | Array<string | null | undefined> | null | undefined;

function highlightValues(query: HighlightQuery): string[] {
	const values = (Array.isArray(query) ? query : [query])
		.map((value) => value?.trim() ?? '')
		.filter(Boolean);
	return [...new Map(values.map((value) => [value.toLocaleLowerCase(), value])).values()]
		.sort((a, b) => b.length - a.length);
}

function highlightPattern(query: HighlightQuery): RegExp | null {
	const unique = highlightValues(query);
	return unique.length ? new RegExp(`(${unique.map(escapeRegex).join('|')})`, 'giu') : null;
}

/** Highlight relaxed matches while preserving the original spelling. Each folded character keeps
 * the UTF-16 span it came from, so `amsa` can wrap the original `áṁśa` rather than replacing it. */
function highlightRelaxedText(text: string, query: HighlightQuery): string {
	let folded = '';
	const starts: number[] = [];
	const ends: number[] = [];
	let offset = 0;
	for (const character of text) {
		const start = offset;
		offset += character.length;
		const part = unicodeSearchFold(character);
		if (!part) {
			// A decomposed combining mark belongs visually to the preceding base character.
			if (ends.length) ends[ends.length - 1] = offset;
			continue;
		}
		for (const foldedCharacter of part) {
			folded += foldedCharacter;
			starts.push(start);
			ends.push(offset);
		}
	}

	const ranges: Array<[number, number]> = [];
	for (const rawNeedle of highlightValues(query)) {
		const needle = unicodeSearchFold(rawNeedle);
		if (!needle) continue;
		let from = 0;
		for (;;) {
			const index = folded.indexOf(needle, from);
			if (index < 0) break;
			ranges.push([starts[index], ends[index + needle.length - 1]]);
			from = index + Math.max(1, needle.length);
		}
	}
	if (!ranges.length) return escapeText(text);
	ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
	const merged: Array<[number, number]> = [];
	for (const range of ranges) {
		const previous = merged.at(-1);
		if (previous && range[0] <= previous[1]) previous[1] = Math.max(previous[1], range[1]);
		else merged.push([...range]);
	}
	let output = '';
	let cursor = 0;
	for (const [start, end] of merged) {
		output += escapeText(text.slice(cursor, start));
		output += `<mark class="search-match">${escapeText(text.slice(start, end))}</mark>`;
		cursor = end;
	}
	return output + escapeText(text.slice(cursor));
}

/** Highlight a case-insensitive substring in visible HTML text without touching tags, attributes,
 * or entities. The query is escaped and only the original matched text is emitted, so a URL-driven
 * search term cannot inject markup. */
export function highlightHtml(html: string | null | undefined, query: HighlightQuery, relaxed = false): string {
	const content = html ?? '';
	if (relaxed)
		return content
			.split(/(<[^>]*>|&(?:#\d+|#x[\da-f]+|[a-z][\w]+);)/giu)
			.map((part) =>
				part.startsWith('<') || part.startsWith('&') ? part : highlightRelaxedText(part, query)
			)
			.join('');
	const match = highlightPattern(query);
	if (!match) return content;
	return content
		.split(/(<[^>]*>|&(?:#\d+|#x[\da-f]+|[a-z][\w]+);)/giu)
		.map((part) =>
			part.startsWith('<') || part.startsWith('&')
				? part
				: part.replace(match, (found) => `<mark class="search-match">${found}</mark>`)
		)
		.join('');
}

/** Escape plain text and highlight its visible matches. */
export function highlightText(text: string | null | undefined, query: HighlightQuery, relaxed = false): string {
	const content = text ?? '';
	if (relaxed) return highlightRelaxedText(content, query);
	const match = highlightPattern(query);
	if (!match) return escapeText(content);
	return content
		.split(match)
		.map((part, index) =>
			index % 2 ? `<mark class="search-match">${escapeText(part)}</mark>` : escapeText(part)
		)
		.join('');
}

/** Strip tags for contexts that used Jinja `| striptags` (e.g. map popups, plain titles). */
export function striptags(text: string | null | undefined): string {
	if (!text) return '';
	return text.replace(/<[^>]*>/g, '');
}

/** A gloss that is a whole article (`m. 'horse' RV.`) cut to the meaning that it begins with, any other as it is.
 * An apostrophe is no quotation mark: `washing out one's own intestines; washing one's self` stays whole. */
export function openingMeaning(gloss: string): string {
	return /^(?:[\p{L}/]+\.[ ,]*|\d+[.)] ?)*['‘]([^'’]{1,60})['’](?!\p{L})/u.exec(gloss)?.[1] ?? gloss;
}

/** Turn an internal bibliography abbreviation such as `T1962—1966` into the compact
 * author–date form readers expect in running text (`Turner 1962–1966`). */
export function referenceLabel(reference: {
	id: string;
	short: string | null;
	source: string | null;
}): string {
	const source = plainCitation(reference.source);
	const sourceLines = source.split(/\n|\\n/);
	const single = sourceLines.length === 1;
	// Journals, letters and collections ("Acta Orientalia. Leiden.") have no author. They go by the
	// abbreviation that Turner prints, and a text without a known author by its title.
	const { authors: named, title } = citationParts(reference.source);
	if (single && !named && reference.short && !reference.short.includes('?')) return reference.short;
	const authorLine = /^n\.a\b/.test(named) ? '' : named.replace(/,? editors?$/, '');
	// A model has no surname and no year. It goes by its version, "Claude Opus 5.6".
	if (/ \d+(\.\d+)?$/.test(authorLine)) return authorLine;
	const people = authorLine
		.replace(/,?\s+and\s+/gi, '|')
		.split(/\s*\|\s*|,\s*/)
		.map((name) => name.trim())
		.filter(Boolean);
	const surname = (name: string) => {
		const parts = name.replace(/[.,]+$/g, '').split(/\s+/).filter(Boolean);
		while (parts.length > 1 && /^[A-Z]$/.test(parts.at(-1)!)) parts.pop();
		return parts.at(-1) ?? '';
	};
	// An institution goes by its name and not by the last word of it, but without what it is for:
	// "Living Tongues Institute for Endangered Languages" is "Living Tongues Institute", and the
	// "Office of the Registrar General" is the "Registrar General".
	const name = single ? '' : authorLine.split(',')[0];
	const office = name.match(/^Office of the (.+)/)?.[1];
	const head = name.match(/^(.+?) (?:for|of) /)?.[1];
	let authors = '';
	if (office) authors = office;
	else if (head && !head.includes(' and ')) authors = head.includes(' ') ? head : name;
	else if (/ (?:Foundation|Project|Garden|Editors)$/.test(name)) authors = name;
	else if (people.length === 1) authors = surname(people[0]);
	else if (people.length === 2) authors = `${surname(people[0])} & ${surname(people[1])}`;
	else if (people.length > 2) authors = `${surname(people[0])} et al.`;
	else authors = title.split(/[,:(]/)[0].trim();

	const shortYear = reference.short?.match(/(?:^|\D)((?:1[5-9]|20)\d{2})/)?.[1];
	// In a citation of several lines, the year of the work ends a line, and remarks below that line
	// can name other years, such as that of a reprint.
	const printedYear = sourceLines
		.map((line) => line.match(/\b((?:1[5-9]|20)\d{2})(?:[–—-]\d{2,4})?\.?\s*$/)?.[1])
		.find(Boolean);
	const namedYears = [...source.matchAll(/\b(?:1[5-9]|20)\d{2}(?:[–—-](?:\d{2}|\d{4}))?\b/g)];
	const year =
		shortYear || (single ? namedYears.at(-1)?.[0].slice(0, 4) : printedYear) || '';
	return [authors, year].filter(Boolean).join(' ') || reference.short || reference.id;
}

/** The title of a source. An article has a title of its own, and that of the book it is in after it. */
export const referenceTitle = ({ source }: { source: string | null }): string => citationParts(source).title;

/** Parse a cognateset key "CODE:label" into display parts (mirrors the template logic). */
export function cognatesetParts(key: string | null | undefined): { code: string | null; label: string } {
	if (!key) return { code: null, label: '' };
	const i = key.indexOf(':');
	if (i === -1) return { code: null, label: key };
	return { code: key.slice(0, i), label: key.slice(i + 1) };
}


/** Ancestry-line label for a node, keyed on its accepted (rank-1) edge kind. */
export function relationLabel(l: {
	relation?: string | null;
	origin_lemma_id?: string | null;
	tags?: string | null;
}): string {
	if (l.tags?.split(/\s+/).includes('etymology-group')) return 'Grouped with';
	switch (l.relation) {
		case 'borrowed':
			return 'Borrowed from';
		case 'variant':
			return 'Variant of';
		case 'reflex':
			return 'Reflex of';
		default:
			return l.origin_lemma_id ? 'Reflex of' : 'Derived from';
	}
}
