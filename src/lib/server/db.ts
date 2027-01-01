/**
 * server/db.ts — BUILD-TIME SQLite access via better-sqlite3.
 *
 * Used only by `+page.server.ts` loads during prerendering (and by the dev server). The output
 * is baked into static HTML + `__data.json`, so at runtime on GitHub Pages there is no server —
 * canonical pages are already rendered. This module is under `$lib/server/` so SvelteKit will
 * never bundle better-sqlite3 into the client.
 *
 * Reads the same site database as the browser (scripts/site_db.py documents its tables), whole
 * from disk.
 *
 * PRERENDER_LIMIT (optional env): cap how many entry/meaning/language/reference/text pages are prerendered.
 * For fast LOCAL build smoke-tests only — production must prerender everything.
 */
import Database from 'better-sqlite3';
import { statSync } from 'node:fs';
import { dev } from '$app/environment';
import { cladeFamily } from '$lib/cladeTree';
import { CLADE_ORDER } from '$lib/clades';
import {
	aliasKey,
	aliasLookup,
	decodeIdChunk,
	hydrateLem,
	idCandidates,
	idSlot,
	readDeltas,
	readVarints,
	COUNT_STEP,
	ID_CHUNK,
	KIND_COMPONENT,
	KIND_DERIVED,
	LEM_COLUMNS,
	LIST_PART,
	SLOTS,
	type Citation,
	type RawLem
} from '$lib/dbCodec';
import type {
	Coverage,
	CoveragePlace,
	EntryTextBlock,
	GlobalStats,
	Language,
	LanguageListRow,
	Lemma,
	Reference,
	TextList,
	TextListRow,
	TextPage
} from '$lib/types';

const DB_PATH = process.env.JAMBU_DB ?? '.dbwork/site.db';

const LANGUAGE_COLS =
	'id, name, language, dialect, glottocode, long, lat, clade, color, ' +
	'lemma_count, "order", map_marker';

let db: Database.Database | null = null;
let openedMtime = 0;
const remembered = new Map<string, unknown>();

export function getDb(): Database.Database {
	// In dev the long-lived Vite server would otherwise pin a cached connection to a stale inode:
	// a rebuild replaces the database in place, so reopen whenever its mtime changes.
	if (dev && db) {
		const mtime = statSync(DB_PATH).mtimeMs;
		if (mtime !== openedMtime) {
			db.close();
			db = null;
			remembered.clear();
		}
	}
	if (!db) {
		db = new Database(DB_PATH, { readonly: true, fileMustExist: true });
		if (dev) openedMtime = statSync(DB_PATH).mtimeMs;
	}
	return db;
}

const all = <T>(sql: string, ...params: unknown[]): T[] => getDb().prepare(sql).all(...params) as T[];
const one = <T>(sql: string, ...params: unknown[]): T | undefined =>
	getDb().prepare(sql).get(...params) as T | undefined;

/** Work something out once per opened database. */
export function once<T>(key: string, make: () => T): T {
	getDb(); // forgets everything if the database was rebuilt
	if (!remembered.has(key)) remembered.set(key, make());
	return remembered.get(key) as T;
}

const IN_JSON = '(SELECT value FROM json_each(?))';
const jsonList = (rids: Iterable<number>): string => JSON.stringify([...rids]);
/** First and last key of a word in the tables with several rows per word. */
const keysOf = (rid: number): [number, number] => [rid * SLOTS, rid * SLOTS + SLOTS - 1];

// ---- public ids -----------------------------------------------------------

export function idOf(rid: number): string {
	const chunk = Math.floor((rid - 1) / ID_CHUNK);
	return once(`ids ${chunk}`, () =>
		decodeIdChunk(one<{ data: Buffer }>('SELECT data FROM ids WHERE chunk = ?', chunk)!.data)
	)[(rid - 1) % ID_CHUNK];
}

/** The row a current public id belongs to. */
export function currentRid(id: string): number | null {
	const [idBits, checkBits] = once('id table', () =>
		['id_bits', 'check_bits'].map((key) => one<{ value: number }>('SELECT value FROM meta WHERE key = ?', key)!.value)
	);
	const { bucket, check } = idSlot(id, idBits, checkBits);
	const slot = one<{ data: Buffer }>('SELECT data FROM id_lookup WHERE bucket = ?', bucket);
	return idCandidates(slot?.data, check).find((rid) => idOf(rid) === id) ?? null;
}

