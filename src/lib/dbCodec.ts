/**
 * dbCodec.ts — how the site database (scripts/site_db.py) writes numbers, lists and ids.
 *
 * MUST stay in sync with scripts/site_db.py, which documents the tables; scripts/verify_site_db.mjs
 * reads every row back through this module. Shared by the browser, the prerender and tests, so no
 * SvelteKit imports here.
 */

/** Consecutive rids per row of `ids`. */
export const ID_CHUNK = 256;
/** Rids per row of a stored list (`lang_lex`, `ref_lex`, `entry_lex`); key = owner * this + part. */
export const LIST_PART = 4096;
/** Tables with several rows per word are keyed by rid * this + n. */
export const SLOTS = 4096;
/** Joins locators, variant forms, … inside one text. */
export const SEP = '\x1f';

/** A stem of an entry of DEDR is a part of it, with a number behind a dot: d228.5 of d228. Its words hang on the stem, and
 *  the stem on the entry or on another of its stems. */
export const isStem = (id: string): boolean => /^d\d.*\.\d+$/.test(id);

// ── lists of numbers (unsigned LEB128 varints) ──────────────────────────────

export function readVarints(blob: Uint8Array | null | undefined): number[] {
	const out: number[] = [];
	if (!blob) return out;
	let n = 0;
	let scale = 1;
	for (let i = 0; i < blob.length; i++) {
		const b = blob[i];
		n += (b & 127) * scale;
		if (b > 127) scale *= 128;
		else {
			out.push(n);
			n = 0;
			scale = 1;
		}
	}
	return out;
}

/** A flat varint list as consecutive pairs. */
export function readPairs(blob: Uint8Array | null | undefined): [number, number][] {
	const values = readVarints(blob);
	const out: [number, number][] = [];
	for (let i = 0; i + 1 < values.length; i += 2) out.push([values[i], values[i + 1]]);
	return out;
}

/** Sorted values stored as differences. */
export function readDeltas(blob: Uint8Array | null | undefined): number[] {
	let value = 0;
	return readVarints(blob).map((step) => (value += step));
}

export const unzigzag = (v: number): number => (v % 2 ? -(v + 1) / 2 : v / 2);

/** Rids of a word's descendants, in display order; stored relative to its own rid. */
export function readChildren(rid: number, blob: Uint8Array | null | undefined): number[] {
	const values = readVarints(blob);
	if (values.length) values[0] = rid + unzigzag(values[0]);
	for (let i = 1; i < values.length; i++) values[i] += values[i - 1];
	return values;
}

/** The families of consecutive words, as a row of `families` has them; 0 for a word without one. */
export function readFamilies(blob: Uint8Array | null | undefined): number[] {
	let family = 0;
	return readVarints(blob).map((v) => (v ? (family += unzigzag(v - 1)) : 0));
}

// ── public ids ──────────────────────────────────────────────────────────────

const HASH_ALPHABET = '234567abcdefghijklmnopqrstuvwxyz';
const text = new TextDecoder();

/** The ids of one row of `ids`: how many less one, a tag byte for each, then their payloads. */
export function decodeIdChunk(blob: Uint8Array): string[] {
	const size = blob[0] + 1;
	const out: string[] = [];
	let at = 1 + size;
	const varint = () => {
		let v = 0;
		for (let scale = 1; ; scale *= 128) {
			const b = blob[at++];
			v += (b & 127) * scale;
			if (b < 128) return v;
		}
	};
	for (let i = 0; i < size; i++) {
		switch (blob[1 + i]) {
			case 1: {
				// 64 bits, the high bits of a 65-bit number written as 13 letters
				let id = '';
				let bits = 0;
				let have = 0;
				for (let k = 0; k < 8; k++) {
					bits = (bits << 8) | blob[at++];
					have += 8;
					while (have >= 5) {
						have -= 5;
						id += HASH_ALPHABET[(bits >> have) & 31];
					}
					bits &= (1 << have) - 1;
				}
				out.push('f_' + id + HASH_ALPHABET[(bits << 1) & 31]);
				break;
			}
			case 2:
				out.push(String(varint()));
				break;
			case 3:
				out.push(`${varint()}-${varint()}`);
				break;
			case 4:
				out.push(varint() + String.fromCharCode(blob[at++]));
				break;
			case 5:
				out.push('d' + varint());
				break;
			default: {
				const length = varint();
				out.push(text.decode(blob.subarray(at, at + length)));
				at += length;
			}
		}
	}
	if (at !== blob.length) throw new Error('damaged id table');
	return out;
}

