/**
 * query.ts — every question the site asks of the dictionary, and what the answers mean.
 *
 * Runs on the main thread and reaches the database through db.svelte.ts, which passes the work to
 * src/lib/engine.ts in a worker:
 *  - `select` finds the rows of a list or search and returns one page of their rids;
 *  - `pluck` returns a few columns of every matching row, for computations over many words;
 *  - `query` runs SQL, for the details of rows that are already known.
 * scripts/site_db.py documents the tables. A rid is a word's place in display order; the public
 * ids in URLs are looked up separately.
 *
 * Most of the database is not on the visitor's device, so every step that waits for another one
 * may cost a round trip:
 *  - find the rids first, then read their rows by rid and pass the rids as `query`'s third
 *    argument: everything those rows need is then fetched together;
 *  - start independent questions together;
 *  - never scan a word table in SQL. Use `select`, `pluck`, or a list or count that
 *    scripts/site_db.py has stored;
 *  - go through an index with `WHERE rowid IN (SELECT rowid FROM t WHERE indexed = ?)`, which
 *    finds all the rows it needs in one step instead of one by one.
 */
import { alignments, cells, expectWord, findWord, pluck, publicIds, query, queryOne, select, tally } from './db.svelte';
import type { Columns, Filter, From, Order } from './engine';
import { CLADE_ORDER } from './clades';
import { once } from './once';
import { namedLanguages } from './branches';
import { isLoanTag } from './loans';
import { startsWord } from './match';
import { plainText, referenceLabel } from './render';
import { tagLabel } from './tags';
import { unicodeSearchIncludes } from './unicodeSearch';
import { typedSpellings } from './spelling';
import { analyzeProsody, segmentKey, segmentChanges, isDetachedNotation } from './phonology';
import { clusterAt, DEFAULT_SOUND_FILTERS, matchesObservation, numberMatches, type SoundFilters, type SoundForm, type SoundObservation, type SoundSource } from './soundExplorer';
import { parseSoundPattern, matchesPatternToken, matchPattern } from './soundPattern';
import type { Link, WordOrder, WordSearch, WordTally } from './wordSearch';
import {
	aliasKey,
	aliasLookup,
	ANY_LINK,
	citationsOf,
	hydrateLem,
	LEM_COLUMNS,
	readChildren,
	readDeltas,
	readPairs,
	readVarints,
	COUNT_STEP,
	FLAG_BUILT,
	FLAG_ENTRY,
	FLAG_LOAN_SOURCE,
	FLAG_OCR,
	FLAG_SECTION,
	KIND_COMPONENT,
	KIND_DERIVED,
	LIST_PART,
	RELATION,
	RELATION_NAME,
	REL_BORROWED,
	REL_REFLEX,
	REL_UNLINKED,
	REL_VARIANT,
	SLOTS,
	type Citation,
	type RawLem
} from './dbCodec';
import {
	PAGE_SIZE,
	MIN_SEARCH_CHARS,
	type CitedText,
	type Language,
	type Dialect,
	type Lemma,
	type LinkedLemma,
	type Reference,
	type TextDates,
	type EntryTextBlock,
	type CrossFamilyComparison,
	type ListParams,
	type CognateGroup,
	type AncestorRef
} from './types';

export type { AncestorRef } from './types';

/** Rowid list for `IN ${IN_JSON}` predicates and for `ofWords`. */
const jsonList = (rids: Iterable<number>): string => JSON.stringify([...rids]);
const IN_JSON = '(SELECT value FROM json_each(?))';
/** FROM clause for the rows of these words in a table with several rows per word. */
const ofWords = (table: string): string =>
	`(SELECT value AS wanted FROM json_each(?)) CROSS JOIN ${table}
	   ON ${table}.key BETWEEN wanted * ${SLOTS} AND wanted * ${SLOTS} + ${SLOTS - 1}`;
const wordOfKey = (key: number): number => Math.floor(key / SLOTS);

const unique = (rids: Iterable<number | null | undefined>): number[] =>
	[...new Set(rids)].filter((rid): rid is number => !!rid);

// ---- public ids -----------------------------------------------------------

const idByRid = new Map<number, string>();
const ridById = new Map<string, number>();

function remember(rid: number, id: string): void {
	idByRid.set(rid, id);
	ridById.set(id, rid);
}

/** Make `idOf` answer for these rows. */
async function loadIds(rids: Iterable<number | null | undefined>): Promise<void> {
	const missing = unique(rids).filter((rid) => !idByRid.has(rid));
	if (!missing.length) return;
	const ids = await publicIds(missing);
	missing.forEach((rid, i) => remember(rid, ids[i]));
}

function idOf(rid: number): string {
	const id = idByRid.get(rid);
	if (id === undefined) throw new Error(`the id of word ${rid} was not loaded`);
	return id;
}

/** Corpus totals. */
const metadata = once(async () => {
	const rows = await query<{ key: string; value: number }>("SELECT key, value FROM meta WHERE key != 'redirects'");
	return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, number>;
});

/** The row a current public id belongs to. */
async function currentRid(id: string): Promise<number | null> {
	const known = ridById.get(id);
	if (known) {
		expectWord(known);
		return known;
	}
	const rid = await findWord(id);
	if (rid) remember(rid, id);
	return rid;
}

/** The row a public id belongs to, following ids that were retired in earlier versions. */
async function canonicalRid(id: string): Promise<number | null> {
	const current = await currentRid(id);
	if (current) return current;
	const key = aliasKey(id);
	const [group, other] = await Promise.all([
		key
			? queryOne<{ first: number; data: Uint8Array }>(
					'SELECT first, data FROM aliases WHERE prefix = ? AND first <= ? ORDER BY first DESC LIMIT 1',
					[key.prefix, key.number]
				)
			: null,
		queryOne<{ rid: number }>('SELECT rid FROM aliases_misc WHERE alias = ?', [id])
	]);
	return (group && key && aliasLookup(group.data, group.first, key.number)) || other?.rid || null;
}

// ---- languages and dialects -----------------------------------------------

type LanguageRow = Language & { rid: number; has_heads: number };

const LANGUAGE_COLS =
	'rowid AS rid, id, name, language, dialect, glottocode, long, lat, clade, color, ' +
	'lemma_count, "order", map_marker, has_heads';

let languagesById = new Map<string, LanguageRow>();
let languagesByRid = new Map<number, LanguageRow>();
let cladeNames: string[] = [];

const loadLanguages = once(async () => {
	const [languages, clades] = await Promise.all([
		query<LanguageRow>(`SELECT ${LANGUAGE_COLS} FROM languages`),
		query<{ name: string }>('SELECT name FROM mask_clades ORDER BY rowid')
	]);
	languagesById = new Map(languages.map((l) => [l.id, l]));
	languagesByRid = new Map(languages.map((l) => [l.rid, l]));
	cladeNames = clades.map((r) => r.name);
	return languages;
});

export async function getAllLanguages(): Promise<Language[]> {
	return [...(await loadLanguages())];
}

export const getAllDialects: () => Promise<Dialect[]> = once(() =>
	query<Dialect>('SELECT * FROM dialects WHERE lemma_count > 0 ORDER BY name, id')
);

const languageRid = (id: string): number => languagesById.get(id)?.rid ?? -1;

/** Rids of the languages for which one of these fields contains the text. */
function languagesMatching(
	fields: ('id' | 'name' | 'language' | 'dialect' | 'clade')[],
	needle: string,
	relaxed: boolean
): number[] {
	return [...languagesByRid.values()]
		.filter((l) => fields.some((field) => unicodeSearchIncludes(l[field] ?? '', needle, relaxed)))
		.map((l) => l.rid);
}

// ---- tags, cognate sets and references ------------------------------------

/** Rows of a small table that many words share. Each is read once and kept. */
function sharedRows<T>(columns: string, table: string) {
	type Row = T & { rid: number };
	const known = new Map<number, Row>();
	const read = async (rest: string, params: unknown[] = []): Promise<Row[]> => {
		const rows = await query<Row>(`SELECT rowid AS rid, ${columns} FROM ${table} ${rest}`, params);
		for (const row of rows) known.set(row.rid, row);
		return rows;
	};
	return {
		get: (rid: number | null | undefined): Row | undefined => known.get(rid ?? 0),
		/** Make `get` answer for these rows. */
		load: async (rids: Iterable<number | null | undefined>): Promise<void> => {
			const missing = unique(rids).filter((rid) => !known.has(rid));
			if (missing.length) await read(`WHERE rowid IN ${IN_JSON}`, [jsonList(missing)]);
		},
		all: once(() => read('ORDER BY rowid'))
	};
}
const tags = sharedRows<{ txt: string; forms: number }>('txt, forms', 'tags');
const cognatesets = sharedRows<{ txt: string }>('txt', 'cogsets');
const references = sharedRows<Reference>('*', '"references"');
const citedTexts = sharedRows<CitedText & { words: number; firsts: number }>(
	'id, title, author, year_from AS "from", year_to AS "to", circa, words, firsts',
	'cited_texts'
);

const tagsOf = (blob: Uint8Array | null): string[] => readVarints(blob).map((rid) => tags.get(rid)?.txt ?? '');
/** Words with a tag that passes the test. */
async function tagsWhere(test: (tag: string) => boolean): Promise<Filter> {
	return { list: 'tags', has: (await tags.all()).filter((tag) => test(tag.txt)).map((tag) => tag.rid) };
}
async function referencesWhere(test: (reference: Reference) => boolean): Promise<number[]> {
	return (await references.all()).filter(test).map((r) => r.rid);
}

/** The part of a reference that travels with a citation of it. */
function citedReference(rid: number, locator: string | null | undefined): Reference | null {
	const r = references.get(rid);
	if (!r) return null;
	return {
		id: r.id,
		short: r.short,
		source: r.source,
		progress: r.progress,
		provenance: r.provenance,
		editor: r.editor,
		ocr: r.ocr,
		lemma_count: r.lemma_count,
		unetymologised_count: r.unetymologised_count,
		locator: locator || undefined
	};
}

// ---- word rows ------------------------------------------------------------

/** Lemma plus the internal fields every row carries. */
type HLemma = Lemma & { rid: number; citations: Citation[]; childRids: number[] };

/** Fetch everything these rows point at, then rebuild the shape components use. */
async function hydrate(rows: RawLem[]): Promise<HLemma[]> {
	await Promise.all([
		loadLanguages(),
		loadIds(rows.flatMap((r) => [r.rid, r.origin_rid, r.link_rid])),
		tags.load(rows.flatMap((r) => readVarints(r.tags))),
		cognatesets.load(rows.map((r) => r.cogset_rid)),
		references.load(rows.flatMap((r) => readVarints(r.refs)))
	]);
	const context = {
		id: idOf,
		languageId: (rid: number) => languagesByRid.get(rid)?.id ?? '',
		tag: (rid: number) => tags.get(rid)?.txt ?? '',
		cognateset: (rid: number) => cognatesets.get(rid)?.txt ?? '',
		cladeNames
	};
	return rows.map((row) => {
		const lemma = hydrateLem(row, context) as unknown as HLemma;
		lemma.language = languagesByRid.get(row.lang_rid ?? 0);
		lemma.references = referencesOf(lemma.citations);
		return lemma;
	});
}

/** One item per reference, its locators joined, by label. */
function referencesOf(citations: Citation[]): Reference[] {
	const byRef = new Map<number, Reference>();
	for (const { ref, locator } of citations) {
		const known = byRef.get(ref);
		if (known) {
			if (locator && !known.locator?.split('; ').includes(locator))
				known.locator = [known.locator, locator].filter(Boolean).join('; ');
			continue;
		}
		const reference = citedReference(ref, locator);
		if (reference) byRef.set(ref, reference);
	}
	return [...byRef.values()].sort((a, b) => (a.short ?? '').localeCompare(b.short ?? ''));
}

/** What to attach to words besides their languages and references. */
interface Extras {
	/** `origin_lemma`: the word each comes from */
	origins?: boolean;
	/** `sub_count` and `reflex_sub_count`: how many loans and descendants of its own each has */
	subCounts?: boolean;
	/** `variants`: its variant forms */
	variants?: boolean;
	/** `dates`: the texts that it is cited from */
	dates?: boolean;
}

/** The words with these rids, in the order given. */
async function lemmasByRids(rids: number[], extras: Extras = {}): Promise<HLemma[]> {
	if (!rids.length) return [];
	const [rows, far] = await Promise.all([
		query<RawLem>(`SELECT ${LEM_COLUMNS} FROM lem WHERE rid IN ${IN_JSON}`, [jsonList(rids)], rids),
		extras.origins ? farOrigins(rids) : new Map<number, LinkedWord>(),
		loadIds(rids)
	]);
	for (const r of rows) if (far.has(r.rid)) remember(r.origin_rid!, far.get(r.rid)!.id);
	const [lemmas, near, dependents, dates] = await Promise.all([
		hydrate(rows),
		extras.origins ? linkedWords(rows.map((r) => (far.has(r.rid) ? null : r.origin_rid))) : null,
		extras.subCounts || extras.variants ? dependentsOf(rows, !!extras.variants) : null,
		extras.dates ? datesOf(rids) : null
	]);
	if (near)
		lemmas.forEach((l, i) => {
			const origin = far.get(l.rid) ?? near.get(rows[i].origin_rid ?? 0);
			l.origin_lemma = origin ? linkedLemma(origin) : null;
		});
	if (dependents)
		for (const l of lemmas) {
			const related = (relation: number) => l.childRids.filter((rid) => dependents.relations.get(rid) === relation);
			l.sub_count = related(REL_BORROWED).length;
			l.reflex_sub_count = related(REL_REFLEX).length;
			if (extras.variants) l.variants = related(REL_VARIANT).map((rid) => dependents.variants.get(rid)!);
		}
	if (dates) for (const l of lemmas) l.dates = dates.get(l.rid);
	const byRid = new Map(lemmas.map((l) => [l.rid, l]));
	return rids.map((rid) => byRid.get(rid)).filter((l): l is HLemma => !!l);
}

/** Every text that some word is cited from, in the order of their dates, with the number of words. */
export const getCitedTexts = async () => (await citedTexts.all()).filter((text) => text.words);

