/** sources.ts — what the page of all sources shows of each, and what can be asked of them. */
import { namedLanguages } from './branches.ts';
import { startsWord } from './match.ts';
import type { Reference, TextYears } from './types.ts';
import type { WordsPage } from './wordsView.svelte.ts';

export interface SourceRow {
	id: string;
	/** authors and year, or the abbreviation it goes by */
	name: string;
	authors: string;
	title: string;
	/** where and when it came out */
	published: string;
	year: number | null;
	/** its place in ENTERED */
	entered: number;
	words: number;
	/** how many words it has in each language, which is named by its place in the page's list; the
	 *  largest number first */
	languages: [language: number, words: number][];
	/** how many texts have their dates from it, for a work without words */
	texts: number;
}
/** What the finished page has in it. */
export interface SourcesPage {
	sources: SourceRow[];
	/** all languages that some source has words of */
	languages: { id: string; name: string; clade: string }[];
}

/** What the finished page of one source has in it. */
export interface SourcePage extends WordsPage {
	source: Reference;
	name: string;
	/** how many of its words are not linked to any other word yet */
	unlinked: number;
	/** how many words that do not cite it have an article from it all the same */
	articles: number;
	/** the texts that have their dates from it */
	texts: (TextYears & { id: string; title: string; author: string })[];
}

/** How much of a source is in Jambu. The last kind has no words here, but gives a date to a text or is
 *  named by others. */
export const ENTERED = ['In full', 'In part', 'As others cite it', 'Not entered'];
/** The years in which about as many sources came out. */
export const PERIODS = ['–1899', '1900–1949', '1950–1999', '2000–'];

/** Is a year within these, ‘1900–1949’, or does it begin with these digits, ‘196’? */
export function yearIn(typed: string): (year: number | null) => boolean {
	const digits = typed.trim();
	const range = /^(\d{4})?\s*[-–]\s*(\d{4})?$/.exec(digits);
	if (!range) return (year) => String(year ?? '').startsWith(digits);
	return (year) => year !== null && year >= Number(range[1] ?? 0) && year <= Number(range[2] ?? 9999);
}

export const NO_SOURCE_SEARCH = { author: '', title: '', language: '', year: '', entered: '' };
export type SourceSearch = typeof NO_SOURCE_SEARCH;
export type SourceOrder = 'words' | 'languages' | 'name' | 'year';

export interface FoundSource {
	source: SourceRow;
	/** in the languages that were asked for, or else in all */
	words: number;
}
export interface Found {
	sources: FoundSource[];
	/** how many there would be of each kind, and from each period, if none were chosen */
	entered: number[];
	periods: number[];
	/** the languages that were asked for, by their places */
	languages: Set<number> | null;
}

export function findSources({ sources, languages }: SourcesPage, search: SourceSearch): Found {
	const wanted = search.language.trim()
		? new Set(namedLanguages(search.language, languages.map(({ name, clade }, place) => ({ name, clade, place }))).map(({ place }) => place))
		: null;
	const [author, title, inYears] = [eachWord(search.author), eachWord(search.title), yearIn(search.year)];
	const kind = ENTERED.indexOf(search.entered);
	const within = PERIODS.map(yearIn);
	const found: Found = { sources: [], entered: ENTERED.map(() => 0), periods: PERIODS.map(() => 0), languages: wanted };
	for (const source of sources) {
		const { authors, name, title: called, published, year, entered } = source;
		if (!author(`${authors} ${name}`) || !title(`${called} ${published}`)) continue;
		const words = wanted ? source.languages.reduce((sum, [place, n]) => sum + (wanted.has(place) ? n : 0), 0) : source.words;
		if (wanted && !words) continue;
		const [rightYear, rightKind] = [inYears(year), kind < 0 || entered === kind];
		if (rightYear) found.entered[entered]++;
		if (rightKind) within.forEach((fits, i) => fits(year) && found.periods[i]++);
		if (rightYear && rightKind) found.sources.push({ source, words });
	}
	return found;
}
/** Does a text have words that begin like all of these, whatever marks they have? */
function eachWord(typed: string): (text: string) => boolean {
	const words = typed.split(/\s+/).filter(Boolean).map(startsWord);
	return (text) => words.every((fits) => fits(text));
}

export function sortSources(sources: FoundSource[], order: SourceOrder): FoundSource[] {
	const byName = (a: FoundSource, b: FoundSource) => a.source.name.localeCompare(b.source.name, 'en') || a.source.title.localeCompare(b.source.title, 'en');
	const compare: Record<SourceOrder, typeof byName> = {
		words: (a, b) => b.words - a.words || byName(a, b),
		languages: (a, b) => b.source.languages.length - a.source.languages.length || b.words - a.words || byName(a, b),
		name: byName,
		year: (a, b) => (a.source.year ?? 9999) - (b.source.year ?? 9999) || byName(a, b)
	};
	return [...sources].sort(compare[order]);
}