/** The row a public id belongs to, following ids that were retired in earlier versions. */
function canonicalRid(id: string): number | null {
	const current = currentRid(id);
	if (current) return current;
	const key = aliasKey(id);
	const group =
		key &&
		one<{ first: number; data: Buffer }>(
			'SELECT first, data FROM aliases WHERE prefix = ? AND first <= ? ORDER BY first DESC LIMIT 1',
			key.prefix,
			key.number
		);
	return (
		(group && aliasLookup(group.data, group.first, key.number)) ??
		one<{ rid: number }>('SELECT rid FROM aliases_misc WHERE alias = ?', id)?.rid ??
		null
	);
}

export function resolveEntryId(id: string): string {
	const rid = canonicalRid(id);
	return rid == null ? id : idOf(rid);
}

// ---- word rows ------------------------------------------------------------

const languageIds = () =>
	once('languages', () => new Map(all<{ rid: number; id: string }>('SELECT rowid AS rid, id FROM languages').map((r) => [r.rid, r.id])));

const tagOf = (rid: number): string =>
	once('tags', () => all<{ txt: string }>('SELECT txt FROM tags ORDER BY rowid').map((r) => r.txt))[rid - 1];

export const references = () =>
	once(
		'references',
		() => new Map(all<Reference & { rid: number }>('SELECT rowid AS rid, * FROM "references"').map((r) => [r.rid, r]))
	);

/** Language, origin and flags of every word, by rid: what pages about many words count. `etymon` is the
 *  word that its sounds are compared with, `main` the entry that a mere reference leads to, and
 *  `counts` belongs to headwords: descendants * COUNT_STEP + languages. */
export const words = () =>
	once('words', () => {
		const size = one<{ n: number }>('SELECT MAX(rid) AS n FROM lem_core')!.n + 1;
		const language = new Uint16Array(size);
		const flags = new Uint16Array(size);
		const [origin, etymon, main, counts] = Array.from({ length: 4 }, () => new Uint32Array(size));
		const rows = getDb().prepare('SELECT rid, lang_rid, origin_rid, flags, etymon_rid, link_rid, counts FROM lem_core');
		for (const [rid, ...row] of rows.raw().iterate() as IterableIterator<number[]>) {
			[language[rid], origin[rid], flags[rid], etymon[rid], main[rid], counts[rid]] = row;
		}
		return { language, origin, flags, etymon, main, counts };
	});

export const PRERENDER_LIMIT = process.env.PRERENDER_LIMIT
	? parseInt(process.env.PRERENDER_LIMIT, 10)
	: Infinity;

export function limit<T>(rows: T[]): T[] {
	return Number.isFinite(PRERENDER_LIMIT) ? rows.slice(0, PRERENDER_LIMIT) : rows;
}

// ---- id enumerations for prerender `entries()` ---------------------------

/** The words whose pages are finished in advance: every headword, and every other word that another
 *  language has a word from. The pages of the rest are drawn in the browser. */
export function allEntryIds(): { entry: string }[] {
	const parts = all<{ data: Buffer }>('SELECT data FROM entry_lex ORDER BY part');
	const found = new Set(parts.flatMap((part) => readDeltas(part.data)));
	const { language, origin } = words();
	origin.forEach((older, rid) => {
		if (older && language[older] && language[rid] && language[older] !== language[rid]) found.add(older);
	});
	return limit([...found]).map((rid) => ({ entry: idOf(rid) }));
}

export function allLanguageIds(): { lang1: string }[] {
	return limit(all<{ lang1: string }>(`SELECT id AS lang1 FROM languages ORDER BY "order", name`));
}

export function allDialectIds(): { lang1: string }[] {
	return limit(all<{ lang1: string }>(`SELECT id AS lang1 FROM dialects ORDER BY language_id, name, id`));
}

export function allReferenceIds(): { ref: string }[] {
	return limit(all<{ ref: string }>(`SELECT id AS ref FROM "references" ORDER BY short, id`));
}

export const allTextIds = (): { text: string }[] =>
	limit(textRows().filter((text) => text.words)).map(({ id }) => ({ text: id }));

// ---- single-record loads --------------------------------------------------

export type EntryMeta = Omit<Lemma, 'language'> & { language: Language | null };