/** The texts that these words are cited from. Words without any are missing. */
async function datesOf(rids: number[]): Promise<Map<number, TextDates>> {
	type Row = { rid: number; texts: Uint8Array; year_from: number | null; year_to: number | null };
	const [rows] = await Promise.all([
		query<Row>(`SELECT * FROM attestations WHERE rid IN ${IN_JSON}`, [jsonList(rids)], rids),
		citedTexts.all()
	]);
	return new Map(
		rows.map(({ rid, year_from, year_to, texts }) => {
			const cited = readVarints(texts).map((text) => citedTexts.get(text)!);
			const dated = cited.filter(({ to }) => to !== null);
			const first = (year: 'from' | 'to') => (dated.length ? Math.min(...dated.map((text) => text[year]!)) : null);
			return [rid, { from: year_from ?? first('from'), to: year_to ?? first('to'), texts: cited }];
		})
	);
}

/** The texts that the dictionaries cite these words from, and the years of the first citation. Takes
 *  public ids. Words for which no text is known are missing, and years are null if none has a date. */
export async function getTextDates(ids: string[]): Promise<Map<string, TextDates>> {
	const rids = await Promise.all(ids.map((id) => ridById.get(id) ?? findWord(id)));
	const dates = await datesOf(unique(rids));
	return new Map(ids.flatMap((id, i) => (dates.has(rids[i]!) ? [[id, dates.get(rids[i]!)!]] : [])));
}

/** How each child of these words is related to it, and the variants among them. */
async function dependentsOf(rows: RawLem[], withVariants: boolean) {
	const children = await columnsOf(rows.flatMap((r) => readChildren(r.rid, r.children)), ['flags']);
	const relations = new Map([...children].map(([rid, { flags }]) => [rid, flags & RELATION]));
	const variants = withVariants ? await lemmasByRids(withRelation(children, [REL_VARIANT])) : [];
	return { relations, variants: new Map(variants.map((v) => [v.rid, v])) };
}

/** The same for headwords, plus what the headword list shows beside them. */
async function headsByRids(rids: number[]): Promise<HLemma[]> {
	if (!rids.length) return [];
	type HeadRow = RawLem & {
		id: string;
		variant_forms: string | null;
		ocr_variant_forms: string | null;
		ancestry: string | null;
		derived_count: number;
		compared: number;
	};
	const [rows, comparisons] = await Promise.all([
		query<HeadRow>(
			`SELECT h.rid, m.id, h.word, h.gloss, m.native, m.phonemic, m.notes, h.lang_rid, h.origin_rid,
			        m.etymon_rid, m.link_rid, m.cogset_rid, m.clades_mask, h.counts, h.flags, h.tags,
			        h.refs, m.locs, h.children, h.variant_forms, m.ocr_variant_forms, m.ancestry,
			        m.derived_count, h.compared
			   FROM heads h JOIN heads_more m ON m.rid = h.rid WHERE h.rid IN ${IN_JSON}`,
			[jsonList(rids)],
			rids
		),
		comparisonsOf(rids)
	]);
	for (const row of rows) remember(row.rid, row.id);
	const lemmas = await hydrate(rows);
	lemmas.forEach((lemma, i) => {
		const row = rows[i];
		lemma.derived_count = row.derived_count;
		lemma.variant_forms = row.variant_forms;
		lemma.ocr_variant_forms = row.ocr_variant_forms;
		lemma.ancestry = row.ancestry ? [JSON.parse(row.ancestry) as AncestorRef[]] : [];
		lemma.comparisons = comparisons.get(row.rid) ?? [];
	});
	const byRid = new Map(lemmas.map((l) => [l.rid, l]));
	return rids.map((rid) => byRid.get(rid)).filter((l): l is HLemma => !!l);
}

/** Descendants of a word (words, variants and loans whose origin it is), in display order. */
async function childrenOf(rid: number): Promise<number[]> {
	const row = await queryOne<{ children: Uint8Array | null }>(
		'SELECT children FROM lem_core WHERE rid = ?',
		[rid],
		[rid]
	);
	return readChildren(rid, row?.children);
}

/** Some columns of these words, by rid in display order: much less to fetch than the whole words. */
async function columnsOf<K extends keyof RawLem>(
	rids: Iterable<number | null>,
	columns: readonly K[],
	from: From = 'lem'
): Promise<Map<number, Pick<RawLem, K | 'rid'>>> {
	const wanted = unique(rids).sort((a, b) => a - b);
	if (!wanted.length) return new Map();
	const read = await cells(from, wanted, [...columns]);
	const values = columns.map((name) => {
		const column = read[name];
		if (Array.isArray(column)) return column;
		return wanted.map((_, i) => column.bytes.subarray(column.starts[i], column.starts[i + 1]));
	});
	return new Map(
		wanted.map((rid, i) => {
			const row: Record<string, unknown> = { rid };
			columns.forEach((name, c) => (row[name] = values[c][i]));
			return [rid, row as Pick<RawLem, K | 'rid'>];
		})
	);
}

/** The rids among these that are related to their origin in one of these ways, in display order. */
function withRelation(words: Map<number, { flags: number }>, relations: number[]): number[] {
	return [...words]
		.filter(([, { flags }]) => relations.includes(flags & RELATION))
		.map(([rid]) => rid)
		.sort((a, b) => a - b);
}

// ---- meanings -------------------------------------------------------------

/** Every concept, light enough for the atlas's picker. */
export interface ConceptPick {
	id: number;
	name: string;
	category: string;
	etyma_count: number;
	lang_count: number;
	form_count: number;
}
const concepts = sharedRows<ConceptPick>('id, name, category, etyma_count, lang_count, form_count', 'concepts');

export async function getConceptList(): Promise<ConceptPick[]> {
	return [...(await concepts.all())].sort(
		(a, b) => b.form_count - a.form_count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
	);
}

/** Reflexes of one etymon that match a given concept — the inline expansion on the concepts view. */
export async function getConceptReflexes(entryId: string, conceptId: string): Promise<Lemma[]> {
	const [entryRid, forms] = await Promise.all([
		currentRid(entryId),
		queryOne<{ data: Uint8Array }>('SELECT data FROM concept_forms WHERE concept_id = ?', [conceptId])
	]);
	if (!entryRid || !forms) return [];
	const family = new Set([entryRid, ...(await childrenOf(entryRid))]);
	const rows = await lemmasByRids(readDeltas(forms.data).filter((rid) => family.has(rid)));
	return rows.filter(
		(l) => l.relation !== 'unlinked' && !l.redirect_to && (l.rid !== entryRid || !l.origin_lemma_id)
	);
}

/** The words that one language has for a meaning, with their origins and sources. */
export async function getWordsForMeaning(conceptId: number, languageId: string): Promise<Lemma[]> {
	const [forms] = await Promise.all([
		queryOne<{ data: Uint8Array }>('SELECT data FROM concept_forms WHERE concept_id = ?', [conceptId]),
		loadLanguages()
	]);
	if (!forms) return [];
	const { rids } = await select({
		from: 'lem',
		where: { all: [{ rows: readDeltas(forms.data) }, { listed: 'lang_lex', owners: [languageRid(languageId)] }] }
	});
	return lemmasByRids([...rids], { origins: true });
}

/** Words by their rows in the database, by which the packed word lists of the languages name them. */
export const getWordsByRow = (rids: number[]): Promise<Lemma[]> => lemmasByRids(rids, { origins: true });

// ---- filters ---------------------------------------------------------------

type Mode = 'reflexes' | 'entries' | 'lexicon';

/** Everything a list can be sorted by. Language columns sort by the rank of the language. */
function sortOrder(params: ListParams): Order | undefined {
	const [direction, name] = (params.sort ?? '').trim().split('-');
	if (direction !== 'asc' && direction !== 'desc') return undefined;
	const descending = direction === 'desc';
	const byLanguage = (key: (l: Language) => string | number | null): Order => {
		const keys = [...languagesByRid].map(([rid, l]) => ({ rid, key: key(l) }));
		const sorted = [...new Set(keys.map((k) => k.key))]
			.filter((k) => k != null)
			.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
		const rank = new Map<string | number | null, number>(sorted.map((k, i) => [k, i + 1])); // 0 = none
		const ranks: number[] = [];
		for (const { rid, key } of keys) ranks[rid] = rank.get(key) ?? 0;
		return { column: 'lang_rid', descending, ranks: Array.from(ranks, (r) => r ?? 0) };
	};
	switch (name) {
		case 'word':
		case 'gloss':
		case 'notes':
			return { column: name, descending };
		case 'origin':
			return { column: 'rid', descending };
		case 'lang':
			return byLanguage((l) => l.name);
		case 'clade':
			return byLanguage((l) => l.clade);
		case 'reflexes':
			return byLanguage((l) => l.lemma_count);
		case 'nreflex':
			return { column: 'counts', descending, div: COUNT_STEP };
		case 'nlang':
			return { column: 'counts', descending, mod: COUNT_STEP };
		case 'nderived':
			return { column: 'derived_edges', descending };
		default:
			return undefined;
	}
}

const flagged = (flag: number): Filter => ({ number: 'flags', mask: flag, in: [flag] });
const LINKED_TO_NOTHING: Filter = { number: 'flags', mask: ANY_LINK, in: [REL_UNLINKED] };
const contains = (column: string, needle: string, relaxed: boolean): Filter => ({
	text: column,
	contains: needle,
	fold: relaxed
});
/** Words whose origin passes a filter on headwords. */
const originIs = (origin: Filter): Filter => ({ origin });
const inLanguages = (rids: number[]): Filter => ({ number: 'lang_rid', in: rids });

/** Whole-token tag match. */
const tagged = (token: string): Promise<Filter> => tagsWhere((tag) => tag === token);

/** The toolbar search is deliberately broader than the Word column filter: it follows the visible
 *  columns of each table. */
async function globalSearch(needle: string, mode: Mode, relaxed: boolean): Promise<Filter> {
	const [exactRid, taggedSo, sources] = await Promise.all([
		currentRid(needle).then((rid) => rid ?? currentRid(needle.toLocaleLowerCase())),
		tagsWhere((tag) => [tag, tagLabel(tag)].some((value) => unicodeSearchIncludes(value, needle, relaxed))),
		referencesWhere((reference) => unicodeSearchIncludes(referenceLabel(reference), needle, relaxed)),
		loadLanguages()
	]);
	const languages = languagesMatching(['id', 'name', 'language', 'dialect', 'clade'], needle, relaxed);
	const any: Filter[] = [contains('word', needle, relaxed), contains('gloss', needle, relaxed), taggedSo];
	if (exactRid) any.push({ rows: [exactRid] });

	if (mode !== 'entries') {
		any.push(contains('phonemic', needle, relaxed), contains('notes', needle, relaxed));
		// The own-language column is hidden in a per-language lexicon.
		if (mode !== 'lexicon' && languages.length) any.push({ listed: 'lang_lex', owners: languages });
		if (sources.length) any.push({ listed: 'ref_lex', owners: sources });
		any.push({ origin: { any: [contains('word', needle, relaxed), inLanguages(languages)] } });
		if (exactRid) any.push({ origin: { rows: [exactRid] } });
		return { any };
	}

	if (languages.length) any.push(inLanguages(languages));
	if (sources.length) any.push({ list: 'refs', has: sources });
	// Variant forms, ancestry, and comparison words are rendered into the Etymology/Entry cells.
	any.push(contains('variant_forms', needle, relaxed), ...(await etymologySearch(needle, relaxed, exactRid)));
	// Count columns are text from a user's point of view: "1200" and the rendered "1,200" both match.
	const digits = needle.replaceAll(',', '');
	if (/^\d+$/.test(digits))
		any.push(
			{ digits: 'counts', mod: COUNT_STEP, contains: digits },
			{ digits: 'counts', div: COUNT_STEP, contains: digits },
			{ all: [{ digits: 'derived_edges', contains: digits }, { not: { number: 'derived_edges', in: [0] } }] }
		);
	return { any };
}

/** Headwords whose ancestors or cross-family comparisons match. */
async function etymologySearch(needle: string, relaxed: boolean, exactRid: number | null): Promise<Filter[]> {
	const any: Filter[] = [
		contains('parent_words', needle, relaxed),
		{ list: 'parent_langs', has: languagesMatching(['name', 'language', 'dialect'], needle, relaxed) },
		contains('comparison_words', needle, relaxed)
	];
	if (exactRid) {
		const [children, derived, compared] = await Promise.all([
			childrenOf(exactRid),
			childEdges([exactRid]),
			comparisonsOf([exactRid])
		]);
		any.push({ rows: [...children, ...derived.filter(isFormation).map((e) => e.child)] });
		const others = (compared.get(exactRid) ?? []).map((c) => ridById.get(c.other_id)!);
		if (others.length) any.push({ rows: others });
	}
	return any;
}

