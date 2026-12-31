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
 * PRERENDER_LIMIT (optional env): cap how many entry/language/reference pages are prerendered.
 * For fast LOCAL build smoke-tests only — production must prerender everything.
 */
import Database from 'better-sqlite3';
import { statSync } from 'node:fs';
import { dev } from '$app/environment';
import { cladeFamily } from '$lib/cladeTree';
import { CLADE_ORDER } from '$lib/clades';
import { bestEtymologyGuess, type GuessForm } from '$lib/etymologyGuess';
import {
	aliasKey,
	aliasLookup,
	decodeIdChunk,
	hydrateLem,
	idCandidates,
	idSlot,
	readChildren,
	readDeltas,
	readVarints,
	COUNT_STEP,
	FLAG_OCR,
	ID_CHUNK,
	KIND_COMPONENT,
	KIND_DERIVED,
	LEM_COLUMNS,
	LIST_PART,
	RELATION,
	REL_UNLINKED,
	REL_VARIANT,
	SLOTS,
	type Citation,
	type RawLem
} from '$lib/dbCodec';
import type {
	AttestationPlace,
	ConceptAttestation,
	ConceptBarGroup,
	ConceptDetail,
	ConceptEtymon,
	ConceptRow,
	Coverage,
	CoveragePlace,
	EntryTextBlock,
	GlobalStats,
	Language,
	Lemma,
	Reference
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

/** Language, origin and flags of every word, by rid: what pages about many words count. */
export const words = () =>
	once('words', () => {
		const size = one<{ n: number }>('SELECT MAX(rid) AS n FROM lem_core')!.n + 1;
		const language = new Uint16Array(size);
		const origin = new Uint32Array(size);
		const flags = new Uint8Array(size);
		const rows = getDb().prepare('SELECT rid, lang_rid, origin_rid, flags FROM lem_core').raw().iterate();
		for (const [rid, lang, from, bits] of rows as IterableIterator<number[]>) {
			language[rid] = lang ?? 0;
			origin[rid] = from ?? 0;
			flags[rid] = bits;
		}
		return { language, origin, flags };
	});

export const PRERENDER_LIMIT = process.env.PRERENDER_LIMIT
	? parseInt(process.env.PRERENDER_LIMIT, 10)
	: Infinity;

function limit<T>(rows: T[]): T[] {
	return Number.isFinite(PRERENDER_LIMIT) ? rows.slice(0, PRERENDER_LIMIT) : rows;
}

// ---- id enumerations for prerender `entries()` ---------------------------

export function allEntryIds(): { entry: string }[] {
	const parts = all<{ data: Buffer }>('SELECT data FROM entry_lex ORDER BY part');
	return limit(parts.flatMap((part) => readDeltas(part.data))).map((rid) => ({ entry: idOf(rid) }));
}

/** The entries that get a file of their own: the headwords, and the words under them that have a
 * bar in the list of meanings. Any other word opens through the SPA fallback. */
export function allEntryPages(): { entry: string }[] {
	const inBars = allConcepts().flatMap((concept) => (concept.bars ?? []).map((bar) => ({ entry: bar.etymon })));
	return limit([...new Map([...allEntryIds(), ...inBars].map((page) => [page.entry, page])).values()]);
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

export function allConceptIds(): { id: string }[] {
	const rows = all<{ id: number }>(
		`SELECT id FROM concepts WHERE form_count > 0 ORDER BY etyma_count DESC, name`
	);
	return limit(rows.map((r) => ({ id: String(r.id) })));
}

/** The concept the atlas opens on when no id is given: the most widely attested one. */
export function defaultConceptId(): string | null {
	const row = one<{ id: number }>(
		`SELECT id FROM concepts WHERE form_count > 0 ORDER BY form_count DESC, name LIMIT 1`
	);
	return row ? String(row.id) : null;
}

// ---- concepts -------------------------------------------------------------

const BAR_SEGMENTS = 16;
const REFLEX_FAMILIES = ['Indo-Iranian', 'Dravidian', 'Other'] as const;

function reflexFamily(clade: string | null): (typeof REFLEX_FAMILIES)[number] {
	const family = clade ? cladeFamily(clade) : 'Other';
	if (family === 'Indo-Aryan' || family === 'Iranian') return 'Indo-Iranian';
	if (family === 'Dravidian') return 'Dravidian';
	return 'Other';
}

/** The dictionary a numeric/prefixed etymon id comes from. */
function etymonSource(id: string): string {
	if (/^d\d/.test(id)) return 'DEDR';
	if (/^m\d/.test(id)) return 'Munda';
	if (/^r\d/.test(id)) return 'CDIAL'; // Sanskrit verbal roots (√…), the deepest IA etyma
	if (/^\d/.test(id)) return 'CDIAL';
	return 'other';
}

/** The words that express a concept, in display order. */
const formsOfConcept = (id: number): number[] =>
	readDeltas(one<{ data: Buffer }>('SELECT data FROM concept_forms WHERE concept_id = ?', id)?.data);

export function allConcepts(): ConceptRow[] {
	const concepts = all<ConceptRow>(
		`SELECT id, name, category, etyma_count, unetym_count, lang_count, form_count
		 FROM concepts WHERE form_count > 0 ORDER BY etyma_count DESC, name`
	);
	const langFamilies = new Map(
		all<{ rid: number; clade: string | null }>('SELECT rowid AS rid, clade FROM languages').map((r) => [
			r.rid,
			reflexFamily(r.clade)
		])
	);
	const { language, origin, flags } = words();
	const barsOf = (counts: Map<number, number>) => {
		const list = [...counts]
			.map(([entry, n]) => ({ etymon: idOf(entry), n }))
			.sort((a, b) => b.n - a.n || a.etymon.localeCompare(b.etymon));
		return {
			bars: list.slice(0, BAR_SEGMENTS),
			rest: list.slice(BAR_SEGMENTS).reduce((sum, b) => sum + b.n, 0)
		};
	};
	for (const c of concepts) {
		// Count each concept-linked form under the immediate entry it belongs to.
		const byImm = new Map<number, number>();
		const byFamilyImm = new Map(REFLEX_FAMILIES.map((family) => [family, new Map<number, number>()]));
		const familyUnetym = new Map(REFLEX_FAMILIES.map((family) => [family, 0]));
		for (const rid of formsOfConcept(c.id)) {
			const family = langFamilies.get(language[rid]) ?? 'Other';
			if ((flags[rid] & RELATION) === REL_UNLINKED) {
				familyUnetym.set(family, (familyUnetym.get(family) ?? 0) + 1);
				continue;
			}
			const imm = origin[rid] || rid;
			byImm.set(imm, (byImm.get(imm) ?? 0) + 1);
			const familyCounts = byFamilyImm.get(family)!;
			familyCounts.set(imm, (familyCounts.get(imm) ?? 0) + 1);
		}
		Object.assign(c, barsOf(byImm));
		c.reflex_family_bars = REFLEX_FAMILIES.map(
			(family): ConceptBarGroup => ({
				family,
				...barsOf(byFamilyImm.get(family)!),
				unetym_count: familyUnetym.get(family) ?? 0
			})
		);
	}
	return concepts;
}

// Dialect tokens that carry coordinates, keyed by the token as it appears in lemma tags.
const dialectPoints = () =>
	once(
		'dialects',
		() =>
			new Map(
				all<{ token: string; name: string; lat: number; long: number }>(
					'SELECT token, name, lat, long FROM dialects WHERE lat IS NOT NULL AND long IS NOT NULL'
				).map((r) => [r.token, { name: r.name, lat: r.lat, long: r.long }])
			)
	);

/**
 * Where a form should be plotted: one point per located dialect it is tagged with, falling back
 * to the language's own point when it carries no located dialect tag.
 */
function placesFor(
	tags: string[],
	language: string | null,
	lat: number | null,
	long: number | null
): AttestationPlace[] {
	const points = dialectPoints();
	const tagged = tags
		.map((t) => {
			const d = points.get(t);
			return d && { key: t, name: `${language ?? '—'}: ${d.name}`, lat: d.lat, long: d.long };
		})
		.filter((p): p is AttestationPlace => !!p);
	if (tagged.length) return tagged;
	if (language && lat != null && long != null)
		return [{ key: `language:${language}`, name: language, lat, long }];
	return [];
}

/** The direct descendants of an etymon, for guessing. Kept, as an etymon serves many concepts. */
const guessReflexes = (rid: number): GuessForm[] =>
	once(`reflexes ${rid}`, () => {
		const row = one<{ children: Buffer | null }>('SELECT children FROM lem_core WHERE rid = ?', rid);
		return all<{ word: string; phonemic: string | null; lang_rid: number | null }>(
			`SELECT word, phonemic, lang_rid FROM lem WHERE rid IN ${IN_JSON} AND link_rid IS NULL`,
			jsonList(readChildren(rid, row?.children))
		).map((r) => ({ word: r.word, phonemic: r.phonemic, language_id: languageIds().get(r.lang_rid ?? 0) ?? null }));
	});

export function getConceptDetail(id: string): ConceptDetail | null {
	const concept = one<ConceptRow>(
		`SELECT id, name, category, etyma_count, unetym_count, lang_count, form_count
		 FROM concepts WHERE id = ?`,
		id
	);
	if (!concept) return null;

	const linked = all<{
		rid: number;
		word: string;
		gloss: string;
		phonemic: string | null;
		flags: number;
		origin_rid: number | null;
		tags: Buffer | null;
		language_id: string | null;
		language: string | null;
		clade: string | null;
		color: string | null;
		lat: number | null;
		long: number | null;
		lorder: number | null;
		map_marker: string | null;
	}>(
		`SELECT l.rid, l.word, l.gloss, l.phonemic, l.flags, l.origin_rid, l.tags,
		        lang.id AS language_id, lang.name AS language, lang.clade, lang.color, lang.lat, lang.long,
		        lang."order" AS lorder, lang.map_marker
		 FROM lem l LEFT JOIN languages lang ON lang.rowid = l.lang_rid
		 WHERE l.rid IN ${IN_JSON}`,
		jsonList(formsOfConcept(concept.id))
	);
	// by immediate etymon id (binary), then language order (NULLs first), then word
	linked.sort((a, b) => {
		const ea = idOf(a.origin_rid ?? a.rid);
		const eb = idOf(b.origin_rid ?? b.rid);
		if (ea !== eb) return ea < eb ? -1 : 1;
		const la = a.lorder ?? -Infinity;
		const lb = b.lorder ?? -Infinity;
		if (la !== lb) return la - lb;
		const wa = a.word ?? '';
		const wb = b.word ?? '';
		if (wa !== wb) return wa < wb ? -1 : 1;
		return a.rid - b.rid;
	});

	// A variant's edge points at the form it varies, not at an etymon — so an alternate of a
	// reflex would otherwise be grouped under that reflex, inventing an "etymon" that is really
	// just another attestation. Resolve each variant through its target to the target's own
	// etymon (and drop it into the unetymologised pile if the target has none).
	const { origin, flags } = words();
	/** The etymon a concept-linked row belongs under, or null if it has none. */
	const etymonRidFor = (r: { rid: number; flags: number; origin_rid: number | null }): number | null => {
		const relation = r.flags & RELATION;
		if (relation === REL_UNLINKED) return null;
		if (relation !== REL_VARIANT) return r.origin_rid ?? r.rid;
		if (r.origin_rid == null || (flags[r.origin_rid] & RELATION) === REL_UNLINKED) return null;
		// if the target is itself an entry (no origin), that entry is the etymon
		return origin[r.origin_rid] || r.origin_rid;
	};

	const entryRids = new Set(linked.map(etymonRidFor).filter((rid): rid is number => rid != null));
	const heads = new Map(
		all<{ rid: number; word: string; gloss: string; flags: number; language: string | null; clade: string | null }>(
			`SELECT l.rid, l.word, l.gloss, l.flags, lang.name AS language, lang.clade
			 FROM lem l LEFT JOIN languages lang ON lang.rowid = l.lang_rid WHERE l.rid IN ${IN_JSON}`,
			jsonList(entryRids)
		).map((r) => [r.rid, r])
	);

	const byEtymon = new Map<number, ConceptEtymon>();
	const unetym: ConceptAttestation[] = [];
	const soundByForm = new Map<string, string>();
	for (const r of linked) {
		const formId = idOf(r.rid);
		const att: ConceptAttestation = {
			form_id: formId,
			word: r.word,
			gloss: r.gloss,
			language_id: r.language_id,
			language: r.language,
			clade: r.clade,
			color: r.color,
			lat: r.lat,
			long: r.long,
			places: placesFor(readVarints(r.tags).map(tagOf), r.language, r.lat, r.long),
			ocr: r.flags & FLAG_OCR ? 1 : 0,
			// the curated per-language marker is a rhombus for historical and reconstructed
			// languages and a circle for living ones — the same distinction the atlas draws
			historical: (r.map_marker ?? '').includes('polygon')
		};
		soundByForm.set(formId, r.phonemic || r.word);
		const entry = etymonRidFor(r);
		if (entry == null) {
			unetym.push(att);
			continue;
		}
		let e = byEtymon.get(entry);
		if (!e) {
			const entryId = idOf(entry);
			const head = heads.get(entry);
			e = {
				etymon: entryId,
				word: head?.word || entryId,
				gloss: head?.gloss ?? '',
				source: etymonSource(entryId),
				language: head?.language ?? null,
				clade: head?.clade ?? null,
				languages: [],
				forms: [],
				ocr: (head?.flags ?? 0) & FLAG_OCR ? 1 : 0
			};
			byEtymon.set(entry, e);
		}
		e.forms.push(att);
		if (att.language && !e.languages.includes(att.language)) e.languages.push(att.language);
	}
	// ranked by how many languages attest the etymon, not how many forms: a single language with
	// a dozen variant spellings is not better evidence than a dozen languages with one each
	const etyma = [...byEtymon.values()].sort(
		(a, b) => b.languages.length - a.languages.length || b.forms.length - a.forms.length
	);
	// A concept page may preview unlinked forms under a best-guess etymon. The candidate pool is
	// deliberately only these already-attested etyma; this never proposes an etymon on semantic
	// evidence from some other concept, and it remains a display-only suggestion.
	if (unetym.length && byEtymon.size) {
		const guessCandidates = [...byEtymon].map(([rid, etymon]) => ({
			value: etymon.etymon,
			headword: etymon.word,
			reflexes: guessReflexes(rid)
		}));
		for (const form of unetym) {
			const guess = bestEtymologyGuess(
				{
					word: form.word,
					phonemic: soundByForm.get(form.form_id),
					language_id: form.language_id
				},
				guessCandidates
			);
			if (guess)
				form.best_guess = {
					etymon: guess.value,
					similarity: guess.similarity,
					matched_word: guess.matchedWord
				};
		}
	}
	return { concept, etyma, unetym };
}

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
