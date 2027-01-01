/**
 * wordPage.ts — what the page of a word shows, from a small file beside the page or from the database.
 *
 * The pages of all headwords are finished when the site is built, and their words with them: each of
 * the files under /entries/words/ has those of some 25 pages (server/wordPages.ts). Such a page needs
 * one of these files and no database, which has to load its engine first and takes ten times as long.
 * For any other word, and where the file is out of reach, the same questions go to the database.
 */
import { fromColumns, toColumns } from './columns';
import { packedFile } from './pageFiles';
import {
	getAllDialects,
	getAlternates,
	getAncestryChain,
	getCrossFamilyComparisons,
	getDerivedTree,
	getEntryAlignment,
	getEntryVariants,
	getLemma,
	getReflexAlignment,
	getTextDates,
	numbered,
	type AlignSeg,
	type AlternateEtymon,
	type AncestorRef,
	type DerivedNode,
	type EntryAlignment
} from './query';
import { referenceLabel } from './render';
import { hasName } from './soundChange';
import type { CrossFamilyComparison, Dialect, EntryTextBlock, Language, Lemma, Reference, TextDates } from './types';

// ---- what the page needs of each thing ---------------------------------------
//
// Nothing else is written into the files, and the types say so to everything that draws the page.

export const only = <T extends object, K extends keyof T>(from: T, keys: readonly K[]): Pick<T, K> =>
	Object.fromEntries(keys.filter((key) => from[key] !== undefined).map((key) => [key, from[key]])) as Pick<T, K>;

const LANGUAGE = ['id', 'name', 'clade', 'long', 'lat', 'order', 'map_marker', 'lemma_count'] as const;
const DIALECT = ['token', 'name', 'long', 'lat'] as const;
const WORD = ['id', 'word', 'gloss', 'native', 'phonemic', 'notes', 'tags', 'cognateset', 'relation', 'secondary', 'ocr', 'sub_count', 'reflex_sub_count'] as const; // prettier-ignore
const ENTRY = ['id', 'word', 'gloss', 'native', 'phonemic', 'notes', 'tags', 'relation', 'language_id', 'origin_lemma_id', 'redirect_to', 'ocr', 'reflex_count', 'lang_count'] as const; // prettier-ignore
const TEXT = ['position', 'format', 'content'] as const;
const CITED = ['id', 'title', 'author', 'from', 'to', 'circa'] as const;

export type PageLanguage = Pick<Language, (typeof LANGUAGE)[number]>;
export type PageDialect = Pick<Dialect, (typeof DIALECT)[number]>;
/** A source by the name that it goes by; ReferenceLink has the rest. */
export type PageSource = Pick<Reference, 'id' | 'ocr' | 'locator'> & { short: string };
export type PageWord = Pick<Lemma, (typeof WORD)[number]> & { language?: PageLanguage; references: PageSource[]; variants: PageWord[] };
export type PageText = Pick<EntryTextBlock, (typeof TEXT)[number]> & { source: PageSource | null };
export type PageComparison = Omit<CrossFamilyComparison, 'reference'> & { reference: PageSource };
/** The word that the page is about. */
export type PageEntry = Pick<Lemma, (typeof ENTRY)[number]> & {
	language?: PageLanguage;
	references: PageSource[];
	texts: PageText[];
	/** the whole article, where it does not stand among the texts or has to tell what the word means */
	etymology?: string;
};