async function filtersOf(p: ListParams, mode: Mode): Promise<Filter[]> {
	await loadLanguages();
	const relaxed = !!p.relaxed;
	const filters: Filter[] = [];
	const typed = (value: string | undefined): string | null => {
		const text = (value ?? '').trim();
		return text.length >= MIN_SEARCH_CHARS ? text : null;
	};
	const languages = (rids: number[]): Filter =>
		mode === 'entries' ? inLanguages(rids) : { listed: 'lang_lex', owners: rids };
	const sources = (rids: number[]): Filter =>
		mode === 'entries' ? { list: 'refs', has: rids } : { listed: 'ref_lex', owners: rids };

	const global = typed(p.word);
	if (global) filters.push(await globalSearch(global, mode, relaxed));
	// Unlike the toolbar's broad `word` search, this filter is scoped to the row's own form.
	for (const [value, column] of [[p.form, 'word'], [p.gloss, 'gloss'], [p.notes, 'notes']] as const) {
		const needle = typed(value);
		if (needle) filters.push(contains(column, needle, relaxed));
	}
	const etymology = mode === 'entries' ? typed(p.etymology) : null;
	if (etymology) {
		const exactRid = (await currentRid(etymology)) ?? (await currentRid(etymology.toLocaleLowerCase()));
		filters.push({ any: await etymologySearch(etymology, relaxed, exactRid) });
	}
	if (p.lang?.trim()) filters.push(languages(languagesMatching(['name'], p.lang.trim(), relaxed)));
	if (p.clade?.trim()) filters.push(languages(languagesMatching(['clade'], p.clade.trim(), relaxed)));
	const ownLanguage = p.origin_lang?.trim();
	if (ownLanguage)
		filters.push(ownLanguage.startsWith('dialect:') ? await tagged(ownLanguage) : languages([languageRid(ownLanguage)]));
	const etymonLanguage = p.etymon_lang?.trim();
	if (etymonLanguage)
		filters.push(
			originIs(etymonLanguage.startsWith('dialect:') ? await tagged(etymonLanguage) : inLanguages([languageRid(etymonLanguage)])
			)
		);
	if (p.etymon_langs?.trim())
		filters.push(originIs(inLanguages(p.etymon_langs.split(',').map(languageRid))));
	if (p.unetymologised) filters.push(LINKED_TO_NOTHING);
	if (p.dialect?.trim()) filters.push(await tagged(p.dialect.trim()));
	const origin = typed(p.origin);
	if (origin) filters.push(originIs(contains('word', origin, relaxed)));
	if (p.source?.trim()) {
		const needle = p.source.trim();
		filters.push(
			sources(
				await referencesWhere((r) =>
					[r.id, r.short, r.source, r.editor].some((field) => unicodeSearchIncludes(field ?? '', needle, relaxed))
				)
			)
		);
	}
	if (p.source_ids?.trim()) {
		const ids = new Set(p.source_ids.split(',').filter(Boolean));
		filters.push(sources(await referencesWhere((r) => ids.has(r.id))));
	}
	// tags: whole-token match (AND across the selected tags)
	for (const tag of p.tags?.trim().split(/\s+/).filter(Boolean) ?? []) filters.push(await tagged(tag));
	if (mode === 'entries') {
		// root nodes only: entries not derived from any other etymon
		if (p.rootsOnly) filters.push({ number: 'parents', in: [0] });
		// Either endpoint can be the current entry: the claim may have been printed in DEDR or CDIAL.
		if (p.crossFamilyOnly) filters.push({ not: { number: 'compared', in: [0] } });
	}
	// CDIAL section-forms only (precomputed flag; ids like `<etymon>-<n>`)
	if (p.sectionsOnly) filters.push(flagged(FLAG_SECTION));
	return filters;
}

/** What makes a row belong on the headword list in the first place. */
function entryKind(params: ListParams, conceptId?: string): Filter {
	if (params.loanSourcesOnly) return flagged(FLAG_LOAN_SOURCE);
	if (params.sectionsOnly) return flagged(FLAG_SECTION);
	if (conceptId) return { not: { number: 'flags', mask: RELATION, in: [REL_UNLINKED] } };
	return flagged(FLAG_ENTRY);
}
const NOT_REDIRECT: Filter = { not: { redirect: true } };

/** Same search, field filters, entry types and Unicode matching as the Entries toolbar. */
async function soundAncestors(proto: string, params: ListParams): Promise<number[]> {
	const filters = await filtersOf(params, 'entries');
	const { rids } = await select({
		from: 'heads',
		where: { all: [inLanguages([languageRid(proto)]), NOT_REDIRECT, entryKind(params), ...filters] }
	});
	return [...rids];
}
export async function getSoundAncestorIds(proto: string, params: ListParams): Promise<string[]> {
	await loadLanguages();
	return publicIds(await soundAncestors(proto, params));
}

// ---- list views (reflexes / entries / language lexicon) ------------------

export interface ListResult {
	rows: Lemma[];
	count: number;
	page: number;
}

interface ListOpts {
	mode: Mode;
	languageId?: string;
	referenceId?: string;
	textId?: string; // the words that are cited from this text, each with its dates
	conceptId?: string; // restrict to entries expressing this Concepticon concept
	params: ListParams;
	withOrigin?: boolean; // attach origin_lemma (not in mode 'entries')
}

export async function fetchLemmaList(opts: ListOpts): Promise<ListResult> {
	const { mode, languageId, referenceId, textId, conceptId, params } = opts;
	const page = Math.max(1, params.page ?? 1);
	const offset = (page - 1) * PAGE_SIZE;
	const [filters] = await Promise.all([filtersOf(params, mode), loadLanguages()]);
	const order = sortOrder(params);

	let count: number;
	let rids: number[];
	let matches: Map<number, { forms: number; langs: number }> | null = null;
	const plain = !filters.length && !order && !conceptId && !params.loanSourcesOnly;
	if (plain && (mode !== 'reflexes' || referenceId || textId)) {
		// An unfiltered list is stored, in parts, so only the part with this page is read.
		const [table, owner, total] = await storedList(opts);
		count = total;
		rids = await listPage(table, owner, offset);
	} else if (plain) {
		const meta = await metadata();
		count = meta.total_lexicon;
		rids = await allWordsPage(offset);
	} else {
		const all: Filter[] = [NOT_REDIRECT];
		if (mode === 'entries') all.push(entryKind(params, conceptId));
		if (mode === 'lexicon' && languageId) all.push({ listed: 'lang_lex', owners: [languageRid(languageId)] });
		if (referenceId) all.push({ listed: 'ref_lex', owners: await referencesWhere((r) => r.id === referenceId) });
		if (textId) {
			const { rid } = await textWithId(textId);
			all.push({ listed: params.earliestOnly ? 'text_firsts' : 'text_lex', owners: [rid] });
		}
		if (conceptId) {
			matches = await conceptEtyma(conceptId);
			all.push({ rows: [...matches.keys()] });
		}
		const everything = !!matches && !order; // sorted here, by how many words match the concept
		const found = await select({
			from: mode === 'entries' ? 'heads' : 'lem',
			where: { all: [...all, ...filters] },
			order,
			...(everything ? {} : { offset, limit: PAGE_SIZE })
		});
		count = found.count;
		rids = [...found.rids];
		if (matches && everything) {
			const forms = (rid: number) => matches!.get(rid)?.forms ?? 0;
			rids = rids.sort((a, b) => forms(b) - forms(a) || a - b).slice(offset, offset + PAGE_SIZE);
		}
	}

	const rows = await (mode === 'entries'
		? headsByRids(rids)
		: lemmasByRids(rids, { origins: opts.withOrigin, subCounts: true, dates: !!textId }));
	if (matches)
		for (const r of rows) {
			r.concept_match = matches.get(r.rid)?.forms ?? 0;
			r.lang_count = matches.get(r.rid)?.langs ?? 0;
		}
	return { rows, count, page };
}

// ---- words by the parts of their entries -----------------------------------

/** Words that are spelled like the typed one or begin like it, however it is typed, and among them
 *  those that are spelled like the whole of it. */
function spelled(typed: string): { like: Filter; same?: Filter } {
	const spellings = typedSpellings(typed);
	if (!spellings.length) {
		// digits, a sign such as ə, or the script of a language, in which no mark may be left out
		const own = (at?: 'whole'): Filter => ({ text: 'native', contains: typed.normalize('NFC'), fold: false, at });
		return /\p{L}/u.test(typed) ? { like: { any: [contains('word', typed, true), own()] }, same: own('whole') } : { like: contains('word', typed, true) };
	}
	const spelt = (at: 'start' | 'whole'): Filter => ({
		any: spellings.map((spelling) => ({ text: 'word', contains: spelling, fold: 'loose', at }))
	});
	return { like: spelt('start'), same: spelt('whole') };
}

/** The meaning of this name, among those that have a page of their own. */
async function meaningNamed(typed: string): Promise<ConceptPick | undefined> {
	const wanted = typed.toLowerCase().replace(/^(to|an?|the) /, '');
	return (await concepts.all()).find(({ name }) => name.toLowerCase() === wanted);
}

/** One entry, source or language can be named by its id, as in ‘ghōṭa [4516]’. */
const idNamed = (typed: string): string | undefined => /\[([^\]]+)\]$/.exec(typed)?.[1];

/** Words in the languages that a typed name means, or else in the dialects of this name. */
async function spokenIn(typed: string): Promise<Filter> {
	const id = idNamed(typed);
	const all = await loadLanguages();
	const languages = id ? all.filter((language) => language.id === id) : namedLanguages(typed, all);
	if (languages.length) return { listed: 'lang_lex', owners: languages.map(({ rid }) => rid) };
	const fits = startsWord(typed);
	const dialects = new Set((await getAllDialects()).filter(({ name }) => fits(name)).map(({ token }) => token));
	return tagsWhere((tag) => dialects.has(tag));
}

/** Words whose origin is spelled like this, or is a word of a language of this name. */
async function comesFrom(typed: string): Promise<Filter> {
	const id = idNamed(typed);
	if (id) return originIs({ rows: unique([await currentRid(id)]) });
	const languages = namedLanguages(typed, await loadLanguages());
	return originIs({ any: [spelled(typed).like, inLanguages(languages.map(({ rid }) => rid))] });
}

/** Words that these sources have: one of exactly this name, or else all whose name or, if there is
 *  none, whose title has it. */
async function recordedBy(typed: string): Promise<Filter> {
	const id = idNamed(typed);
	const fits = startsWord(typed);
	const all = (await references.all()).map((reference) => ({ ...reference, name: referenceLabel(reference) }));
	const tests: ((source: (typeof all)[number]) => boolean)[] = [
		(source) => (id ? source.id === id : source.name.toLowerCase() === typed.toLowerCase()),
		(source) => fits(`${source.name} ${source.id}`),
		(source) => fits(plainText(source.source ?? ''))
	];
	const found = tests.reduce<typeof all>((found, test) => (found.length ? found : all.filter(test)), []);
	return { listed: 'ref_lex', owners: found.map(({ rid }) => rid) };
}

async function linkedAs(link: Link): Promise<Filter> {
	const relation = (relation: number): Filter => ({ number: 'flags', mask: RELATION, in: [relation] });
	if (link === 'old') return flagged(FLAG_ENTRY);
	if (link === 'lent') return flagged(FLAG_LOAN_SOURCE);
	if (link === 'built') return flagged(FLAG_BUILT);
	if (link === 'unlinked') return LINKED_TO_NOTHING;
	const loans = await tagsWhere(isLoanTag);
	return link === 'borrowed' ? { any: [relation(REL_BORROWED), loans] } : { all: [relation(REL_REFLEX), { not: loans }] };
}

const trimmed = (search: WordSearch) =>
	Object.fromEntries(Object.entries(search).map(([key, text]) => [key, text.trim()])) as WordSearch;

/** What a search asks of the words, of all or of those from one source, and what those that fit it
 *  best have besides. */
async function asked(typed: WordSearch, of?: string): Promise<{ where: Filter; best: Filter[]; meaning?: ConceptPick }> {
	const all: Filter[] = [NOT_REDIRECT];
	const best: Filter[] = [];
	if (of) all.push({ listed: 'ref_lex', owners: await referencesWhere(({ id }) => id === of) });
	if (typed.word) {
		const { like, same } = spelled(typed.word);
		// gaon, too, is a way to write gā̃o
		const nasal = /^(.*[aeiou])n$/i.exec(typed.word)?.[1];
		const other = same && nasal && (await select({ from: 'lem', where: same, limit: 0 })).count < 10 && spelled(nasal).same;
		all.push(other ? { any: [like, other] } : like);
		if (same) best.push(other ? { any: [same, other] } : same);
	}
	const meaning = typed.meaning || typed.any ? await meaningNamed(typed.meaning || typed.any) : undefined;
	const meant = meaning && (await queryOne<{ data: Uint8Array }>('SELECT data FROM concept_forms WHERE concept_id = ?', [meaning.id]));
	if (typed.meaning) {
		all.push({ text: 'gloss', contains: typed.meaning, fold: true, at: 'word' });
		if (meant) best.push({ rows: readDeltas(meant.data) });
	}
	if (typed.any) {
		const { like, same } = spelled(typed.any);
		all.push({ any: [like, await globalSearch(typed.any, 'reflexes', true)] });
		best.push({ any: [...(same ? [same] : []), { rows: readDeltas(meant?.data) }] });
	}
	all.push(
		...(await Promise.all([
			typed.language ? spokenIn(typed.language) : null,
			typed.from ? comesFrom(typed.from) : null,
			typed.kind ? linkedAs(typed.kind as Link) : null,
			typed.source ? recordedBy(typed.source) : null
		])).filter((filter) => filter !== null)
	);
	if (typed.note) {
		const fits = startsWord(typed.note);
		all.push({ any: [{ text: 'notes', contains: typed.note, fold: true, at: 'word' }, await tagsWhere((tag) => fits(tagLabel(tag)))] });
	}
	return { where: { all }, best, meaning };
}

/** So many words at most are put in order by their families. */
const MOST_IN_FAMILIES = 50_000;
/**
 * The found words, those from one older word together behind it. The older words with the most words
 * that fit best come first, then the words that fit best and have no known origin, and then the rest
 * in the same way.
 */
function byFamily({ rids, numbers: { family } }: Columns, best: Set<number>): number[] {
	const size = new Map<number, { best: number; words: number }>();
	rids.forEach((rid, i) => {
		const n = size.get(family[i]) ?? { best: 0, words: 0 };
		n.words++;
		if (best.has(rid)) n.best++;
		size.set(family[i], n);
	});
	const keys = Array.from(rids, (rid, i) => {
		const fits = best.has(rid);
		const own = family[i] === rid ? 0 : fits ? 1 : 2;
		if (family[i] < 0) return [fits ? 1 : 3, 0, 0, 0, own, rid];
		const n = size.get(family[i])!;
		return [n.best ? 0 : 2, -n.best, -n.words, family[i], own, rid];
	});
	keys.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3] || a[4] - b[4] || a[5] - b[5]);
	return keys.map((key) => key[5]);
}

/** The words that fit a search, all of them or those from one source, some rows at a time. All
 *  words begin with the row `start`, because those before it are not in the order of a dictionary. */
export async function findWords(
	search: WordSearch,
	{ of, order, start = 1, offset, limit }: { of?: string; order: WordOrder; start?: number; offset: number; limit: number }
): Promise<{ count: number; rows: Lemma[]; meaning?: ConceptPick }> {
	await loadLanguages();
	const typed = trimmed(search);
	const searching = Object.values(typed).some(Boolean);
	let count: number;
	let rids: number[];
	let meaning: ConceptPick | undefined;
	if (searching || order !== 'origin') {
		const { where, best, ...more } = await asked(typed, of);
		meaning = more.meaning;
		const sort = { word: 'asc-word', meaning: 'asc-gloss', language: 'asc-lang', origin: '' }[order];
		const found = await select({ from: 'lem', where, order: sortOrder({ sort }), offset, limit });
		[count, rids] = [found.count, [...found.rids]];
		if (order === 'origin' && (typed.word || typed.meaning || typed.from || typed.any) && count <= MOST_IN_FAMILIES) {
			const [words, fitBest] = await Promise.all([
				pluck('lem', where, ['family']),
				best.length ? select({ from: 'lem', where: { all: [where, ...best] } }) : null
			]);
			rids = byFamily(words, new Set(fitBest?.rids)).slice(offset, offset + limit);
		}
	} else if (of) {
		const [table, owner, total] = await storedList({ mode: 'reflexes', referenceId: of, params: {} });
		[count, rids] = [total, await listPage(table, owner, offset, limit)];
	} else {
		const { total_lexicon } = await metadata();
		[count, rids] = [total_lexicon, await allWordsPage(offset, limit, start)];
	}
	return { count, rows: await lemmasByRids(rids, { origins: true }), meaning };
}

