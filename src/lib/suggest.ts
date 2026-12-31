/**
 * suggest.ts — what the search box shows while somebody types: headwords and their descendants,
 * and everything in Jambu that has a name of its own (meanings, languages, dialects, texts, sources).
 */
import {
	getAllDialects,
	getAllLanguages,
	getCitedTexts,
	getConceptList,
	getFilterReferences,
	suggestHeadsOfConcept,
	suggestWords,
	type ConceptPick,
	type WordHit
} from './query';
import type { Reference } from './types';
import { referenceLabel, referenceTitle } from './render';
import { looseSpelling } from './spelling';
import { spellings, yearsText } from './texts';
import { unicodeSearchFold } from './unicodeSearch';

/** A page that a name leads to. */
export interface NameHit {
	href: string;
	name: string;
	detail: string;
	count: number;
}
export interface Group<T> {
	rows: T[];
	count: number;
}
export interface Suggestions {
	/** headwords whose descendants mean what was typed, if that is the name of a meaning */
	meant: Group<WordHit>;
	/** headwords, and descendants in later languages, that are spelled like the typed text */
	heads: Group<WordHit>;
	later: Group<WordHit>;
	/** the descendants are more widespread than the headwords, so they come first */
	laterFirst: boolean;
	meanings: Group<NameHit>;
	languages: Group<NameHit>;
	texts: Group<NameHit>;
	sources: Group<NameHit>;
	/** the typed text is the name of a language or dialect */
	named: boolean;
	/** it is the title of a text, and no word */
	titled: boolean;
}

/** How well a name fits what was typed: 5 is the same, 0 not at all. */
export function fit(name: string, typed: string): number {
	if (name === typed) return 5;
	if (name.startsWith(typed)) return /[ -]/.test(name[typed.length]) ? 4 : 3;
	if (name.includes(` ${typed}`)) return 2;
	return typed.length > 2 && name.includes(typed) ? 1 : 0;
}

/** A name as it is searched for. Its weight decides between names that fit about equally well. */
type Named = NameHit & { text: string; weight: number };

const byCount = (count: number) => count / 1e7;
/** a dialect comes after a language, unless it fits clearly better */
const DIALECT = -1.5;

function best<Item extends Named>(
	list: Item[],
	typed: string,
	limit: number,
	fits = (item: Item) => fit(item.text, typed)
): Group<NameHit> {
	const found = list.map((item) => ({ item, fit: fits(item) })).filter((f) => f.fit);
	found.sort((a, b) => b.fit + b.item.weight - (a.fit + a.item.weight));
	return { rows: found.slice(0, limit).map((f) => f.item), count: found.length };
}

/** Meanings are named in capitals in the data, such as TASTE (SOMETHING) or MONDAY. */
export const meaningName = (name: string): string =>
	name.toLowerCase().replace(PROPER, (words) => words.replace(/\b[a-z]/g, (letter) => letter.toUpperCase()));
const PROPER =
	/\b(i|(mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|june|july|august|(sept|nov|dec)ember|october|christmas|buddha|orion|ursa major|jew|han chinese|americas)\b/g;

function once<T>(load: () => Promise<T>): () => Promise<T> {
	let answer: Promise<T> | undefined;
	return () => (answer ??= load().catch((error) => ((answer = undefined), Promise.reject(error))));
}
const meanings = once(async () =>
	(await getConceptList()).map((c: ConceptPick) => {
		const [text, name] = [c.name.toLowerCase(), meaningName(c.name)];
		return { id: c.id, etyma: c.etyma_count, text, href: `/concepts/${c.id}`, name, detail: '', count: c.lang_count, weight: byCount(c.lang_count) };
	})
);
const languages = once(async (): Promise<Named[]> => {
	const [all, dialects] = await Promise.all([getAllLanguages(), getAllDialects()]);
	const nameOf = new Map(all.map((l) => [l.id, l.name]));
	return [
		...all
			.filter((l) => l.lemma_count)
			.map((l) => ({
				text: unicodeSearchFold(l.name),
				href: `/languages/${l.id}`,
				name: l.name,
				detail: l.clade === 'Other' ? '' : l.clade,
				count: l.lemma_count,
				weight: byCount(l.lemma_count)
			})),
		...dialects.map((d) => ({
			text: unicodeSearchFold(d.name),
			href: `/languages/${d.language_id}?dialect=${encodeURIComponent(d.token)}#lexicon`,
			name: d.name,
			detail: nameOf.get(d.language_id) ?? '',
			count: d.lemma_count,
			weight: byCount(d.lemma_count) + DIALECT
		}))
	];
});
const sources = once(async (): Promise<Named[]> =>
	(await getFilterReferences()).map((r: Reference) => {
		const [name, detail] = [referenceLabel(r), referenceTitle(r)];
		const text = unicodeSearchFold(`${name} ${detail}`);
		return { text, href: `/references/${r.id}`, name, detail, count: r.lemma_count, weight: byCount(r.lemma_count) };
	})
);

/** Titles are typed in as many ways as words are, and an author leads to the texts. */
const texts = once(async () =>
	(await getCitedTexts()).map((t) => ({
		titles: spellings(t.title),
		text: spellings(t.author).join(' '),
		href: `/texts/${t.id}`,
		name: t.title,
		detail: [t.author, yearsText(t)].filter(Boolean).join(', '),
		count: t.words,
		weight: byCount(t.words)
	}))
);
type Title = Awaited<ReturnType<typeof texts>>[number];
const fitsTitle = (text: Title, typed: string[]) => Math.max(...typed.flatMap((t) => text.titles.map((title) => fit(title, t))));

const none = { rows: [], count: 0 };

/** Words and meanings first, as soon as they are there, then everything. */
export async function suggest(typed: string, show: (found: Suggestions) => void): Promise<Suggestions> {
	const text = typed.trim().toLowerCase();
	const folded = unicodeSearchFold(text);
	const rest = Promise.all([languages(), sources(), texts()]);
	rest.catch(() => {}); // reported when its turn comes
	const [words, list] = await Promise.all([suggestWords(text), meanings()]);
	const meaning = list.find((m) => m.text === text);
	const meant = meaning ? await suggestHeadsOfConcept(meaning.id) : [];
	const [head, later] = [words.heads[0], words.later[0]];
	const found: Suggestions = {
		meant: { rows: meant, count: meaning?.etyma ?? 0 },
		heads: { rows: words.heads, count: words.headCount },
		later: { rows: words.later, count: words.laterCount },
		laterFirst: !!later?.exact && (!head?.exact || later.languages > head.languages),
		meanings: best(list, text, 8),
		languages: none,
		texts: none,
		sources: none,
		named: false,
		titled: false
	};
	show(found);
	const [places, books, works] = await rest;
	const typedAs = [folded, looseSpelling(text)].filter(Boolean);
	const all = {
		...found,
		languages: best(places, folded, 6),
		// an author comes after a title that fits as well
		texts: folded.length > 2 ? best(works, folded, 5, (t) => fitsTitle(t, typedAs) || Math.min(fit(t.text, folded), 1)) : none,
		sources: folded.length > 2 ? best(books, folded, 4) : none,
		named: places.some((l) => l.text === folded),
		titled: !meaning && !head?.exact && !later?.exact && works.some((t) => fitsTitle(t, typedAs) === 5)
	};
	show(all);
	return all;
}
