// What dictionaries and articles say about a word, and which of it has room beside the map of the word.
import { striptags } from './render';
import type { PageComparison, PageEntry, PageSource } from './wordPage';

/** What one source says. */
export interface Remark {
	/** the id of its place on the page */
	key: string;
	/** who says it, or what it is where no source is named */
	source: PageSource | string;
	format: 'html' | 'markdown' | 'text';
	content: string;
	/** the other word that it compares with this one */
	comparison?: PageComparison;
}

const bare = (text: string) => striptags(text).trim().replace(/[-\s.]+$/, '');
/** Some articles are no more than the headword itself, with its number or without. */
const isBare = (content: string, word: string) => bare(content) === bare(word) || /^\d+\w?\s+\S+$/.test(bare(content));

export function remarksOn(entry: PageEntry, comparisons: PageComparison[]): Remark[] {
	type Said = Omit<Remark, 'key'>;
	const articles = entry.texts.map(({ source, format, content }): Said => ({ source: source ?? 'Etymology', format, content }));
	// a few words have an article that no source is named for
	const nameless = entry.texts.length ? [] : (entry.etymology ?? '').split('<!--addendum-->').filter((text) => text.trim());
	const remarks: Said[] = [...articles, ...nameless.map((content): Said => ({ source: 'Etymology', format: 'html', content }))]
		.filter(({ content }) => !isBare(content, entry.word));
	if (entry.notes) remarks.push({ source: 'Notes', format: 'markdown', content: entry.notes });
	if (entry.tags?.split(/\s+/).includes('etymology-group')) {
		const content = 'Grouped as in Turner’s dictionary, which does not say what is inherited and what is borrowed.';
		remarks.push({ source: 'Jambu', format: 'text', content });
	}
	for (const comparison of comparisons) remarks.push({ source: comparison.reference, format: 'text', content: comparison.evidence, comparison });
	return remarks.map((remark, i) => ({ key: `said-${i + 1}`, ...remark }));
}

/** the lines that there is room for above the key of the map, and the letters in a line */
const ROOM = 15;
const WIDTH = 42;

/** about how many lines a remark takes there, its source and the space below it included */
function linesOf({ content, comparison }: Remark): number {
	if (/<(img|table)\b/.test(content)) return Infinity;
	const paragraphs = content.split(/\n|(?=<(?:p|br|div|li|h\d)\b)/);
	return paragraphs.reduce((sum, text) => sum + Math.ceil(striptags(text).length / WIDTH), comparison ? 3.4 : 1.4);
}

/** The remarks that have room beside the map, and the others, which stand below it. */
export function besideMap(remarks: Remark[]): { beside: Remark[]; below: Remark[] } {
	let room = ROOM;
	const beside = remarks.filter((remark) => {
		const lines = linesOf(remark);
		if (lines > room) return false;
		room -= lines;
		return true;
	});
	return { beside, below: remarks.filter((remark) => !beside.includes(remark)) };
}