/** 32-bit FNV-1a with a final mix; `id_lookup` is keyed by its top bits. */
export function hashId(id: string): number {
	let h = 0x811c9dc5;
	for (const b of new TextEncoder().encode(id)) h = Math.imul(h ^ b, 0x01000193);
	h ^= h >>> 15;
	h = Math.imul(h, 0x85ebca6b);
	h ^= h >>> 13;
	h = Math.imul(h, 0xc2b2ae35);
	return (h ^ (h >>> 16)) >>> 0;
}

/** Where to look an id up: the bucket, and the check bits its entry carries there. */
export function idSlot(id: string, bucketBits: number, checkBits: number): { bucket: number; check: number } {
	const h = hashId(id);
	return {
		bucket: h >>> (32 - bucketBits),
		check: (h >>> (32 - bucketBits - checkBits)) & ((1 << checkBits) - 1)
	};
}

/** Rids in a bucket whose check bits match: nearly always one, and still to be confirmed. */
export function idCandidates(blob: Uint8Array | null | undefined, check: number): number[] {
	const values = readVarints(blob);
	const out: number[] = [];
	for (let i = 0, seen = 0; i < values.length; i += 2) {
		seen += values[i];
		if (seen === check) out.push(values[i + 1]);
		else if (seen > check) break;
	}
	return out;
}

/** Split a retired id into the prefix and number `aliases` is keyed by, if it has that form. */
export function aliasKey(id: string): { prefix: string; number: number } | null {
	const m = /^(.*)-(0|[1-9]\d*)$/s.exec(id);
	return m && m[2].length <= 15 ? { prefix: m[1], number: Number(m[2]) } : null;
}

/** The rid of a retired id in the row of `aliases` that starts at `first`. */
export function aliasLookup(blob: Uint8Array, first: number, number: number): number | null {
	const values = readVarints(blob);
	for (let i = 0, n = first, rid = 0; i < values.length && n <= number; i += 2) {
		n += values[i];
		rid += unzigzag(values[i + 1]);
		if (n === number) return rid;
	}
	return null;
}

// ── flags and codes ─────────────────────────────────────────────────────────

export const FLAG_OCR = 8;
export const FLAG_SECTION = 16;
export const FLAG_LOAN_SOURCE = 32;
export const FLAG_HAS_ALT = 64;
/** Listed on the Entries page. Independent of having an origin: a dictionary headword remains a
 *  headword after it gains an accepted external ancestor. */
export const FLAG_ENTRY = 128;
/** A compound or a derived word: it has links to the words that it is built from. */
export const FLAG_BUILT = 256;
/** The low three bits of `flags`. */
export const RELATION = 7;
export const REL_REFLEX = 1,
	REL_VARIANT = 2,
	REL_BORROWED = 3,
	REL_UNLINKED = 4;
/** What says of a word that it is linked to nothing, neither to an older word nor to those that it is
 *  built from: these bits are then REL_UNLINKED. */
export const ANY_LINK = RELATION | FLAG_BUILT;
/** `edges.kind` for word formation (1–3 mirror the relations above). */
export const KIND_COMPONENT = 5,
	KIND_DERIVED = 6;

export const RELATION_NAME = [null, 'reflex', 'variant', 'borrowed', 'unlinked'];

/** `counts` packs two numbers: descendants * 1024 + languages. */
export const COUNT_STEP = 1024;

/** Names of the set bits, sorted. Masks can exceed 32 bits, hence no bitwise operators. */
export function decodeCladeMask(mask: number | bigint | null, names: string[]): string | null {
	const value = Number(mask);
	if (!value) return null;
	return names
		.filter((_, i) => Math.floor(value / 2 ** i) % 2 === 1)
		.sort()
		.join(',');
}

