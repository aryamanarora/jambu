// What dictionaries and articles say about a word.
import { striptags } from './render';
import type { PageComparison, PageEntry, PageSource } from './wordPage';

/** What one source says, or several that say the same. */
export interface Remark {
	/** the id of its place on the page */
	key: string;
	/** who says it, or what it is where no source is named */
	sources: PageSource[] | string;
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
	const articles = entry.texts.map(({ sources, format, content }): Said => ({ sources: sources.length ? sources : 'Etymology', format, content }));
	// a few words have an article that no source is named for
	const nameless = entry.texts.length ? [] : (entry.etymology ?? '').split('<!--addendum-->').filter((text) => text.trim());
	const remarks: Said[] = [...articles, ...nameless.map((content): Said => ({ sources: 'Etymology', format: 'html', content }))]
		.filter(({ content }) => !isBare(content, entry.word));
	// some notes are only a mark that is left from the dictionary, such as "³" or "[+]"
	if (entry.notes && /[\p{L}?]/u.test(striptags(entry.notes))) remarks.push({ sources: 'Notes', format: 'markdown', content: entry.notes });
	if (entry.tags?.split(/\s+/).includes('etymology-group')) {
		const content = 'Grouped as in Turner’s dictionary, which does not say what is inherited and what is borrowed.';
		remarks.push({ sources: 'Jambu', format: 'text', content });
	}
	for (const comparison of comparisons) remarks.push({ sources: [comparison.reference], format: 'text', content: comparison.evidence, comparison });
	return remarks.map((remark, i) => ({ key: `said-${i + 1}`, ...remark }));
}