export function getEntryMeta(id: string): EntryMeta | null {
	const rid = canonicalRid(id);
	const row = rid && one<RawLem>(`SELECT ${LEM_COLUMNS} FROM lem WHERE rid = ?`, rid);
	if (!row) return null;
	const { rid: _rid, childRids: _children, citations, ...entry } = hydrateLem(row, {
		id: idOf,
		languageId: (lang) => languageIds().get(lang) ?? '',
		tag: tagOf,
		cognateset: (set) => one<{ txt: string }>('SELECT txt FROM cogsets WHERE rowid = ?', set)?.txt ?? '',
		cladeNames: once('clades', () =>
			all<{ name: string }>('SELECT name FROM mask_clades ORDER BY rowid').map((r) => r.name)
		)
	});
	return {
		...(entry as unknown as Lemma),
		...textsOf(rid, citations),
		references: referencesOf(citations),
		language: entry.language_id == null ? null : getLanguageRow(entry.language_id)
	};
}

/** One item per reference, its locators joined, by label. */
function referencesOf(citations: Citation[]): Reference[] {
	const byReference = new Map<number, Reference>();
	for (const { ref, locator } of citations) {
		const existing = byReference.get(ref);
		if (existing) {
			if (locator && !existing.locator?.split('; ').includes(locator))
				existing.locator = [existing.locator, locator].filter(Boolean).join('; ');
			continue;
		}
		const row = references().get(ref);
		if (!row) continue;
		byReference.set(ref, {
			id: row.id,
			short: row.short,
			source: row.source,
			progress: row.progress,
			provenance: row.provenance,
			editor: row.editor,
			ocr: row.ocr,
			etymology_provenance: row.etymology_provenance,
			lemma_count: row.lemma_count,
			unetymologised_count: row.unetymologised_count,
			locator: locator || undefined
		});
	}
	return [...byReference.values()].sort((a, b) => (a.short ?? '').localeCompare(b.short ?? ''));
}

/** The dictionary text of a word: as blocks, and as the one string they make up. */
function textsOf(rid: number, citations: Citation[]): Pick<Lemma, 'etymology' | 'text_blocks'> {
	const rows = all<{
		position: number;
		kind: string;
		format: EntryTextBlock['format'];
		content: string;
		main: number;
		cite: number | null;
		ref_rid: number | null;
		locator: string | null;
	}>(
		`SELECT t.key % ${SLOTS} AS position, k.txt AS kind, f.txt AS format,
		        COALESCE(t.txt, (SELECT earlier.txt FROM texts earlier WHERE earlier.key = t.same_as)) AS content,
		        t.main, t.cite, t.ref_rid, t.locator
		   FROM texts t JOIN text_kinds k ON k.rowid = t.kind_rid JOIN text_formats f ON f.rowid = t.format_rid
		  WHERE t.key BETWEEN ? AND ? ORDER BY t.key`,
		...keysOf(rid)
	);
	const main = rows.filter((t) => t.main).map((t) => t.content);
	return {
		etymology: main.length ? main.join('<!--addendum-->') : undefined,
		text_blocks: rows
			.filter((t) => t.main !== 2)
			.map(({ position, kind, format, content, cite, ref_rid, locator }): EntryTextBlock => {
				const own = cite == null ? null : citations[cite];
				const source = references().get(own?.ref ?? ref_rid ?? 0);
				return {
					position,
					kind,
					format,
					content,
					source_id: source?.id ?? null,
					source_label: source?.short ?? null,
					source_citation: source?.source ?? null,
					source_progress: source?.progress ?? null,
					source_provenance: source?.provenance ?? null,
					source_editor: source?.editor ?? null,
					source_ocr: source?.ocr ?? null,
					source_lemma_count: source?.lemma_count ?? null,
					source_unetymologised_count: source?.unetymologised_count ?? null,
					locator: (own ? own.locator : locator) || null
				};
			})
	};
}

export interface DerivedTerm {
	id: string;
	word: string;
	gloss: string;
	reflex_count: number;
	lang_count: number;
}
export interface EntryGraph {
	ancestors: { id: string; word: string }[]; // etyma this one derives from
	derived: DerivedTerm[]; // same-language etyma derived from this one
}