/** A hundred metres are close enough on a map of South Asia. */
const near = (degrees: number) => Math.round(degrees * 1000) / 1000;
const placeOf = <T extends { long: number | null; lat: number | null }>(place: T): T => ({
	...place,
	long: place.long === null ? null : near(place.long),
	lat: place.lat === null ? null : near(place.lat)
});
const languages = new WeakMap<Language, PageLanguage>();
/** One object for each language, as the database's answers have it. */
function languageOf(language: Language | undefined): PageLanguage | undefined {
	if (!language) return undefined;
	if (!languages.has(language)) languages.set(language, placeOf(only(language, LANGUAGE)));
	return languages.get(language);
}
export const sourceOf = ({ id, short, source, ocr, locator }: Pick<Reference, 'id' | 'short' | 'source' | 'ocr' | 'locator'>): PageSource => ({
	id,
	short: referenceLabel({ id, short, source }),
	ocr: ocr ? 1 : 0,
	...(locator ? { locator } : {})
});
const wordOf = (lemma: Lemma): PageWord => ({
	...only(lemma, WORD),
	language: languageOf(lemma.language),
	references: (lemma.references ?? []).map(sourceOf),
	variants: (lemma.variants ?? []).map(wordOf)
});
const entryOf = (lemma: Lemma): PageEntry => ({
	...only(lemma, ENTRY),
	...(lemma.etymology && (!lemma.gloss || !lemma.text_blocks?.length) ? { etymology: lemma.etymology } : {}),
	language: languageOf(lemma.language),
	references: (lemma.references ?? []).map(sourceOf),
	texts: (lemma.text_blocks ?? []).map((text) => ({
		...only(text, TEXT),
		source: text.source_id
			? sourceOf({ id: text.source_id, short: text.source_label, source: text.source_citation, ocr: text.source_ocr ?? 0, locator: text.locator ?? undefined })
			: null
	}))
});
export const datesOf = (dates: TextDates, texts = dates.texts): TextDates => ({ ...dates, texts: texts.map((text) => only(text, CITED)) });
const soundsOf = (segs: AlignSeg[]): AlignSeg[] => segs.map((one) => (hasName(one.change) ? one : { ...one, change: '' }));

// ---- the questions -------------------------------------------------------------

/** What is known about the word itself. */
export interface About {
	/** its other forms */
	variants: PageWord[];
	/** what it comes from, the nearest first */
	ancestry: AncestorRef[][];
	/** other origins that somebody has proposed */
	alternates: AlternateEtymon[];
	comparisons: PageComparison[];
	/** the words of its language that are built from it */
	built: DerivedNode[];
	/** its own sounds beside those of the word that it comes from */
	changes: AlignSeg[];
	/** the texts that dictionaries cite it from */
	cited?: TextDates;
}

/** A word that comes from it. */
export type AlignedWord = Omit<EntryAlignment['reflexes'][number], 'lemma' | 'concepts'> & { lemma: PageWord; concepts: { id: number; name: string }[] };
export interface PageFamily extends Pick<EntryAlignment, 'etymon'> {
	reflexes: AlignedWord[];
	/** words of other languages that are built on it */
	derivatives: AlignedWord[];
	/** the dialects that these words belong to, as far as they have a place */
	dialects: PageDialect[];
}

export async function askEntry(id: string): Promise<PageEntry | null> {
	const lemma = await getLemma(id);
	return lemma && entryOf(lemma);
}

export async function askAbout(id: string): Promise<About> {
	const [variants, ancestry, alternates, comparisons, built, changes, dates] = await Promise.all([
		getEntryVariants(id),
		getAncestryChain(id),
		getAlternates(id),
		getCrossFamilyComparisons(id),
		getDerivedTree(id),
		getReflexAlignment(id),
		getTextDates([id])
	]);
	const cited = dates.get(id);
	return {
		variants: variants.map(wordOf),
		ancestry,
		alternates,
		comparisons: comparisons.map((one) => ({ ...one, reference: sourceOf(one.reference) })),
		built,
		changes: soundsOf(changes),
		...(cited ? { cited: datesOf(cited) } : {})
	};
}

export async function askFamily(id: string): Promise<PageFamily> {
	const [{ etymon, reflexes, derivatives }, dialects] = await Promise.all([getEntryAlignment(id), getAllDialects()]);
	const aligned = ({ lemma, concepts, segs, ...rest }: EntryAlignment['reflexes'][number]): AlignedWord => ({
		lemma: wordOf(lemma),
		concepts: concepts.map(({ id, name }) => ({ id, name })),
		segs: soundsOf(segs),
		...rest
	});
	const words = [...reflexes, ...derivatives].flatMap(({ lemma }) => [lemma, ...(lemma.variants ?? [])]);
	const tags = new Set(words.flatMap(({ tags }) => tags?.split(/\s+/) ?? []));
	return {
		etymon,
		reflexes: reflexes.map(aligned),
		derivatives: derivatives.map(aligned),
		dialects: dialects.filter(({ token, lat, long }) => tags.has(token) && lat !== null && long !== null).map((dialect) => placeOf(only(dialect, DIALECT)))
	};
}