// ── word rows ───────────────────────────────────────────────────────────────

/** A row of the `lem` view or of `heads` (which has the same columns and more). */
export interface RawLem {
	rid: number;
	word: string | null;
	gloss: string | null;
	native: string | null;
	phonemic: string | null;
	notes: string | null;
	lang_rid: number | null;
	origin_rid: number | null;
	etymon_rid: number | null;
	link_rid: number | null;
	cogset_rid: number | null;
	clades_mask: number | null;
	counts: number | null;
	flags: number;
	tags: Uint8Array | null;
	refs: Uint8Array | null;
	locs: string | null;
	children: Uint8Array | null;
}

export const LEM_COLUMNS =
	'rid, word, gloss, native, phonemic, notes, lang_rid, origin_rid, etymon_rid, link_rid, ' +
	'cogset_rid, clades_mask, counts, flags, tags, refs, locs, children';

/** What a row points at, resolved by the caller. */
export interface HydrateContext {
	id: (rid: number) => string;
	languageId: (rid: number) => string;
	tag: (tagRid: number) => string;
	cognateset: (cogsetRid: number) => string;
	cladeNames: string[];
}

/** One citation of a word: a reference, and the page or entry it gives. */
export interface Citation {
	ref: number;
	locator: string;
}

export function citationsOf(row: Pick<RawLem, 'refs' | 'locs'>): Citation[] {
	const locators = row.locs?.split(SEP);
	return readVarints(row.refs).map((ref, i) => ({ ref, locator: locators?.[i] ?? '' }));
}

/** What the table `texts` has about the sources of a text. */
export interface TextSources {
	/** the word's citation that is its first source, or else its own */
	cite: number | null;
	ref_rid: number | null;
	locator: string | null;
	/** the others, where it names several */
	also: string | null;
}
export function sourcesOfText({ cite, ref_rid, locator, also }: TextSources, ofWord: Citation[]): Citation[] {
	const first = cite != null ? [ofWord[cite]] : ref_rid ? [{ ref: ref_rid, locator: locator ?? '' }] : [];
	return [...first, ...(JSON.parse(also ?? '[]') as [number, string][]).map(([ref, locator]) => ({ ref, locator }))];
}

/** Rebuild the word shape that components use. `rid`, `citations` and `childRids` are internal. */
export function hydrateLem(row: RawLem, context: HydrateContext) {
	const relation = RELATION_NAME[row.flags & RELATION] ?? null;
	const origin = row.origin_rid ? context.id(row.origin_rid) : null;
	return {
		rid: row.rid,
		citations: citationsOf(row),
		childRids: readChildren(row.rid, row.children),
		id: context.id(row.rid),
		word: row.word,
		gloss: row.gloss,
		native: row.native,
		phonemic: row.phonemic,
		notes: row.notes ?? '',
		order: row.rid,
		language_id: row.lang_rid != null ? context.languageId(row.lang_rid) : null,
		origin_lemma_id: origin,
		variant_of: relation === 'variant' ? origin : null,
		redirect_to: row.link_rid ? context.id(row.link_rid) : null,
		borrowed_from: relation === 'borrowed' ? origin : null,
		tags: row.tags && readVarints(row.tags).map(context.tag).join(' '),
		// attested words without a cognate set have always read '' here, others null
		cognateset: row.cogset_rid != null ? context.cognateset(row.cogset_rid) : row.origin_rid ? '' : null,
		clades: decodeCladeMask(row.clades_mask, context.cladeNames),
		reflex_count: row.counts != null ? Math.floor(row.counts / COUNT_STEP) : undefined,
		lang_count: row.counts != null ? row.counts % COUNT_STEP : undefined,
		relation,
		ocr: row.flags & FLAG_OCR ? 1 : 0,
		hasAlternates: row.flags & FLAG_HAS_ALT ? 1 : 0,
		built: row.flags & FLAG_BUILT ? 1 : 0
	};
}