/** The derivation-graph neighbours of an entry (few per node, so prerendered for SEO). */
export function getEntryGraph(id: string): EntryGraph {
	const rid = currentRid(id);
	if (rid == null) return { ancestors: [], derived: [] };
	const formation = `key BETWEEN ? AND ? AND kind IN (${KIND_COMPONENT}, ${KIND_DERIVED}) AND rank = 1`;
	const ancestors = all<{ id: string; word: string }>(
		`SELECT id, word FROM edges WHERE ${formation} ORDER BY COALESCE(pos, 0), key`,
		...keysOf(rid)
	);
	// a word that contains the entry twice is still one derived term
	const derived = all<{ id: string; word: string; gloss: string; counts: number | null }>(
		`SELECT id, word, gloss, counts FROM edges_down
		  WHERE ${formation} AND origin_rid IS NULL AND lang_rid IS (SELECT lang_rid FROM lem_core WHERE rid = ?)
		  GROUP BY edge / ${SLOTS} ORDER BY edge / ${SLOTS}`,
		...keysOf(rid),
		rid
	);
	return {
		ancestors,
		derived: derived.map(({ id, word, gloss, counts }) => ({
			id,
			word,
			gloss,
			reflex_count: Math.floor((counts ?? 0) / COUNT_STEP),
			lang_count: (counts ?? 0) % COUNT_STEP
		}))
	};
}

export function getLanguageRow(id: string): Language | null {
	return one<Language>(`SELECT ${LANGUAGE_COLS} FROM languages WHERE id = ?`, id) ?? null;
}

export function getDialectLanguageId(id: string): string | null {
	return one<{ language_id: string }>('SELECT language_id FROM dialects WHERE id = ?', id)?.language_id ?? null;
}

export function allLanguages(): Language[] {
	return all<Language>(`SELECT ${LANGUAGE_COLS} FROM languages ORDER BY "order", name`);
}

/** The list of all languages that have words, with their places to three decimals. */
export function languageList(): LanguageListRow[] {
	type Row = { id: string; name: string; clade: string; long: number | null; lat: number | null; words: number; marker: string | null; dialects: number };
	const near = (degrees: number | null) => degrees && Math.round(degrees * 1000) / 1000;
	return all<Row>(
		`SELECT id, name, clade, long, lat, lemma_count AS words, map_marker AS marker,
		        (SELECT count(*) FROM dialects d WHERE d.language_id = languages.id AND d.lemma_count > 0) AS dialects
		 FROM languages WHERE lemma_count > 0 ORDER BY name, id`
	).map(({ id, name, clade, long, lat, words, marker, dialects }) => {
		// a rhombus marks what nobody speaks today
		const time = /^(Proto|Pre)-/.test(name) ? 2 : (marker ?? '').includes('polygon') ? 1 : 0;
		return [id, name, clade ?? '', near(long), near(lat), words, time, dialects];
	});
}

/** The dialects of every language and where they were recorded, for the search of the list above. */
export function dialectPlaces(): Record<string, string[]> {
	const places: Record<string, string[]> = {};
	for (const { language, dialect, location } of all<{ language: string; dialect: string; location: string | null }>(
		'SELECT language_id AS language, dialect, location FROM dialects WHERE lemma_count > 0 ORDER BY language_id, dialect'
	))
		(places[language] ??= []).push(location?.startsWith(dialect) ? location : [dialect, location].filter(Boolean).join(', '));
	return places;
}

export function getReferenceRow(id: string): Reference | null {
	return one<Reference>('SELECT * FROM "references" WHERE id = ?', id) ?? null;
}

export function allReferences(): Reference[] {
	return all<Reference>('SELECT * FROM "references" ORDER BY short, id');
}

/** Include direct citations and attributed prose, matching references.lemma_count. */
export function allReferenceCladeDistributions(): Record<string, { clade: string; count: number }[]> {
	const cladeOf = new Map(
		all<{ rid: number; clade: string | null }>('SELECT rowid AS rid, clade FROM languages').map((r) => [
			r.rid,
			r.clade || 'Unknown'
		])
	);
	const members = new Map<number, Set<number>>([...references().keys()].map((rid) => [rid, new Set()]));
	for (const { part, data } of all<{ part: number; data: Buffer }>('SELECT part, data FROM ref_lex')) {
		const lemmas = members.get(Math.floor(part / LIST_PART))!;
		for (const rid of readDeltas(data)) lemmas.add(rid);
	}
	// The listing index excludes redirects; the bibliography's counts include them.
	const redirects = all<{ rid: number; refs: Buffer }>(
		'SELECT rid, refs FROM lem_core WHERE link_rid IS NOT NULL AND refs IS NOT NULL'
	);
	for (const { rid, refs } of redirects) for (const ref of readVarints(refs)) members.get(ref)!.add(rid);
	// A text that belongs to one of the word's own citations is counted already.
	for (const { ref_rid, rid } of all<{ ref_rid: number; rid: number }>(
		`SELECT DISTINCT ref_rid, key / ${SLOTS} AS rid FROM texts WHERE ref_rid IS NOT NULL`
	))
		members.get(ref_rid)!.add(rid);
	const rank = (clade: string) => {
		const index = CLADE_ORDER.indexOf(clade);
		return index < 0 ? CLADE_ORDER.length : index;
	};
	const { language } = words();
	return Object.fromEntries(
		[...members].map(([ref, lemmas]) => {
			const counts = new Map<string, number>();
			for (const rid of lemmas) {
				const clade = cladeOf.get(language[rid]) ?? 'Unknown';
				counts.set(clade, (counts.get(clade) ?? 0) + 1);
			}
			return [
				references().get(ref)!.id,
				[...counts]
					.map(([clade, count]) => ({ clade, count }))
					.sort((a, b) => rank(a.clade) - rank(b.clade) || a.clade.localeCompare(b.clade))
			];
		})
	);
}