/** What the words that fit a search have in common. */
export async function tallyWords(search: WordSearch, of?: string): Promise<WordTally> {
	const { where } = await asked(trimmed(search), of);
	const [languages, sources, { numbers }] = await Promise.all([
		tally(where, 'lang_lex'),
		tally(where, 'ref_lex'),
		pluck('lem', where, ['family']),
		references.all()
	]);
	const count = new Map<number, number>();
	for (const rid of numbers.family) if (rid > 0) count.set(rid, (count.get(rid) ?? 0) + 1);
	const origins = [...count].sort(([a, m], [b, n]) => n - m || a - b).slice(0, 8);
	const known = await linkedWords(origins.map(([rid]) => rid));
	return {
		languages: languages.map(([rid, words]) => ({ id: languagesByRid.get(rid)!.id, name: languagesByRid.get(rid)!.name, words })),
		sources: sources.map(([rid, words]) => ({ id: references.get(rid)!.id, name: referenceLabel(references.get(rid)!), words })),
		origins: origins.map(([rid, words]) => {
			const { id, word, gloss, language } = linkedLemma(known.get(rid)!);
			return { id, name: word, gloss, language: language?.name ?? '', words };
		})
	};
}

const textWithId = async (id: string) =>
	(await citedTexts.all()).find((text) => text.id === id) ?? { rid: -1, words: 0, firsts: 0 };

/** Which stored list an unfiltered view shows, and how long it is. */
async function storedList(opts: ListOpts): Promise<[table: string, owner: number, count: number]> {
	if (opts.referenceId) {
		const [owner = -1] = await referencesWhere((r) => r.id === opts.referenceId);
		const row = await queryOne<{ forms: number }>('SELECT forms FROM ref_stats WHERE ref_rid = ?', [owner]);
		return ['ref_lex', owner, row?.forms ?? 0];
	}
	if (opts.textId) {
		const { rid, words, firsts } = await textWithId(opts.textId);
		return opts.params.earliestOnly ? ['text_firsts', rid, firsts] : ['text_lex', rid, words];
	}
	if (opts.mode === 'lexicon') {
		const language = languagesById.get(opts.languageId ?? '');
		return ['lang_lex', language?.rid ?? -1, language?.lemma_count ?? 0];
	}
	return ['entry_lex', 0, (await metadata()).total_entries];
}

/** One page of a stored list, which may begin in one part and end in the next. */
async function listPage(table: string, owner: number, offset: number, size = PAGE_SIZE): Promise<number[]> {
	const first = Math.floor(offset / LIST_PART);
	const last = Math.floor((offset + size - 1) / LIST_PART);
	const parts = await query<{ data: Uint8Array }>(
		`SELECT data FROM ${table} WHERE part BETWEEN ? AND ? ORDER BY part`,
		[owner * LIST_PART + first, owner * LIST_PART + last]
	);
	const start = offset - first * LIST_PART;
	return parts.flatMap((p) => readDeltas(p.data)).slice(start, start + size);
}

const redirects = once(async () =>
	readDeltas((await queryOne<{ value: Uint8Array }>("SELECT value FROM meta WHERE key = 'redirects'"))?.value)
);
/** Every word is listed in display order except the retired entries that point elsewhere. The list
 *  can begin with a later word; the words before that one then stand at its end. */
async function allWordsPage(offset: number, size = PAGE_SIZE, start = 1): Promise<number[]> {
	const [skipped, { total_lemmas }] = await Promise.all([redirects(), metadata()]);
	const before = start - 1 - skipped.filter((rid) => rid < start).length;
	const from = (before + offset) % (total_lemmas - skipped.length);
	let rid = from + 1;
	let i = 0;
	while (i < skipped.length && skipped[i] <= rid) {
		rid++;
		i++;
	}
	const out: number[] = [];
	for (; out.length < size && rid <= total_lemmas; rid++) {
		if (skipped[i] === rid) i++;
		else out.push(rid);
	}
	return out;
}

/** The headwords whose descendants express a concept, with how many words and languages do. */
async function conceptEtyma(conceptId: string): Promise<Map<number, { forms: number; langs: number }>> {
	const row = await queryOne<{ data: Uint8Array }>('SELECT data FROM concept_etyma WHERE concept_id = ?', [conceptId]);
	const values = readVarints(row?.data);
	const out = new Map<number, { forms: number; langs: number }>();
	for (let i = 0, rid = 0; i < values.length; i += 3)
		out.set((rid += values[i]), { forms: values[i + 1], langs: values[i + 2] });
	return out;
}

// ---- single words ---------------------------------------------------------

export async function getLemma(id: string): Promise<Lemma | null> {
	const rid = await canonicalRid(id);
	if (!rid) return null;
	const [[lemma], texts] = await Promise.all([lemmasByRids([rid], { origins: true }), textsOf(rid)]);
	if (lemma) attachTexts(lemma, texts);
	return lemma ?? null;
}

interface TextRow {
	position: number;
	kind: string;
	format: EntryTextBlock['format'];
	content: string;
	/** 1: part of the plain `etymology`; 2: all of it, and not a block of its own */
	main: number;
	/** the word's citation it belongs to, or else its own */
	cite: number | null;
	ref_rid: number | null;
	locator: string | null;
}
async function textsOf(rid: number): Promise<TextRow[]> {
	const texts = await query<TextRow>(
		`SELECT key % ${SLOTS} AS position, k.txt AS kind, f.txt AS format,
		        COALESCE(texts.txt, (SELECT earlier.txt FROM texts earlier WHERE earlier.key = texts.same_as)) AS content,
		        main, cite, ref_rid, locator
		   FROM ${ofWords('texts')} JOIN text_kinds k ON k.rowid = kind_rid
		   JOIN text_formats f ON f.rowid = format_rid ORDER BY key`,
		[jsonList([rid])],
		[rid]
	);
	await references.load(texts.map((t) => t.ref_rid));
	return texts;
}

function attachTexts(lemma: HLemma, texts: TextRow[]): void {
	const cited = texts.map((t): Citation | null => {
		if (t.cite != null) return lemma.citations[t.cite];
		return t.ref_rid ? { ref: t.ref_rid, locator: t.locator ?? '' } : null;
	});
	const main = texts.filter((t) => t.main);
	if (main.length) lemma.etymology = main.map((t) => t.content).join('<!--addendum-->');
	lemma.text_blocks = texts.flatMap(({ main, position, kind, format, content }, i): EntryTextBlock[] => {
		if (main === 2) return [];
		const reference = references.get(cited[i]?.ref);
		return [
			{
				position,
				kind,
				format,
				content,
				source_id: reference?.id ?? null,
				source_label: reference?.short ?? null,
				source_citation: reference?.source ?? null,
				source_progress: reference?.progress ?? null,
				source_provenance: reference?.provenance ?? null,
				source_editor: reference?.editor ?? null,
				source_ocr: reference?.ocr ?? null,
				source_lemma_count: reference?.lemma_count ?? null,
				source_unetymologised_count: reference?.unetymologised_count ?? null,
				locator: cited[i]?.locator || null
			}
		];
	});
}

/** Every comparison touching any of these entries, from each one's point of view. */
async function comparisonsOf(rids: number[]): Promise<Map<number, CrossFamilyComparison[]>> {
	interface ComparisonRow extends Omit<CrossFamilyComparison, 'reference'> {
		key: number;
		compared_rid: number;
		reference_rid: number;
		locator: string;
		entry_word: string;
		entry_gloss: string;
		entry_lang_rid: number | null;
		compared_id: string;
		compared_word: string;
		compared_gloss: string;
		compared_lang_rid: number | null;
	}
	const out = new Map<number, CrossFamilyComparison[]>();
	if (!rids.length) return out;
	const rows = await query<ComparisonRow>(
		`SELECT * FROM comparisons WHERE key IN (
		    SELECT key FROM ${ofWords('comparisons')} UNION SELECT comparison FROM ${ofWords('compared')})
		 ORDER BY CASE confidence WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, relation, id`,
		[jsonList(rids), jsonList(rids)],
		rids
	);
	await Promise.all([loadLanguages(), references.load(rows.map((r) => r.reference_rid))]);
	const requested = new Set(rids);
	for (const row of rows) {
		const entryRid = wordOfKey(row.key);
		remember(entryRid, row.entry_id);
		remember(row.compared_rid, row.compared_id);
		for (const rid of new Set([entryRid, row.compared_rid])) {
			if (!requested.has(rid)) continue;
			const other = rid === entryRid ? 'compared' : 'entry';
			const language = languagesByRid.get(row[`${other}_lang_rid`] ?? 0);
			const comparison: CrossFamilyComparison = {
				id: row.id,
				entry_id: row.entry_id,
				compared_entry_id: row.compared_id,
				other_id: row[`${other}_id`],
				other_word: row[`${other}_word`],
				other_gloss: row[`${other}_gloss`],
				other_language_id: language?.id ?? null,
				other_language: language?.name ?? null,
				relation: row.relation,
				direction: row.direction,
				confidence: row.confidence,
				evidence: row.evidence,
				reference: { ...citedReference(row.reference_rid, null)!, locator: row.locator }
			};
			out.set(rid, [...(out.get(rid) ?? []), comparison]);
		}
	}
	return out;
}

/** Every article comparison touching this entry, regardless of which dictionary printed it. */
export async function getCrossFamilyComparisons(id: string): Promise<CrossFamilyComparison[]> {
	const rid = await canonicalRid(id);
	return (rid && (await comparisonsOf([rid])).get(rid)) || [];
}

// ---- the etymology graph --------------------------------------------------

/** What pages show of a word that another one is linked to. */
interface LinkedWord {
	id: string;
	word: string | null;
	gloss: string | null;
	lang_rid: number | null;
	origin_rid: number | null;
	counts: number | null;
	flags: number;
}
/** A link other than a word's accepted origin: word formation, or an alternative etymology. It
 *  comes with what pages show of the word at the other end. */
interface Edge extends LinkedWord {
	child: number;
	parent: number;
	kind: number;
	rank: number;
}
const EDGE = 'kind, rank, id, word, gloss, lang_rid, origin_rid, counts, flags';
/** The links of these words to their parents, in their original order. */
async function parentEdges(children: number[]): Promise<(Edge & { pos: number | null; note: string | null })[]> {
	const edges = await query<Edge & { pos: number | null; note: string | null }>(
		`SELECT key / ${SLOTS} AS child, parent_rid AS parent, pos, note, ${EDGE}
		   FROM ${ofWords('edges')} ORDER BY key`,
		[jsonList(children)],
		children
	);
	for (const e of edges) remember(e.parent, e.id);
	return edges;
}
/** The links of these words to their children, in display order of the children. */
async function childEdges(parents: number[]): Promise<Edge[]> {
	const edges = await query<Edge>(
		`SELECT edge / ${SLOTS} AS child, key / ${SLOTS} AS parent, ${EDGE}
		   FROM ${ofWords('edges_down')} ORDER BY edge`,
		[jsonList(parents)],
		parents
	);
	for (const e of edges) remember(e.child, e.id);
	return edges;
}
/** The child is a compound of the parent or derived from it. */
const isFormation = (e: Edge): boolean => (e.kind === KIND_COMPONENT || e.kind === KIND_DERIVED) && e.rank === 1;
const byPosition = (a: { pos: number | null }, b: { pos: number | null }): number => (a.pos ?? 0) - (b.pos ?? 0);

/** The origins of those of these words that are stored far away from them, by the word's rid. */
async function farOrigins(rids: number[]): Promise<Map<number, LinkedWord>> {
	const rows = await query<LinkedWord & { rid: number }>(
		`SELECT rid, id, word, gloss, lang_rid, origin_rid, counts, flags
		   FROM far_origins WHERE rid IN ${IN_JSON}`,
		[jsonList(rids)],
		rids
	);
	return new Map(rows.map((r) => [r.rid, r]));
}
function linkedLemma(word: LinkedWord): LinkedLemma {
	const language = languagesByRid.get(word.lang_rid ?? 0);
	return {
		id: word.id,
		word: word.word ?? '',
		gloss: word.gloss ?? '',
		language_id: language?.id ?? '',
		language,
		relation: RELATION_NAME[word.flags & RELATION] ?? null,
		reflex_count: word.counts === null ? undefined : Math.floor(word.counts / COUNT_STEP),
		lang_count: word.counts === null ? undefined : word.counts % COUNT_STEP,
		ocr: word.flags & FLAG_OCR ? 1 : 0
	};
}
/** What links show, for words that are not at the end of one. */
async function linkedWords(rids: Iterable<number | null>): Promise<Map<number, LinkedWord>> {
	const [words] = await Promise.all([
		columnsOf(rids, ['word', 'gloss', 'lang_rid', 'origin_rid', 'counts', 'flags']),
		loadIds(rids)
	]);
	return new Map([...words].map(([rid, word]) => [rid, { id: idOf(rid), ...word }]));
}
const countsOf = (counts: number | null) => ({
	reflex_count: Math.floor((counts ?? 0) / COUNT_STEP),
	lang_count: (counts ?? 0) % COUNT_STEP
});

export interface EntryGraph {
	ancestors: { id: string; word: string }[];
	derived: { id: string; word: string; gloss: string; reflex_count: number; lang_count: number }[];
}

/** The words an entry is formed from, and those of its own language formed from it. */
export async function getEntryGraph(id: string): Promise<EntryGraph> {
	const rid = await canonicalRid(id);
	if (!rid) return { ancestors: [], derived: [] };
	const [own, up, down] = await Promise.all([columnsOf([rid], ['lang_rid']), parentEdges([rid]), childEdges([rid])]);
	const language = own.get(rid)?.lang_rid;
	const terms = down.filter((e) => isFormation(e) && !e.origin_rid && e.lang_rid === language);
	return {
		ancestors: up
			.filter(isFormation)
			.sort(byPosition)
			.map((e) => ({ id: e.id, word: e.word ?? '' })),
		derived: [...new Map(terms.map((e) => [e.child, e])).values()].map((e) => ({
			id: e.id,
			word: e.word ?? '',
			gloss: e.gloss ?? '',
			...countsOf(e.counts)
		}))
	};
}