/** The earliest text that each of its descendants in the old languages is cited from, by the ids of the words. */
export async function askDates({ reflexes, derivatives }: PageFamily): Promise<Map<string, TextDates>> {
	const old = [...reflexes, ...derivatives].filter(({ lemma }) => lemma.language?.map_marker?.includes('polygon'));
	const dates = await getTextDates(old.map(({ lemma }) => lemma.id));
	return new Map([...dates].map(([id, one]) => [id, datesOf(one, one.texts.slice(0, 1))]));
}

// ---- the files -------------------------------------------------------------------

export const WORD_FILES = 2048;
/** The file that has the words of this page, if the page was finished with the site. */
export function wordFileOf(id: string): number {
	let hash = 2166136261; // FNV-1a
	for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
	return (hash >>> 0) % WORD_FILES;
}

/** A page as it stands in a file. */
export interface FiledPage {
	entry: PageEntry;
	about: About;
	family: PageFamily;
	dates: Map<string, TextDates>;
}
/** The places of the sounds are left out of the files, because they follow from the order. */
type Unnumbered = Omit<AlignedWord, 'segs'> & { segs: Omit<AlignSeg, 'pos' | 'etymonIdx'>[] };
const unnumbered = (word: AlignedWord): Unnumbered => ({
	...word,
	segs: word.segs.map(({ etymonSeg, reflexSeg, change }) => ({ etymonSeg, reflexSeg, change }))
});
type FamilyOf<Word> = Omit<PageFamily, 'reflexes' | 'derivatives'> & { reflexes: Word[]; derivatives: Word[] };
const inFamily = <A, B>({ reflexes, derivatives, ...rest }: FamilyOf<A>, change: (word: A) => B): FamilyOf<B> => ({
	...rest,
	reflexes: reflexes.map(change),
	derivatives: derivatives.map(change)
});

export const toFile = (pages: FiledPage[]): unknown => toColumns(pages.map((page) => ({ ...page, family: inFamily(page.family, unnumbered) })));
export const fromFile = (file: unknown): FiledPage[] =>
	(fromColumns(file) as (Omit<FiledPage, 'family'> & { family: FamilyOf<Unnumbered> })[]).map((page) => ({
		...page,
		family: inFamily(page.family, (word) => ({ ...word, segs: numbered(word.segs) }))
	}));

// ---- the page --------------------------------------------------------------------

/** What the page shows. From the database, the word itself comes first and the rest as it arrives. */
export interface WordPage {
	entry: PageEntry;
	about: About | Promise<About>;
	/** both are missing while the site is built: the browser draws what needs them */
	family?: PageFamily | Promise<PageFamily>;
	dates?: Map<string, TextDates> | Promise<Map<string, TextDates>>;
}

/** The files that were read last. */
const files = new Map<number, Promise<FiledPage[]>>();
function wordFile(n: number): Promise<FiledPage[]> {
	const file = files.get(n) ?? packedFile(`entries/words/${n}.bin`).then(fromFile);
	files.delete(n);
	files.set(n, file);
	if (files.size > 12) files.delete(files.keys().next().value!);
	return file;
}

const filed = async (id: string): Promise<FiledPage | undefined> =>
	(await wordFile(wordFileOf(id)).catch(() => [])).find(({ entry }) => entry.id === id);

/** A word by itself. */
export const wordEntry = async (id: string): Promise<PageEntry | null> => (await filed(id))?.entry ?? askEntry(id);
/** The words that come from a word. */
export const wordFamily = async (id: string): Promise<PageFamily> => (await filed(id))?.family ?? askFamily(id);

export async function wordPage(id: string): Promise<WordPage | null> {
	const page = await filed(id);
	if (page) return page;
	const entry = await askEntry(id);
	if (!entry) return null;
	const family = askFamily(entry.id);
	const rest = { about: askAbout(entry.id), family, dates: family.then(askDates) };
	for (const one of Object.values(rest)) one.catch(() => {}); // the page reports it
	return { entry, ...rest };
}