// ---- the texts that dictionaries cite -------------------------------------

type TextRow = Omit<TextPage, 'language' | 'datedBy' | 'languages' | 'sources' | 'near'> & {
	rid: number;
	language_id: string | null;
	language: string | null;
	date_source: string;
};
/** All texts in the order of their dates, those without one last. */
const textRows = () =>
	once('texts', () =>
		all<TextRow>(
			`SELECT t.rowid AS rid, t.id, title, author, kind, year_from AS "from", year_to AS "to", circa, date_source, note,
			        words, firsts, l.id AS language_id, l.name AS language
			 FROM cited_texts t LEFT JOIN languages l ON l.rowid = lang_rid ORDER BY t.rowid`
		)
	);

/** Every text that some word is cited from. */
export function textList(): TextList {
	const languages: string[] = [];
	const indexOf = (language: string) => {
		if (!languages.includes(language)) languages.push(language);
		return languages.indexOf(language);
	};
	const texts = textRows()
		.filter((text) => text.words)
		.map(({ id, title, author, language, kind, from, to, circa, words }): TextListRow => [
			id, title, author, indexOf(language ?? ''), kind, from, to, circa, words
		]);
	return { words: one<{ n: number }>('SELECT count(*) AS n FROM attestations')!.n, languages, texts };
}

/** The works that a text has its date from, with their pages: `hastings2002[137];keay1920[52]`. */
const dateSources = (text: TextRow) =>
	[...text.date_source.matchAll(/([^;[]+)(?:\[([^\]]*)\])?/g)].map(([, source, pages]) => ({ id: source.trim(), pages: pages ?? '' }));

/** The texts that have their date from a work, by date. */
export const textsDatedBy = (reference: string) =>
	textRows()
		.filter((text) => text.words && dateSources(text).some(({ id }) => id === reference))
		.map(({ id, title, author, from, to, circa }) => ({ id, title, author, from, to, circa }));

/** How many texts before and after a text its page shows. */
const NEAR = 4;

export function getText(id: string): TextPage | null {
	const row = textRows().find((text) => text.id === id);
	if (!row) return null;
	const { rid, language_id, language, date_source: _, ...text } = row;
	const rids = all<{ data: Buffer }>(
		'SELECT data FROM text_lex WHERE part BETWEEN ? AND ? ORDER BY part',
		rid * LIST_PART,
		(rid + 1) * LIST_PART - 1
	).flatMap(({ data }) => readDeltas(data));
	const most = (counts: Map<number, number>) => [...counts].sort((a, b) => b[1] - a[1]);
	const [byLanguage, bySource] = [new Map<number, number>(), new Map<number, number>()];
	const add = (counts: Map<number, number>, key: number) => counts.set(key, (counts.get(key) ?? 0) + 1);
	for (const { lang_rid, refs } of all<{ lang_rid: number; refs: Buffer | null }>(
		`SELECT lang_rid, refs FROM lem_core WHERE rid IN ${IN_JSON}`,
		jsonList(rids)
	)) {
		add(byLanguage, lang_rid);
		for (const ref of new Set(readVarints(refs))) add(bySource, ref);
	}
	const byId = once('references by id', () => new Map([...references().values()].map((r) => [r.id, r])));
	const dated = textRows().filter((other) => other.words && other.to !== null);
	const at = dated.findIndex((other) => other.id === id);
	return {
		...text,
		language: language_id === null ? null : { id: language_id, name: language! },
		datedBy: dateSources(row).map((source) => ({ reference: byId.get(source.id) ?? null, ...source })),
		languages: most(byLanguage).map(([lang, words]) => {
			const { id, name } = once('languages by rid', () =>
				new Map(all<{ rid: number; id: string; name: string }>('SELECT rowid AS rid, id, name FROM languages').map((l) => [l.rid, l]))
			).get(lang)!;
			return { id, name, words };
		}),
		sources: most(bySource).map(([ref, words]) => ({ reference: references().get(ref)!, words })),
		near:
			at < 0
				? []
				: dated.slice(Math.max(0, at - NEAR), at + NEAR + 1).map(({ id, title, author, from, to, circa, language, words }) => ({
						id, title, author, from, to, circa, words, language: language ?? ''
					}))
	};
}