/** Walk up the etymology graph from a node, level by level, nearest first: the accepted origin and
 *  the parts a word is formed from. Alternative etymologies stay out of the chain; `getAlternates`
 *  lists them at the node itself. */
export async function getAncestryChain(startId: string): Promise<AncestorRef[][]> {
	const start = await currentRid(startId);
	if (!start) return [];
	const levels: AncestorRef[][] = [];
	const seen = new Set([start]);
	let [words] = await Promise.all([linkedWords([start]), loadLanguages()]);
	for (let depth = 0; depth < 16 && words.size; depth++) {
		const rids = [...words.keys()].sort((a, b) => a - b);
		const origins = unique(rids.map((rid) => words.get(rid)!.origin_rid));
		const [accepted, edges] = await Promise.all([linkedWords(origins), parentEdges(rids)]);
		words = new Map(origins.map((rid) => [rid, accepted.get(rid)!]));
		for (const e of edges.filter(isFormation).sort(byPosition)) words.set(e.parent, e);
		for (const rid of words.keys())
			if (seen.has(rid)) words.delete(rid);
			else seen.add(rid);
		if (!words.size) break;
		levels.push(
			[...words.values()].map((word) => ({
				id: word.id,
				word: word.word ?? '',
				lang: languagesByRid.get(word.lang_rid ?? 0)?.name ?? null,
				kind: word.origin_rid ? 'reflex' : 'entry',
				ocr: !!(word.flags & FLAG_OCR)
			}))
		);
	}
	return levels;
}

export interface DerivedNode {
	id: string;
	word: string;
	gloss: string;
	reflex_count?: number;
	lang_count?: number;
	children: DerivedNode[];
	ocr?: boolean | number;
}

/** The derived-term subtree of an entry (breadth-first, deduped, bounded). Stays within the
 *  root's own language: a compound built on this etymon in a descendant language is one of its
 *  reflexes (see getEntryAlignment's `derivatives`), not a derived term. */
export async function getDerivedTree(rootId: string, maxNodes = 800): Promise<DerivedNode[]> {
	const root = await currentRid(rootId);
	if (!root) return [];
	const [own, firstEdges] = await Promise.all([columnsOf([root], ['lang_rid']), childEdges([root])]);
	const language = own.get(root)?.lang_rid ?? null;
	const placed = new Map<number, DerivedNode>();
	const top: DerivedNode[] = [];
	const seen = new Set([root]);
	let edges = firstEdges;
	for (let depth = 0; depth < 12 && placed.size < maxNodes; depth++) {
		const next: number[] = [];
		for (const e of edges) {
			if (!isFormation(e) || seen.has(e.child) || placed.size >= maxNodes) continue;
			if (e.origin_rid || e.lang_rid !== language) continue;
			seen.add(e.child);
			const { reflex_count, lang_count } = countsOf(e.counts);
			const term: DerivedNode = {
				id: e.id,
				word: e.word ?? '',
				gloss: e.gloss ?? '',
				reflex_count: e.counts == null ? undefined : reflex_count,
				lang_count: e.counts == null ? undefined : lang_count,
				ocr: !!(e.flags & FLAG_OCR),
				children: []
			};
			placed.set(e.child, term);
			(placed.get(e.parent)?.children ?? top).push(term);
			next.push(e.child);
		}
		if (!next.length) break;
		edges = await childEdges(next);
	}
	return top;
}

export interface AlternateEtymon {
	id: string; // proposed parent id
	word: string;
	gloss: string;
	kind: string; // reflex | borrowed | variant
	rank: number;
	note: string | null; // review marker or source attribution
	lang?: string | null;
	isEntry: boolean; // link to /entries vs /reflexes
}

/** Rank>=2 alternate-etymology hypotheses of one node ("also proposed: from X"). */
export async function getAlternates(id: string): Promise<AlternateEtymon[]> {
	const rid = await currentRid(id);
	if (!rid) return [];
	const [edges] = await Promise.all([parentEdges([rid]), loadLanguages()]);
	const KINDS: Record<number, string> = { 1: 'reflex', 2: 'variant', 3: 'borrowed', 5: 'component', 6: 'derived' };
	return edges
		.filter((e) => e.rank >= 2)
		.sort((a, b) => a.rank - b.rank)
		.map((e) => ({
			id: e.id,
			word: e.word ?? '',
			gloss: e.gloss ?? '',
			kind: KINDS[e.kind] ?? String(e.kind),
			rank: e.rank,
			note: e.note,
			lang: languagesByRid.get(e.lang_rid ?? 0)?.name ?? null,
			isEntry: !e.origin_rid
		}));
}

// ---- languages, tags and sources: stored rollups --------------------------

export async function getLanguage(id: string): Promise<Language | null> {
	await loadLanguages();
	return languagesById.get(id) ?? null;
}

interface LanguageStats {
	forms: number;
	unlinked: number;
	tags: Uint8Array;
	refs: Uint8Array;
	origins: Uint8Array;
}
async function languageStats(languageId: string): Promise<LanguageStats | null> {
	await loadLanguages();
	return queryOne<LanguageStats>('SELECT * FROM lang_stats WHERE lang_rid = ?', [languageRid(languageId)]);
}

/** Structured tags attested by at least one row in a language. */
export async function getLanguageTags(languageId: string): Promise<string[]> {
	const rids = readVarints((await languageStats(languageId))?.tags);
	await tags.load(rids);
	return rids.map((rid) => tags.get(rid)!.txt);
}