// ---- global corpus stats --------------------------------------------------

/**
 * The headline size of the corpus, for the front page and the About page. The totals come from the
 * `meta` table (built by build_static_db.py), so they match the counts the list pages show.
 */
export function globalStats(): GlobalStats {
	const total = (key: string) => one<{ value: number }>('SELECT value FROM meta WHERE key = ?', key)?.value ?? 0;
	const count = (table: string) => one<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE lemma_count > 0`)!.n;
	return {
		entries: total('total_entries'),
		forms: total('total_lexicon'),
		languages: count('languages'),
		dialects: count('dialects')
	};
}

/**
 * Every language and dialect with a place on the map, those with most words first. A language that
 * has dialects stands for the words that belong to none of them. Lists collected at the same place
 * share a dot, which is named after the longest one.
 */
export function coverage(): Coverage {
	type Row = { id: string; name: string; long: number | null; lat: number | null; words: number };
	const languages = all<Row & { clade: string }>(
		'SELECT id, name, clade, long, lat, lemma_count AS words FROM languages WHERE lemma_count > 0 ORDER BY id'
	);
	const dialects = all<Row & { language: string }>(
		`SELECT language_id AS language, id, dialect AS name, long, lat, lemma_count AS words
		 FROM dialects WHERE lemma_count > 0 AND long IS NOT NULL ORDER BY lemma_count DESC, token`
	);
	const families = COVERAGE_FAMILIES.map((name) => ({ name, languages: 0, words: 0 }));
	const familyOf = languages.map(({ clade }) => COVERAGE_FAMILIES.indexOf(coverageFamily(clade)));
	languages.forEach(({ words }, i) => {
		families[familyOf[i]].languages++;
		families[familyOf[i]].words += words;
	});

	const dots = new Map<string, { place: CoveragePlace; longest: number }>();
	const put = ({ long, lat }: Row, words: number, language: number, ...dialect: string[]) => {
		if (words <= 0 || long === null || lat === null) return;
		const at = [long, lat].map((degrees) => Math.round(degrees * 100) / 100);
		const key = [...at, familyOf[language]].join();
		const dot = dots.get(key);
		const total = words + (dot?.place[3] ?? 0);
		if (dot && dot.longest >= words) dot.place[3] = total;
		else dots.set(key, { place: [at[0], at[1], familyOf[language], total, language, ...dialect], longest: words });
	};
	const indexOf = new Map(languages.map(({ id }, i) => [id, i]));
	const rest = languages.map(({ words }) => words);
	for (const dialect of dialects) {
		const language = indexOf.get(dialect.language);
		if (language === undefined) continue;
		put(dialect, dialect.words, language, dialect.name, dialect.id);
		rest[language] -= dialect.words;
	}
	languages.forEach((language, i) => put(language, rest[i], i));

	return {
		families,
		languages: languages.map(({ id, name }) => [id, name]),
		places: [...dots.values()].map(({ place }) => place).sort((a, b) => b[3] - a[3])
	};
}

const COVERAGE_FAMILIES = [
	'Indo-Aryan',
	'Dravidian',
	'Iranian',
	'Munda',
	'Nuristani',
	'Burushaski',
	'Nihali',
	'Tibeto-Burman and others'
];

function coverageFamily(clade: string): string {
	if (COVERAGE_FAMILIES.includes(clade)) return clade;
	if (clade === 'Migratory') return 'Indo-Aryan'; // Romani, Domari and Lomavren
	const family = cladeFamily(clade);
	return family === 'Other' ? COVERAGE_FAMILIES.at(-1)! : family;
}