/** Every structured tag in the corpus with its row count — for the (auto-built) tag filter. */
export async function getAllTags(): Promise<{ tag: string; count: number }[]> {
	return (await tags.all())
		.filter((t) => t.forms)
		.map((t) => ({ tag: t.txt, count: t.forms }))
		.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Dialect-tag definitions retain the geography and Glottolog metadata removed from languages. */
export async function getLanguageDialects(languageId: string): Promise<Dialect[]> {
	return (await getAllDialects()).filter((d) => d.language_id === languageId);
}

export interface OriginSlice {
	lang: string;
	name: string;
	clade: string | null;
	count: number;
	color?: string; // explicit slice colour (used by the references donut; else clade-derived)
	reference?: Reference; // when the slice *is* a source, so a legend can show its pill and card
}
const languageSlice = ([rid, count]: [number, number]): OriginSlice => {
	const l = languagesByRid.get(rid);
	return { lang: l?.id ?? String(rid), name: l?.name ?? String(rid), clade: l?.clade ?? null, count };
};

/** Deterministic distinct colour for a reference slice (no clade to key off). */
function refColor(s: string): string {
	let h = 0;
	for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0;
	return `hsl(${h % 360} 52% 58%)`;
}

/** For one language, the distribution of its reflexes across the references that cite them. */
export async function getReferenceDistribution(languageId: string): Promise<OriginSlice[]> {
	const counts = readPairs((await languageStats(languageId))?.refs);
	await references.load(counts.map(([rid]) => rid));
	return counts
		.map(([rid, count]) => {
			const reference = references.get(rid);
			const name = reference?.short || reference?.id || String(rid);
			return { lang: reference?.id ?? String(rid), name, clade: null, count, color: refColor(name), reference };
		})
		.sort((a, b) => b.count - a.count);
}

/** For one language, the distribution of its reflexes by the language of their immediate origin. */
export async function getOriginLangDistribution(languageId: string): Promise<OriginSlice[]> {
	const stats = await languageStats(languageId);
	const slices = readPairs(stats?.origins).map(languageSlice).sort((a, b) => b.count - a.count);
	if (stats?.unlinked)
		slices.push({ lang: '__unetym', name: 'unetymologised', clade: null, count: stats.unlinked });
	return slices;
}

export async function getReference(id: string): Promise<Reference | null> {
	return (await references.all()).find((r) => r.id === id) ?? null;
}

export async function listReferences(): Promise<Reference[]> {
	return query<Reference>('SELECT * FROM "references" ORDER BY short, id');
}

/** Reference choices for the Source column filters. */
export async function getFilterReferences(): Promise<Reference[]> {
	return [...(await references.all())].sort(
		(a, b) => (a.short || a.id).localeCompare(b.short || b.id) || a.id.localeCompare(b.id)
	);
}

/** Distribution of every lemma cited by one reference over its attested languages. */
export async function getReferenceLanguageDistribution(referenceId: string): Promise<OriginSlice[]> {
	const [row] = await Promise.all([
		queryOne<{ langs: Uint8Array }>(
			'SELECT langs FROM ref_stats WHERE ref_rid = (SELECT rowid FROM "references" WHERE id = ?)',
			[referenceId]
		),
		loadLanguages()
	]);
	return readPairs(row?.langs)
		.map(languageSlice)
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Languages that carry rows in a list view, for the Language column's picker: those with a
 *  headword or loan source, or all with any word. */
export async function getFilterLanguages(mode: 'entries' | 'reflexes'): Promise<Language[]> {
	return (await loadLanguages())
		.filter((l) => (mode === 'entries' ? l.has_heads : l.lemma_count > 0))
		.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

/** Dialects actually present in a list mode, for inclusion beside base languages in its picker. */
export async function getFilterDialects(mode: 'entries' | 'reflexes'): Promise<Dialect[]> {
	return (await getAllDialects()).filter((d) => mode === 'reflexes' || d.entry_count > 0);
}

// ---- entry page: reflexes, variants and alignments ------------------------

export interface EntryReflexes {
	groups: CognateGroup[];
	langGroups: Array<[Language, Lemma[]]>;
	total: number;
}

/** Parse a cognateset key "CODE:label" into its display parts. */
export function parseCognateset(key: string | null): { code: string | null; label: string } {
	if (!key) return { code: null, label: '' };
	const idx = key.indexOf(':');
	if (idx === -1) return { code: null, label: key };
	return { code: key.slice(0, idx), label: key.slice(idx + 1) };
}

/** Variant forms of a node: head variants of an entry and alternates of a reflex are one shape. */
export async function getEntryVariants(entryId: string): Promise<Lemma[]> {
	const rid = await currentRid(entryId);
	if (!rid) return [];
	const children = await columnsOf(await childrenOf(rid), ['flags']);
	return lemmasByRids(withRelation(children, [REL_VARIANT]));
}
export const getReflexVariants = getEntryVariants;

/** Words borrowed from this one. */
export async function getBorrowedReflexes(reflexId: string): Promise<Lemma[]> {
	const rid = await currentRid(reflexId);
	if (!rid) return [];
	const children = await columnsOf(await childrenOf(rid), ['flags']);
	return lemmasByRids(withRelation(children, [REL_BORROWED]));
}

/**
 * The words that may be reflexes of an entry or formed from it. `sort` tells which are: the
 * reflexes, and the forms of other languages that are built on the entry.
 * `secondary` reflexes have their accepted etymon elsewhere but carry an alternative etymology
 * that leads here.
 */
async function descendantsOf(entryRid: number) {
	const [own, children, edges] = await Promise.all([
		columnsOf([entryRid], ['lang_rid']),
		childrenOf(entryRid),
		childEdges([entryRid])
	]);
	const direct = new Set(children);
	const proposed = new Set(edges.filter((e) => e.rank >= 2).map((e) => e.child));
	// A component repeated within a word counts once, and as a component rather than a base.
	const formed = new Map<number, number>();
	for (const e of edges.filter(isFormation)) formed.set(e.child, Math.min(e.kind, formed.get(e.child) ?? e.kind));
	const sort = (words: HLemma[]) => {
		const language = languagesByRid.get(own.get(entryRid)?.lang_rid ?? 0)?.id;
		const reflexes: HLemma[] = [];
		const derivatives = new Map<HLemma, number>();
		for (const word of words) {
			if (word.origin_lemma_id && (word.relation === 'reflex' || word.relation === 'borrowed')) {
				if (direct.has(word.rid)) reflexes.push(word);
				else if (proposed.has(word.rid)) reflexes.push(Object.assign(word, { secondary: 1 }));
			}
			const kind = formed.get(word.rid);
			if (kind && !word.origin_lemma_id && word.language_id !== language) derivatives.set(word, kind);
		}
		return { reflexes, derivatives };
	};
	return { rids: unique([...children, ...proposed, ...formed.keys()]).sort((a, b) => a - b), sort };
}

export async function getEntryReflexes(entryId: string, variants = false): Promise<EntryReflexes> {
	const entryRid = await currentRid(entryId);
	if (!entryRid) return { groups: [], langGroups: [], total: 0 };
	const { rids, sort } = await descendantsOf(entryRid);
	const { reflexes } = sort(await lemmasByRids(rids, { subCounts: true, variants }));

	const byLanguage = (rows: HLemma[]): Array<[Language, Lemma[]]> => {
		const out: Array<[Language, Lemma[]]> = [];
		const sorted = [...rows].sort(
			(a, b) => a.language!.order - b.language!.order || a.language!.name.localeCompare(b.language!.name)
		);
		for (const row of sorted) {
			if (out.at(-1)?.[0].id === row.language!.id) out.at(-1)![1].push(row);
			else out.push([row.language!, [row]]);
		}
		return out;
	};
	const bySet = new Map<string | null, HLemma[]>();
	for (const r of reflexes) bySet.set(r.cognateset || null, [...(bySet.get(r.cognateset || null) ?? []), r]);
	const groups = [...bySet.entries()]
		.sort(([a, [first]], [b, [second]]) =>
			a === null ? 1 : b === null ? -1 : (first.id ?? '').localeCompare(second.id ?? '')
		)
		.map(([key, rows]): CognateGroup => [key, byLanguage(rows)]);
	return { groups, langGroups: byLanguage(reflexes), total: reflexes.length };
}

export interface AlignSeg {
	pos: number;
	etymonIdx: number; // -1 for an insertion
	etymonSeg: string;
	reflexSeg: string;
	change: string; // category code (see soundChange.ts)
}
export interface AlignedReflex {
	lemma: Lemma;
	segs: AlignSeg[];
	concepts: ReflexConcept[];
	/** Set on a derivative row: how the form is built on this etymon. */
	derivation?: 'component' | 'derived';
}
export interface EntryAlignment {
	etymon: { idx: number; seg: string }[];
	reflexes: AlignedReflex[];
	/** Forms in OTHER languages built on this etymon (a compound member or an affixed
	 *  derivative), with no accepted etymon of their own. Same-language derivatives are the
	 *  entry's derived terms instead (getEntryGraph). */
	derivatives: AlignedReflex[];
}

export interface ReflexConcept {
	id: number;
	name: string;
	category: string;
}

/** The alignment of each word to its origin, segment by segment (empty where there is none). */
async function segmentsOf(rids: number[]): Promise<AlignSeg[][]> {
	if (!rids.length) return [];
	const { starts, members, pairs } = await alignments(rids);
	const kinds = pairs.map((p) => ({
		etymonSeg: p.etymon,
		reflexSeg: p.reflex,
		change: p.etymon && segmentKey(p.etymon) === segmentKey(p.reflex) ? 'kept' : p.change
	}));
	return rids.map((_, i) => {
		let next = 0; // etymon segments so far
		return Array.from(members.subarray(starts[i], starts[i + 1]), (pair, pos) => {
			const kind = kinds[pair];
			return { pos, etymonIdx: kind.etymonSeg ? next++ : -1, ...kind };
		});
	});
}

/** The curated meanings of these words, by rid; each list is in alphabetical order. */
async function conceptsOf(rids: number[]): Promise<Map<number, ReflexConcept[]>> {
	if (!rids.length) return new Map();
	const rows = await query<{ rid: number; data: Uint8Array }>(
		`SELECT rid, data FROM form_concepts WHERE rid IN ${IN_JSON}`,
		[jsonList(rids)],
		rids
	);
	const lists = new Map(rows.map((r) => [r.rid, readVarints(r.data)]));
	await concepts.load([...lists.values()].flat());
	const pick = (id: number): ReflexConcept => ({ id, name: concepts.get(id)!.name, category: concepts.get(id)!.category });
	return new Map([...lists].map(([rid, ids]) => [rid, ids.map(pick)]));
}

export async function getEntryAlignment(entryId: string): Promise<EntryAlignment> {
	const entryRid = await currentRid(entryId);
	if (!entryRid) return { etymon: [], reflexes: [], derivatives: [] };
	const { rids, sort } = await descendantsOf(entryRid);
	const [words, segments, meanings] = await Promise.all([
		lemmasByRids(rids, { subCounts: true, variants: true }),
		segmentsOf(rids),
		conceptsOf(rids)
	]);
	const { reflexes, derivatives } = sort(words);
	const segmentsByRid = new Map(rids.map((rid, i) => [rid, segments[i]]));
	const aligned = [...reflexes, ...derivatives.keys()].map((lemma): AlignedReflex => {
		const kind = derivatives.get(lemma);
		return {
			lemma,
			segs: segmentsByRid.get(lemma.rid)!,
			concepts: meanings.get(lemma.rid) ?? [],
			...(kind ? { derivation: kind === KIND_COMPONENT ? 'component' : 'derived' } : {})
		};
	});
	const etymon = new Map<number, string>();
	for (const { segs } of aligned)
		for (const s of segs) if (s.etymonIdx >= 0 && !etymon.has(s.etymonIdx)) etymon.set(s.etymonIdx, s.etymonSeg);
	return {
		etymon: [...etymon].sort(([a], [b]) => a - b).map(([idx, seg]) => ({ idx, seg })),
		reflexes: aligned.slice(0, reflexes.length),
		derivatives: aligned.slice(reflexes.length)
	};
}

/** The materialised alignment (etymon→reflex sound-change steps) for a single reflex. */
export async function getReflexAlignment(formId: string): Promise<AlignSeg[]> {
	const rid = await currentRid(formId);
	return rid ? (await segmentsOf([rid]))[0] : [];
}

// ---- sound correspondence explorer ---------------------------------------

export interface ProtoFamily {
	id: string;
	name: string;
}
export interface ProtoSeg {
	seg: string;
	total: number;
}

/** Proto-Dravidian, and the branches whose reconstruction heads an entry that has no Proto-Dravidian form. */
const DRAVIDIAN_HEADS = ['PDr', 'PSTDr', 'PSD1', 'PSD2', 'PCDr', 'PKMDr', 'PNDr'];
const PROTO_FAMILIES = ['Indo-Aryan', ...DRAVIDIAN_HEADS, 'PMu', 'PNur'];
const familyHeads = (family: string) => (family === 'PDr' ? DRAVIDIAN_HEADS : [family]).map(languageRid);
export async function getProtoFamilies(): Promise<ProtoFamily[]> {
	const [protos] = await Promise.all([
		query<{ rid: number }>('SELECT DISTINCT proto_rid AS rid FROM corr_seg'),
		loadLanguages()
	]);
	const present = new Set(protos.map((p) => p.rid));
	return PROTO_FAMILIES.flatMap((id) => {
		const language = languagesById.get(id);
		return language && present.has(language.rid) ? [{ id, name: language.name }] : [];
	});
}

export async function getProtoSegments(proto: string): Promise<ProtoSeg[]> {
	await loadLanguages();
	return query<ProtoSeg>(
		'SELECT seg, total FROM corr_seg WHERE proto_rid = ? ORDER BY total DESC',
		[languageRid(proto)]
	);
}

/** Fold only accent, keeping quantity and consonantal diacritics distinct. */
export async function getSoundSegments(proto: string): Promise<ProtoSeg[]> {
	const totals = new Map<string, number>();
	for (const s of await getProtoSegments(proto)) {
		const key = segmentKey(s.seg);
		if (key && !isDetachedNotation(key)) totals.set(key, (totals.get(key) ?? 0) + s.total);
	}
	return [...totals].map(([seg, total]) => ({ seg, total })).sort((a, b) => b.total - a.total);
}

export async function getSoundLanguages(proto: string): Promise<Language[]> {
	await loadLanguages();
	const rows = await query<{ lang_rid: number }>('SELECT lang_rid FROM corr_langs WHERE proto_rid = ?', [
		languageRid(proto)
	]);
	return rows
		.map((r) => languagesByRid.get(r.lang_rid))
		.filter((l): l is LanguageRow => !!l)
		.sort((a, b) => a.name.localeCompare(b.name));
}

interface SoundOptions {
	languages?: string[];
	filters?: Partial<SoundFilters>;
	entrySearch?: ListParams;
}
let soundCache: { key: string; promise: Promise<SoundObservation[]> } | null = null;
let soundGeneration = 0;

/** One selected sound in memory, with full evidence, not a capped sample. */
export function getSoundObservations(proto: string, sound: string, options: SoundOptions = {}): Promise<SoundObservation[]> {
	const key = `${proto}\0${sound}\0${JSON.stringify(options)}`;
	if (soundCache?.key === key) return soundCache.promise;
	const generation = ++soundGeneration;
	const promise = loadSoundObservations(proto, sound, options, () => generation === soundGeneration);
	soundCache = { key, promise };
	promise.catch(() => { if (soundCache?.promise === promise) soundCache = null; });
	return promise;
}

/** Languages whose own entries end a chain of variants. */
const PROTO_LANGUAGES = [...PROTO_FAMILIES, 'PA', 'PIA', 'OIA'];

/** Which of these words descend from an entry of `proto`, and how. A variant counts as a reflex of
 *  whatever its main form comes from: the same rule as data/edges_util.py: aligned_parent. */
async function protoParents(
	rids: Iterable<number>,
	proto: string,
	languages: number[] | null
): Promise<Map<number, { parent: number; relation: number }>> {
	const protos = new Set(PROTO_LANGUAGES.map(languageRid));
	interface Step { language: number; origin: number; relation: number }
	const known = new Map<number, Step>();
	const look = async (where: Filter) => {
		const { rids, numbers } = await pluck('lem', where, ['lang_rid', 'origin_rid', 'flags']);
		rids.forEach((rid, i) =>
			known.set(rid, {
				language: numbers.lang_rid[i],
				origin: numbers.origin_rid[i],
				relation: numbers.flags[i] & RELATION
			})
		);
		return rids;
	};
	const words: Filter = { rows: [...rids] };
	const starts = await look(languages ? { all: [words, inLanguages(languages)] } : words);
	const out = new Map<number, { parent: number; relation: number }>();
	const walking = new Map<number, Step>();
	for (const rid of starts) if (known.get(rid)!.origin > 0) walking.set(rid, known.get(rid)!);
	for (let depth = 0; walking.size && depth <= 40; depth++) {
		const parents = unique([...walking.values()].map((step) => step.origin)).filter((rid) => !known.has(rid));
		if (parents.length) await look({ rows: parents });
		for (const [rid, step] of [...walking]) {
			const parent = known.get(step.origin)!;
			if (parent.language === languageRid(proto)) out.set(rid, { parent: step.origin, relation: step.relation });
			if (step.relation === REL_VARIANT && !protos.has(parent.language) && parent.origin > 0) walking.set(rid, parent);
			else walking.delete(rid);
		}
	}
	return out;
}

const soundPairs = once(() => query<{ id: number; etymon: string }>("SELECT id, etymon FROM align_pair WHERE etymon != ''"));

/** Lets the page react during a long computation: call it often, it waits only every now and then. */
function pauses(): () => Promise<void> | undefined {
	let last = performance.now();
	return () => {
		if (performance.now() - last < 50) return;
		return new Promise((resolve) => setTimeout(() => {
			last = performance.now();
			resolve();
		}, 0));
	};
}

async function loadSoundObservations(proto: string, sound: string, options: SoundOptions, current: () => boolean): Promise<SoundObservation[]> {
	const old = ['Indo-Aryan', 'OIA', 'PIA'].includes(proto);
	const pattern = parseSoundPattern(sound, old);
	if (pattern.error) throw new Error(pattern.error);
	const anchor = pattern.target ? pattern.tokens[pattern.target.start] : pattern.tokens.find(t => t !== '#');
	const filters = { ...DEFAULT_SOUND_FILTERS, ...options.filters, p: proto };
	const [pairs, entries] = await Promise.all([
		soundPairs(),
		options.entrySearch ? soundAncestors(proto, options.entrySearch) : null,
		loadLanguages()
	]);
	const fits = new Map<string, boolean>();
	for (const { etymon } of pairs)
		if (!fits.has(etymon)) fits.set(etymon, pattern.whole || !!anchor && matchesPatternToken(etymon, anchor, old));
	const anchors = pairs.filter(p => fits.get(p.etymon)).map(p => p.id);
	if (!anchors.length || entries && !entries.length) return [];
	const candidates = await select({ from: 'alignment', where: { list: 'segs', has: anchors } });
	const parentOf = await protoParents(candidates.rids, proto, options.languages?.length ? options.languages.map(languageRid) : null);
	if (entries) {
		const wanted = new Set(entries);
		for (const [rid, { parent }] of parentOf) if (!wanted.has(parent)) parentOf.delete(rid);
	}
	if (!current()) return [];

	// The alignments and the ancestors rule most words out, so the words themselves come last.
	const parentRids = unique([...parentOf.values()].map(p => p.parent));
	const [segments, parents] = await Promise.all([
		segmentsOf([...parentOf.keys()]),
		columnsOf(parentRids, ['word', 'tags'], 'heads')
	]);
	const ancestors = new Map<number, ReturnType<typeof analyzeProsody>>();
	const breathe = pauses();
	const matched: { rid: number; columns: AlignSeg[]; spans: ReturnType<typeof matchPattern>; es: string[] }[] = [];
	let n = 0;
	for (const [rid, { parent }] of parentOf) {
		// Pause even when every candidate is rejected by the pattern or form filters.
		if (n % 100 === 99) await breathe();
		if (!current()) return [];
		const columns = segments[n++], word = parents.get(parent)?.word;
		if (word === undefined) continue;
		const spans = matchPattern(columns, pattern, old);
		if (!spans.length) continue;
		const es = columns.filter(c => c.etymonSeg).map(c => c.etymonSeg);
		let ancestor = ancestors.get(parent);
		if (!ancestor) ancestors.set(parent, ancestor = analyzeProsody(es, { old, word: word ?? '' }));
		if (filters.accent && filters.accent !== ancestor.accentClass || !numberMatches(ancestor.count, filters.syllables)) continue;
		matched.push({ rid, columns, spans, es });
	}
	matched.sort((a, b) => a.rid - b.rid); // dictionary order, as in the lists

	const rids = matched.map(m => m.rid);
	const words = await columnsOf(rids, ['word', 'gloss', 'lang_rid', 'tags', 'flags', 'refs', 'locs', 'etymon_rid']);
	const families = rids.map(rid => words.get(rid)!.etymon_rid || parentOf.get(rid)!.parent);
	await Promise.all([
		loadIds([...rids, ...parentRids, ...families]),
		tags.all(),
		references.all()
	]);
	const labels = new Map((await references.all()).map((reference) => [reference.rid, referenceLabel(reference)]));
	const out: SoundObservation[] = [];
	for (let i = 0; i < matched.length; i++) {
		if (i % 100 === 99) await breathe();
		if (!current()) return [];
		const { rid, columns, spans, es } = matched[i], record = words.get(rid)!;
		const { parent, relation } = parentOf.get(rid)!, lang = languagesByRid.get(record.lang_rid ?? 0);
		if (!lang) continue;
		const ancestor = ancestors.get(parent)!;
		const sources = citationsOf(record).flatMap(({ ref, locator }): SoundSource[] => {
			const reference = references.get(ref);
			return reference ? [{ id: reference.id, label: labels.get(ref)!, locator }] : [];
		});
		let modern: ReturnType<typeof analyzeProsody> | undefined;
		const form: SoundForm = {
			id: idOf(rid), word: record.word ?? '', gloss: record.gloss ?? '',
			language: lang.id, languageName: lang.name, clade: lang.clade ?? '',
			parentId: idOf(parent), parentWord: parents.get(parent)!.word ?? '', familyId: idOf(families[i]),
			relation: relation === REL_BORROWED ? 'borrowed' : 'inherited',
			tags: tagsOf(record.tags), parentTags: tagsOf(parents.get(parent)!.tags), sources,
			ocr: !!(record.flags & FLAG_OCR), ancestor,
			get modern() {
				if (modern) return modern;
				modern = analyzeProsody(columns.filter(c => c.reflexSeg).map(c => c.reflexSeg), { word: record.word ?? '', sources: sources.map(s => s.id) });
				if (columns.some(c => c.etymonSeg && isDetachedNotation(c.reflexSeg))) modern.issues.push('nonsegment-alignment-needs-review');
				return modern;
			},
			columns
		};
		for (const span of spans) {
			const changes = columns.filter(c => c.pos >= span.start && c.pos <= span.end).flatMap(c => isDetachedNotation(c.reflexSeg) ? ['unresolved'] : segmentChanges(c.etymonSeg, c.reflexSeg, old));
			const observation: SoundObservation = { form, pos: span.start, endPos: span.end, positions: span.positions, contextStart: span.contextStart, contextEnd: span.contextEnd, index: span.index, sound: span.sound,
				outcome: span.outcome, prev: es[span.index - 1] ?? '#', next: es[span.lastIndex + 1] ?? '#',
				changes: [...new Set(changes)], syllable: ancestor.segmentSyllables[span.index], cluster: clusterAt(es, span.index) };
			if (matchesObservation(observation, filters)) out.push(observation);
		}
	}
	return out;
}

// ---- compare two languages ------------------------------------------------

export interface CompareRow {
	entryId: string;
	entryWord: string;
	entryOcr: boolean | number;
	left: Lemma[];
	right: Lemma[];
}

export interface ConceptCompareRow {
	conceptId: number;
	name: string;
	category: string;
	left: Lemma[];
	right: Lemma[];
	sharedEtyma: Array<{ id: string; word: string; ocr: boolean | number }>;
}

/** The words of a language, in display order, with the origin of each (0 = none). */
async function loadOrigins(languageId: string): Promise<Map<number, number>> {
	const parts = await query<{ data: Uint8Array }>('SELECT data FROM lang_lex WHERE part BETWEEN ? AND ? ORDER BY part', [
		languageRid(languageId) * LIST_PART,
		languageRid(languageId) * LIST_PART + LIST_PART - 1
	]);
	const rids = parts.flatMap((p) => readDeltas(p.data));
	const rows = await columnsOf(rids, ['origin_rid']);
	return new Map(rids.map((rid) => [rid, rows.get(rid)?.origin_rid ?? 0]));
}

/** Kept for the two languages on the page: both ways of comparing them start from these. */
const origins = new Map<string, Promise<Map<number, number>>>();
function originsIn(languageId: string): Promise<Map<number, number>> {
	let answer = origins.get(languageId);
	if (!answer) {
		answer = loadOrigins(languageId);
		answer.catch(() => origins.delete(languageId));
	}
	origins.delete(languageId);
	origins.set(languageId, answer);
	if (origins.size > 2) origins.delete(origins.keys().next().value!);
	return answer;
}

/** The little that a comparison shows of each word. */
async function comparedForms(rids: Iterable<number>): Promise<Map<number, Lemma>> {
	const wanted = [...new Set(rids)];
	const [rows] = await Promise.all([
		columnsOf(wanted, ['word', 'gloss', 'phonemic', 'lang_rid', 'origin_rid', 'flags']),
		loadIds(wanted)
	]);
	await loadIds([...rows.values()].map((r) => r.origin_rid));
	return new Map(
		[...rows].map(([rid, r]) => [
			rid,
			{
				id: idOf(rid),
				word: r.word,
				gloss: r.gloss,
				phonemic: r.phonemic,
				order: rid,
				language_id: languagesByRid.get(r.lang_rid ?? 0)?.id ?? '',
				origin_lemma_id: r.origin_rid ? idOf(r.origin_rid) : undefined,
				ocr: r.flags & FLAG_OCR ? 1 : 0
			} as Lemma
		])
	);
}

export async function compareLanguages(
	id1: string,
	id2: string
): Promise<{ lang1: Language | null; lang2: Language | null; rows: CompareRow[] }> {
	const [lang1, lang2] = await Promise.all([getLanguage(id1), getLanguage(id2)]);
	const byOrigin = async (languageId: string) => {
		const out = new Map<number, number[]>();
		for (const [rid, origin] of await originsIn(languageId))
			if (origin) out.set(origin, [...(out.get(origin) ?? []), rid]);
		return out;
	};
	const [left, right] = await Promise.all([byOrigin(id1), byOrigin(id2)]);
	const shared = [...left.keys()].filter((origin) => right.has(origin));
	const [forms, heads] = await Promise.all([
		comparedForms(shared.flatMap((origin) => [...left.get(origin)!, ...right.get(origin)!])),
		linkedWords(shared)
	]);
	const rows = shared
		.map((origin): CompareRow => ({
			entryId: idOf(origin),
			entryWord: heads.get(origin)?.word ?? idOf(origin),
			entryOcr: (heads.get(origin)?.flags ?? 0) & FLAG_OCR ? 1 : 0,
			left: left.get(origin)!.map((rid) => forms.get(rid)!),
			right: right.get(origin)!.map((rid) => forms.get(rid)!)
		}))
		.sort((a, b) => a.entryId.localeCompare(b.entryId, undefined, { numeric: true }));
	return { lang1, lang2, rows };
}

/** Pair two language lexicons by their curated concept assignments rather than ancestry. */
export async function compareLanguageConcepts(id1: string, id2: string): Promise<ConceptCompareRow[]> {
	await loadLanguages();
	const [left, right, lists] = await Promise.all([
		originsIn(id1),
		originsIn(id2),
		query<{ id: number; data: Uint8Array }>('SELECT concept_id AS id, data FROM concept_forms'),
		concepts.all()
	]);
	const pairs = lists.flatMap(({ id, data }) => {
		const members = readDeltas(data);
		const mine = members.filter((rid) => left.has(rid));
		const theirs = members.filter((rid) => right.has(rid));
		if (!mine.length || !theirs.length) return [];
		const origins = new Set(theirs.map((rid) => right.get(rid)!));
		const shared = unique(mine.map((rid) => left.get(rid)!)).filter((origin) => origins.has(origin));
		return [{ id, mine, theirs, shared }];
	});
	const [forms, heads] = await Promise.all([
		comparedForms(pairs.flatMap((p) => [...p.mine, ...p.theirs])),
		linkedWords(pairs.flatMap((p) => p.shared))
	]);
	return pairs
		.map(({ id, mine, theirs, shared }): ConceptCompareRow => ({
			conceptId: id,
			name: concepts.get(id)!.name,
			category: concepts.get(id)!.category,
			left: mine.map((rid) => forms.get(rid)!),
			right: theirs.map((rid) => forms.get(rid)!),
			sharedEtyma: shared.map((origin) => ({
				id: idOf(origin),
				word: heads.get(origin)?.word ?? idOf(origin),
				ocr: (heads.get(origin)?.flags ?? 0) & FLAG_OCR ? 1 : 0
			}))
		}))
		.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export { CLADE_ORDER };

// ---- isoglosses: pairwise coupling between clades / languages -----------------------------------
//
// The data are binary presence variables: for each etymon, which clades (or languages) reflect it.
// Two related reads of the pairwise "Ising" coupling over these variables, each picked for its job:
//
//   • couplingModel   — a cheap Gaussian graphical model (partial correlations from the shrunk
//                       inverse covariance). Recomputed on every filter change to colour the map,
//                       where we only need similar units to land near each other in colour space.
//   • conditionalOdds — the exact pairwise-maximum-entropy conditional P(x_i = 1 | the rest), fit by
//                       logistic pseudo-likelihood. Run once per click for the quantitative J / odds
//                       shown in the affinity table.

/** Gauss-Jordan inverse of a small square matrix (item count is at most a couple hundred). */
function invert(A: number[][]): number[][] {
	const n = A.length;
	const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
	for (let col = 0; col < n; col++) {
		let piv = col;
		for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
		[M[col], M[piv]] = [M[piv], M[col]];
		const d = M[col][col];
		if (Math.abs(d) < 1e-12) continue;
		for (let j = 0; j < 2 * n; j++) M[col][j] /= d;
		for (let r = 0; r < n; r++)
			if (r !== col) {
				const f = M[r][col];
				for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[col][j];
			}
	}
	return M.map((row) => row.slice(n));
}

/** Cyclic Jacobi eigen-decomposition of a symmetric matrix (Numerical-Recipes rotations). Returns
 *  eigenvalues and their eigenvectors as the COLUMNS of `vectors`. n is at most a couple hundred, so
 *  the O(n^3) sweeps are cheap. */
function jacobiEigen(Ain: number[][]): { values: number[]; vectors: number[][] } {
	const n = Ain.length;
	const a = Ain.map((r) => r.slice());
	const v = Array.from({ length: n }, (_, i) =>
		Array.from({ length: n }, (_, j): number => (i === j ? 1 : 0))
	);
	for (let iter = 0; iter < 100; iter++) {
		let off = 0;
		for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] * a[p][q];
		if (off < 1e-16) break;
		for (let p = 0; p < n; p++)
			for (let q = p + 1; q < n; q++) {
				const apq = a[p][q];
				if (Math.abs(apq) < 1e-18) continue;
				const theta = (a[q][q] - a[p][p]) / (2 * apq);
				const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
				const c = 1 / Math.sqrt(t * t + 1);
				const s = t * c;
				const tau = s / (1 + c);
				a[p][p] -= t * apq;
				a[q][q] += t * apq;
				a[p][q] = a[q][p] = 0;
				for (let k = 0; k < n; k++)
					if (k !== p && k !== q) {
						const akp = a[k][p];
						const akq = a[k][q];
						a[k][p] = a[p][k] = akp - s * (akq + tau * akp);
						a[k][q] = a[q][k] = akq + s * (akp - tau * akq);
					}
				for (let k = 0; k < n; k++) {
					const vkp = v[k][p];
					const vkq = v[k][q];
					v[k][p] = vkp - s * (vkq + tau * vkp);
					v[k][q] = vkq + s * (vkp - tau * vkq);
				}
			}
	}
	return { values: a.map((row, i) => row[i]), vectors: v };
}

/** Spectral embedding of an affinity/coupling matrix: the eigenvectors of the `dims` largest
 *  eigenvalues, each scaled by sqrt(eigenvalue) so the leading axes dominate — i.e. the principal
 *  components of the affinity matrix. Returns one `dims`-vector per item (item order preserved).
 *  Signs are fixed deterministically (largest-magnitude entry made positive) so colours are stable. */
export function spectralEmbedding(coupling: number[][], dims = 3): number[][] {
	const n = coupling.length;
	if (n === 0) return [];
	const { values, vectors } = jacobiEigen(coupling);
	const top = [...values.keys()].sort((i, j) => values[j] - values[i]).slice(0, dims);
	// deterministic sign per component
	const sign = top.map((j) => {
		let m = 0;
		let sg = 1;
		for (let i = 0; i < n; i++) {
			const val = vectors[i][j];
			if (Math.abs(val) > m) {
				m = Math.abs(val);
				sg = val >= 0 ? 1 : -1;
			}
		}
		return sg;
	});
	return Array.from({ length: n }, (_, i) =>
		top.map((j, d) => sign[d] * vectors[i][j] * Math.sqrt(Math.max(values[j], 0)))
	);
}

/** Pairwise coupling matrix for a set of binary presence variables — the Gaussian graphical model
 *  used to colour the map. Covariance of the indicators over `sets` → fixed-intensity shrinkage of
 *  the off-diagonals toward zero (keeps the matrix well-conditioned for inversion) → precision →
 *  partial correlation rho_ij = -P_ij / sqrt(P_ii P_jj), with rho_ii = 1. */
export function couplingModel(sets: string[][], items: string[]): number[][] {
	const n = items.length;
	if (n === 0) return [];
	const idx = new Map(items.map((it, i) => [it, i]));
	const N = sets.length || 1;
	const co = Array.from({ length: n }, () => new Array<number>(n).fill(0));
	const cnt = new Array<number>(n).fill(0);
	for (const s of sets) {
		const ii: number[] = [];
		for (const it of s) {
			const k = idx.get(it);
			if (k !== undefined) ii.push(k);
		}
		for (let a = 0; a < ii.length; a++) {
			cnt[ii[a]]++;
			for (let b = a + 1; b < ii.length; b++) {
				co[ii[a]][ii[b]]++;
				co[ii[b]][ii[a]]++;
			}
		}
	}
	const cov = Array.from({ length: n }, () => new Array<number>(n).fill(0));
	for (let a = 0; a < n; a++)
		for (let b = 0; b < n; b++) {
			const pa = cnt[a] / N,
				pb = cnt[b] / N;
			const pab = a === b ? pa : co[a][b] / N;
			cov[a][b] = pab - pa * pb;
		}
	const shrink = 0.1;
	for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b) cov[a][b] *= 1 - shrink;
	for (let a = 0; a < n; a++) if (cov[a][a] < 1e-9) cov[a][a] = 1e-9;
	const prec = invert(cov);
	const coupling = Array.from({ length: n }, () => new Array<number>(n).fill(0));
	for (let a = 0; a < n; a++)
		for (let b = 0; b < n; b++) {
			if (a === b) coupling[a][b] = 1;
			else {
				const den = Math.sqrt(prec[a][a] * prec[b][b]);
				coupling[a][b] = den ? -prec[a][b] / den : 0;
			}
		}
	return coupling;
}

/** Exact pairwise-maximum-entropy conditional: fit P(x_target = 1 | all other units) by
 *  L2-regularised logistic pseudo-likelihood and return each other unit's log-odds effect bⱼ.
 *  e^{bⱼ} is the multiplier on the target's presence odds when unit j is present vs absent, holding
 *  every other unit fixed — the tangible "odds of a shared reflex" read of the Ising coupling.
 *  Solved by Newton/IRLS on the mean logistic loss, which reaches the optimum in a handful of steps
 *  (a couple hundred units, one fit per click). Returns log-odds aligned to `items`; target's own
 *  entry is 0. */
export function conditionalOdds(sets: string[][], items: string[], target: string): number[] {
	const n = items.length;
	const idx = new Map(items.map((it, i) => [it, i]));
	const ti = idx.get(target);
	if (ti === undefined || n < 2) return new Array<number>(n).fill(0);
	// parameter layout: column 0 is the intercept, then one column per non-target unit (so m = n)
	const col = new Array<number>(n).fill(-1);
	let m = 1;
	for (let k = 0; k < n; k++) if (k !== ti) col[k] = m++;
	// each etymon → the columns of its present non-target units + whether the target is present (y)
	const rows: { cols: number[]; y: number }[] = [];
	let yc = 0;
	for (const s of sets) {
		const cols: number[] = [];
		let y = 0;
		for (const it of s) {
			const k = idx.get(it);
			if (k === undefined) continue;
			if (k === ti) y = 1;
			else cols.push(col[k]);
		}
		rows.push({ cols, y });
		yc += y;
	}
	const N = rows.length || 1;
	const lambda = 1 / N; // mild L2 on the couplings (the intercept is left unpenalised)
	const theta = new Array<number>(m).fill(0);
	theta[0] = Math.log((yc + 1) / (N - yc + 1)); // init at the target's marginal log-odds

	// mean logistic loss + ridge, evaluated at an arbitrary parameter vector (for the line search)
	const loss = (th: number[]): number => {
		let nll = 0;
		for (const { cols, y } of rows) {
			let z = th[0];
			for (const c of cols) z += th[c];
			// softplus(z) − y·z, in the numerically stable branch
			nll += (z > 0 ? z + Math.log1p(Math.exp(-z)) : Math.log1p(Math.exp(z))) - y * z;
		}
		let pen = 0;
		for (let c = 1; c < m; c++) pen += th[c] * th[c];
		return nll / N + 0.5 * lambda * pen;
	};

	// Newton / IRLS with a backtracking line search. The raw Newton step can overshoot into the
	// region where the sigmoid saturates (the fit becomes separable for sparse units), so we only
	// accept a step that actually decreases the loss — this keeps the fast convergence while
	// guaranteeing the couplings stay at the finite regularised optimum.
	const cand = new Array<number>(m).fill(0);
	for (let iter = 0; iter < 50; iter++) {
		const g = new Array<number>(m).fill(0);
		const H = Array.from({ length: m }, () => new Array<number>(m).fill(0));
		for (const { cols, y } of rows) {
			let z = theta[0];
			for (const c of cols) z += theta[c];
			const p = 1 / (1 + Math.exp(-z));
			const w = p * (1 - p);
			const e = p - y;
			g[0] += e;
			H[0][0] += w;
			for (const c of cols) {
				g[c] += e;
				H[0][c] += w;
				H[c][0] += w;
			}
			for (let x = 0; x < cols.length; x++) {
				const ca = cols[x];
				H[ca][ca] += w;
				for (let z2 = x + 1; z2 < cols.length; z2++) {
					const cb = cols[z2];
					H[ca][cb] += w;
					H[cb][ca] += w;
				}
			}
		}
		for (let i = 0; i < m; i++) {
			g[i] /= N;
			for (let j = 0; j < m; j++) H[i][j] /= N;
		}
		for (let c = 1; c < m; c++) {
			g[c] += lambda * theta[c]; // ridge keeps H positive-definite even under collinearity
			H[c][c] += lambda;
		}
		const Hinv = invert(H);
		const delta = new Array<number>(m).fill(0);
		for (let i = 0; i < m; i++) {
			let d = 0;
			for (let j = 0; j < m; j++) d += Hinv[i][j] * g[j];
			delta[i] = d;
		}
		// backtracking: halve the step until the loss decreases
		const cur = loss(theta);
		let s = 1;
		for (let bt = 0; bt < 40; bt++) {
			for (let i = 0; i < m; i++) cand[i] = theta[i] - s * delta[i];
			if (loss(cand) <= cur) break;
			s *= 0.5;
		}
		let step = 0;
		for (let i = 0; i < m; i++) {
			const d = s * delta[i];
			theta[i] -= d;
			if (Math.abs(d) > step) step = Math.abs(d);
		}
		if (step < 1e-9) break; // converged
	}
	const b = new Array<number>(n).fill(0);
	for (let k = 0; k < n; k++) if (k !== ti) b[k] = theta[col[k]];
	return b;
}

export interface IsoglossData {
	family: string;
	entryCount: number;
	cladeSets: string[][]; // per-etymon clade lists (models built client-side so filters can apply)
	// raw per-etymon language sets + per-language etyma counts, so the language model can be
	// thresholded / filtered and recomputed client-side without another query
	langSets: string[][];
	langCount: [string, number][];
	langName: Record<string, string>;
	langClade: Record<string, string>;
}

/** Fetch the reflex clade/language incidence for a proto-family's etyma and build the clade-level
 *  Ising coupling; language-level coupling is built on demand (thresholded) via couplingModel. */
export async function getIsoglossData(family: string): Promise<IsoglossData> {
	await loadLanguages();
	const heads = familyHeads(family);
	const rows = await query<{ data: Uint8Array }>(
		`SELECT data FROM root_langs WHERE family_rid IN (${heads.map(() => '?').join()})`,
		heads
	);
	const cladeSets: string[][] = [];
	const langSets: string[][] = [];
	const langCount = new Map<string, number>();
	const langName: Record<string, string> = {};
	const langClade: Record<string, string> = {};
	const values = rows.flatMap((row) => readVarints(row.data));
	for (let i = 0; i < values.length; ) {
		const members = values.slice(i + 1, (i += 1 + values[i]));
		const languages = members.map((rid) => languagesByRid.get(rid)).filter((l): l is LanguageRow => !!l?.clade);
		if (!languages.length) continue;
		cladeSets.push([...new Set(languages.map((l) => l.clade!))]);
		langSets.push(languages.map((l) => l.id));
		for (const l of languages) {
			langCount.set(l.id, (langCount.get(l.id) ?? 0) + 1);
			langName[l.id] = l.name;
			langClade[l.id] = l.clade!;
		}
	}
	return {
		family,
		entryCount: langSets.length,
		cladeSets,
		langSets,
		langCount: [...langCount.entries()],
		langName,
		langClade
	};
}

/** Presence-invariant sound-change isogloss model. For each proto-slot (etymon × aligned position)
 *  every clade/language *present* has an outcome (its reflex segment); a pair of units both present
 *  at a slot contributes 1 to `both`, and one per shared distinct outcome to `agree`. */
export interface SoundAgreement {
	pair: Map<string, { both: number; agree: number }>;
}
export async function getIsoglossSoundChangeData(
	family: string,
	level: 'clade' | 'lang'
): Promise<SoundAgreement> {
	await loadLanguages();
	const { rids, numbers } = await pluck(
		'lem',
		{
			all: [
				{ number: 'flags', mask: RELATION, in: [REL_REFLEX] },
				inLanguages([...languagesByRid.values()].filter((l) => l.clade).map((l) => l.rid)),
				{ origin: { all: [inLanguages(familyHeads(family)), { empty: 'origin_rid' }] } }
			]
		},
		['origin_rid', 'lang_rid']
	);
	const { starts, members, pairs } = await alignments([...rids]);
	// per (etymon, pos): unit → set of outcomes
	const slots = new Map<string, Map<string, Set<string>>>();
	for (let i = 0; i < rids.length; i++) {
		const lang = languagesByRid.get(numbers.lang_rid[i])!;
		const unit = level === 'clade' ? lang.clade! : lang.id;
		for (let k = starts[i]; k < starts[i + 1]; k++) {
			const key = `${numbers.origin_rid[i]}|${k - starts[i]}`;
			let units = slots.get(key);
			if (!units) slots.set(key, (units = new Map()));
			let outcomes = units.get(unit);
			if (!outcomes) units.set(unit, (outcomes = new Set()));
			outcomes.add(pairs[members[k]].reflex);
		}
	}
	const pair = new Map<string, { both: number; agree: number }>();
	for (const units of slots.values()) {
		const names = [...units.keys()].sort();
		for (let i = 0; i < names.length; i++) {
			for (let j = i + 1; j < names.length; j++) {
				const key = `${names[i]}|${names[j]}`;
				let p = pair.get(key);
				if (!p) pair.set(key, (p = { both: 0, agree: 0 }));
				p.both += 1;
				const a = units.get(names[i])!;
				const b = units.get(names[j])!;
				for (const o of a) if (b.has(o)) p.agree += 1;
			}
		}
	}
	return { pair };
}

// ---- the search box -------------------------------------------------------

/** A headword, or descendants of one that are spelled alike. */
export interface WordHit {
	/** public id of the headword */
	id: string;
	/** the headword */
	old: string;
	/** the word as the best recorded of the languages below spells it */
	word: string;
	gloss: string;
	language: string;
	/** how many languages have a descendant spelled so; for a headword, any descendant */
	languages: number;
	/** all of them borrowed the word */
	loan: boolean;
	/** it is spelled like the typed text and does not only start like it */
	exact: boolean;
}

export interface WordHits {
	/** headwords that are spelled like the typed text, the most widespread first */
	heads: WordHit[];
	headCount: number;
	/** other words with the same spelling, by the headword they come from */
	later: WordHit[];
	laterCount: number;
}

type SpellingRow = {
	later: number;
	exact: number;
	total: number;
	rid: number;
	word: string;
	lang_rid: number;
	langs: number;
	loan: number;
	size: number | null;
	/** these are null where they have to be read from the headword */
	id: string | null;
	old: string | null;
	gloss: string | null;
};

/** The best rows between two spellings: headwords, then descendants. */
const SPELLED = (['size', 'langs'] as const)
	.map(
		(weight, later) => `SELECT * FROM (
			SELECT ${later} AS later, spelling = ?1 AS exact, COUNT(*) OVER () AS total,
			       rid, word, lang_rid, langs, loan, size, id, old, gloss
			  FROM spellings WHERE spelling >= ?1 AND spelling < ?2 AND ${later ? 'langs > 0' : 'size IS NOT NULL'}
			 ORDER BY exact DESC, ${later ? 'word' : 'old'} = ?3 DESC, ${weight} DESC, rid LIMIT ?4)`
	)
	.join(' UNION ALL ');

/** Id, word and meaning of these headwords. */
async function headwordsShown(rids: number[]) {
	type Shown = { rid: number; id: string; old: string; gloss: string; lang_rid: number };
	const [rows] = await Promise.all([
		rids.length
			? query<Shown>(
					`SELECT rid, COALESCE(word, '') AS old, COALESCE(gloss, '') AS gloss, lang_rid
					   FROM heads WHERE rid IN ${IN_JSON}`,
					[jsonList(rids)],
					rids
				)
			: [],
		loadIds(rids),
		loadLanguages()
	]);
	return new Map(rows.map((row) => [row.rid, { ...row, id: idOf(row.rid), gloss: plainText(row.gloss) }]));
}

/** Looks for all spellings that a typed text can stand for, or begin with it. Those answers come first
 *  that have a word spelled just like it. */
async function byTypedSpelling<Row extends { exact: number }>(typed: string, find: (from: string, to: string) => Promise<Row[]>): Promise<Row[][]> {
	// a space is the first and { the next character after those that a spelling can have
	const ask = (spelling: string, longer: boolean) => find(spelling, spelling + (longer ? '{' : ' '));
	const spellings = typedSpellings(typed);
	const answers = await Promise.all(spellings.map((spelling) => ask(spelling, spelling.length > 2)));
	const exact = (rows: Row[]) => rows.some((row) => row.exact);
	answers.sort((a, b) => Number(exact(b)) - Number(exact(a)));
	// gaon, too, is a way to write gā̃o
	const [own = ''] = spellings;
	if (/[aeiou]n$/.test(own) && !answers.some(exact)) answers.unshift(await ask(own.slice(0, -1), false));
	return answers;
}

/** Words with a known origin that are spelled like the typed text or start like it, however it
 *  was typed (see spelling.ts). */
export async function suggestWords(typed: string, limit = 9): Promise<WordHits> {
	const find = (from: string, to: string) => query<SpellingRow>(SPELLED, [from, to, typed.trim().normalize('NFC'), limit]);
	const [answers] = await Promise.all([byTypedSpelling(typed, find), loadLanguages()]);
	const group = (later: number) => answers.map((answer) => answer.filter((row) => row.later === later));
	const count = (later: number) => group(later).reduce((sum, [first]) => sum + (first?.total ?? 0), 0);
	const [heads, later] = [0, 1].map((kind) => group(kind).flat().slice(0, limit));
	const known = await headwordsShown([...heads, ...later].filter((row) => row.id === null).map((row) => row.rid));
	const hit = (row: SpellingRow): WordHit => {
		const { id, old, gloss } = known.get(row.rid) ?? row;
		const language = languagesByRid.get(row.lang_rid)?.name ?? '';
		const languages = row.later ? row.langs : row.size;
		return { id: id!, old: old!, word: row.word, gloss: gloss!, language, languages: languages!, loan: !!row.loan, exact: !!row.exact };
	};
	return { heads: heads.map(hit), headCount: count(0), later: later.map(hit), laterCount: count(1) };
}

/** A descendant of a headword that is spelled like a typed text. */
export interface LaterWord {
	word: string;
	language: string;
	/** it does not only begin like that */
	exact: boolean;
}
/** The rows of the headwords that have such a descendant, each with the most widespread one. */
export async function headwordsOf(typed: string, limit = 3000): Promise<Map<number, LaterWord>> {
	type Row = { rid: number; word: string; lang_rid: number; exact: number };
	const find = (from: string, to: string) =>
		query<Row>(
			`SELECT rid, word, lang_rid, spelling = ?1 AS exact FROM spellings
			  WHERE spelling >= ?1 AND spelling < ?2 AND langs > 0 ORDER BY exact DESC, langs DESC LIMIT ?3`,
			[from, to, limit]
		);
	const [answers] = await Promise.all([byTypedSpelling(typed, find), loadLanguages()]);
	const found = new Map<number, LaterWord>();
	for (const { rid, word, lang_rid, exact } of answers.flat())
		if (!found.has(rid)) found.set(rid, { word, language: languagesByRid.get(lang_rid)?.name ?? '', exact: !!exact });
	return found;
}

/** Fetch the inner part of the table of spellings, which every search needs, before the first one. */
export const prepareSuggestions = once(() => query("SELECT rid FROM spellings WHERE spelling = 'k'"));

/** The headwords that have the most languages with a descendant of this meaning. */
export async function suggestHeadsOfConcept(concept: number, limit = 7): Promise<WordHit[]> {
	const best = [...(await conceptEtyma(String(concept)))].sort((a, b) => b[1].langs - a[1].langs || a[0] - b[0]).slice(0, limit);
	const shown = await headwordsShown(best.map(([rid]) => rid));
	return best.map(([rid, { langs }]) => {
		const { id, old, gloss, lang_rid } = shown.get(rid)!;
		const language = languagesByRid.get(lang_rid)?.name ?? '';
		return { id, old, word: old, gloss, language, languages: langs, loan: false, exact: false };
	});
}
