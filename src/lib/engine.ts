/**
 * engine.ts — answers queries from a packed database that is mostly not here yet.
 *
 * SQL runs in SQLite (WebAssembly) on a read-only file whose pages come from `Pack`. SQLite reads
 * synchronously, so when it asks for a page that has not been fetched it is handed a stand-in
 * leaf page with a single empty row and the page is noted down. After the run the noted blocks
 * are fetched together and the statement runs again, until nothing was missing; only that last
 * result counts. A page that reads ten places of the database therefore costs one or two round
 * trips, not ten.
 *
 * Lists and searches do not go through SQL. `select` evaluates a small filter language directly
 * on the columns inside the blocks, which searches every word in the corpus in milliseconds.
 *
 * Runs in src/lib/sqlite.worker.ts in the browser and in Node for tests.
 */
import type { Pack, Tree } from './pack.ts';
import { blobColumn, integerColumn, readsByColumn, textColumn, valuesAt, type Block } from './pageCodec.ts';
import {
	decodeIdChunk,
	idCandidates,
	idSlot,
	readDeltas,
	readFamilies,
	readVarints,
	ID_CHUNK,
	LIST_PART,
	SLOTS
} from './dbCodec.ts';
import { foldedWords, unicodeSearchFold } from './unicodeSearch.ts';

export type Row = Record<string, unknown>;

/** Which rows of the word table (`lem`) or of the headword table (`heads`) a list shows. */
export type Filter =
	| { all: Filter[] }
	| { any: Filter[] }
	| { not: Filter }
	/** a text column contains this; `fold` ignores diacritics and compatibility variants. `at` wants it at
	 *  the start of a word of the text, at the start of the whole text, or to be the whole text. */
	| { text: string; contains: string; fold: boolean; at?: Place }
	/** words with this spelling (wordKeys in spelling.ts) or, unless it is the whole, one that begins like it */
	| { spelled: string; whole: boolean }
	/** a number (after `& mask`) is one of these */
	| { number: string; mask?: number; in: number[] }
	/** a number is NULL */
	| { empty: string }
	/** a list column shares a member with these */
	| { list: string; has: number[] }
	/** the decimal digits of floor(column / div) % mod contain this */
	| { digits: string; div?: number; mod?: number; contains: string }
	/** exactly these rows */
	| { rows: number[] }
	/** the words of these languages or sources or cited texts, or with these tags, from their stored lists */
	| { listed: ListTable; owners: number[] }
	/** words whose origin (always a headword) satisfies a filter on `heads` */
	| { origin: Filter }
	/** the words in the family of one of these words, which has to be a headword, without itself */
	| { familyOf: Filter }
	/** retired entries that only point elsewhere */
	| { redirect: true };

/** The stored lists of words: of the languages, the sources, the tags, and the cited texts. */
type ListTable = 'lang_lex' | 'ref_lex' | 'tag_lex' | 'text_lex' | 'text_firsts';

/** Where in a text something is looked for. */
type Place = 'word' | 'start' | 'whole';

export interface Order {
	column: string;
	descending: boolean;
	/** sort by floor(column / div) % mod … */
	div?: number;
	mod?: number;
	/** … or by the rank of the value, for columns that hold an id; rank 0 sorts like NULL */
	ranks?: number[];
}

/** All words, the headwords among them, or the words with a sound alignment. */
export type From = 'lem' | 'heads' | 'alignment';

export interface Selection {
	from: From;
	where: Filter;
	order?: Order;
	offset?: number;
	limit?: number;
}

/** Sound alignments of some words: for each, which entries of `pairs` it consists of. */
export interface Alignments {
	starts: Uint32Array;
	members: Uint32Array;
	pairs: { id: number; etymon: string; reflex: string; change: string }[];
}

/** Columns of all matching rows: numbers with -1 for NULL, or lists packed back to back. */
export interface Columns {
	rids: Int32Array;
	numbers: Record<string, Int32Array>;
	lists: Record<string, { starts: Uint32Array; values: Uint32Array }>;
}

/** Rows held by column. */
type SourceName = From | 'align_pair';

/** Where each source keeps its columns: its first table unless listed here. */
const TABLES: Record<SourceName, { main: string; [column: string]: string }> = {
	lem: {
		main: 'lem_core',
		...{ word: 'lem_word', phonemic: 'lem_word' },
		...{ gloss: 'lem_gloss', notes: 'lem_gloss', locs: 'lem_gloss' },
		native: 'lem_native'
	},
	heads: { main: 'heads', notes: 'heads_more', phonemic: 'heads_more' },
	alignment: { main: 'alignment' },
	align_pair: { main: 'align_pair' }
};
/** Columns of `lem` with an index of the single words in their texts, and the table of it. */
const INDEXES: Record<string, string> = { gloss: 'gloss_lex', notes: 'note_lex' };
/** Comes after all other characters. */
const LAST = '\u{10ffff}';
const TEXTS = ['word', 'phonemic', 'native', 'gloss', 'notes', 'variant_forms', 'parent_words', 'comparison_words'];
/** Tables with rows for single words, and how far apart the keys of neighbouring words are. */
const WORD_TABLES = new Map([
	...[
		...['lem_core', 'lem_word', 'lem_gloss', 'lem_native', 'far_origins', 'heads', 'heads_more', 'alignment'],
		...['form_concepts', 'attestations']
	].map((name) => [name, 1] as const),
	...['texts', 'edges', 'edges_down', 'comparisons', 'compared'].map((name) => [name, SLOTS] as const)
]);
/** Those that only lists read. */
const LIST_TABLES = ['heads', 'heads_more'];

const NONE = -1;
const WORD_CHARACTER = /[\p{L}\p{M}\p{N}]/u;
/** Strings kept in memory for searching, in UTF-16 units. */
const TEXT_BUDGET = 40e6;
/** A table is read from end to end in parts of so many blocks, this many parts at a time. */
const PART = 40;
const PARTS_AHEAD = 4;

let instances = 0;

/* eslint-disable @typescript-eslint/no-explicit-any */
export class Engine {
	private readonly sqlite3: any;
	readonly pack: Pack;
	private readonly db: any;
	private readonly missing = new Set<number>();
	private stale = false;
	private generation = 1;
	private readonly tablesUsed = new Map<string, Tree[]>();
	private readonly sources = new Map<SourceName, Promise<Source>>();
	private readonly results = new Map<string, Promise<Int32Array>>();
	/** queries in progress; blocks are only let go when there are none */
	private active = 0;

	constructor(sqlite3: any, pack: Pack) {
		this.sqlite3 = sqlite3;
		this.pack = pack;
		const name = `jambu-pack-${++instances}`;
		this.installFileLayer(name);
		// SQLite reports the errors that stand-in pages cause; only the real ones are of interest.
		const { warn } = sqlite3.config;
		sqlite3.config.warn = (...args: unknown[]) => {
			if (!this.missing.size) warn(...args);
		};
		this.db = new sqlite3.oo1.DB({ filename: 'jambu.db', flags: 'r', vfs: name });
	}

	// ── SQLite's view of the file ─────────────────────────────────────────────

	private installFileLayer(name: string): void {
		const { capi, wasm, vfs } = this.sqlite3;
		const { pack } = this;
		const size = pack.pageCount * pack.pageSize;
		const methods = new capi.sqlite3_io_methods();
		methods.$iVersion = 1;
		const layer = new capi.sqlite3_vfs();
		const usual = new capi.sqlite3_vfs(capi.sqlite3_vfs_find(null));
		layer.$iVersion = 1;
		layer.$szOsFile = capi.sqlite3_file.structInfo.sizeof;
		layer.$mxPathname = 512;
		layer.$xRandomness = usual.$xRandomness;
		layer.$xSleep = usual.$xSleep;
		// A function can only be installed under one signature, so each use needs its own.
		const ok = () => () => 0;
		const refuse = () => () => capi.SQLITE_READONLY;
		vfs.installVfs({
			io: {
				struct: methods,
				methods: {
					xClose: ok(),
					xRead: (_file: number, target: number, length: number, offset: number | bigint) => {
						const at = Number(offset);
						const heap = wasm.heap8u() as Uint8Array;
						if (at >= size) {
							heap.fill(0, target, target + length);
							return capi.SQLITE_IOERR_SHORT_READ;
						}
						const number = Math.floor(at / pack.pageSize) + 1;
						const from = at % pack.pageSize;
						try {
							const page = pack.page(number) ?? this.standIn(number);
							heap.set(page.subarray(from, from + length), target);
						} catch (error) {
							console.error(error);
							return capi.SQLITE_IOERR_READ;
						}
						// SQLite drops its page cache whenever these change counters do.
						if (number === 1)
							for (const field of [24, 92])
								for (let i = 0; i < 4; i++)
									if (field + i >= from && field + i < from + length)
										heap[target + field + i - from] = (this.generation >>> (24 - 8 * i)) & 255;
						return 0;
					},
					xWrite: refuse(),
					xTruncate: refuse(),
					xSync: ok(),
					xFileSize: (_file: number, out: number) => {
						wasm.poke64(out, BigInt(size));
						return 0;
					},
					xLock: ok(),
					xUnlock: ok(),
					xCheckReservedLock: (_file: number, out: number) => {
						wasm.poke32(out, 0);
						return 0;
					},
					xFileControl: () => capi.SQLITE_NOTFOUND,
					xSectorSize: () => 4096,
					xDeviceCharacteristics: ok()
				}
			},
			vfs: {
				struct: layer,
				name,
				methods: {
					xOpen: (_vfs: number, _path: number, file: number, flags: number, outFlags: number) => {
						const handle = new capi.sqlite3_file(file);
						handle.$pMethods = methods.pointer;
						handle.dispose();
						if (outFlags) wasm.poke32(outFlags, flags);
						return 0;
					},
					xDelete: refuse(),
					xAccess: (_vfs: number, _path: number, _flags: number, out: number) => {
						wasm.poke32(out, 0);
						return 0;
					},
					xFullPathname: (_vfs: number, path: number, length: number, out: number) =>
						wasm.cstrncpy(out, path, length) < length ? 0 : capi.SQLITE_CANTOPEN,
					xGetLastError: ok()
				}
			}
		});
	}

	/**
	 * What SQLite gets for a page that is not here: a leaf with one empty row. In a table the row
	 * carries the last rowid the real page may hold, so range scans still stop where they should
	 * and visit exactly the pages they need.
	 */
	private standIn(number: number): Uint8Array {
		this.missing.add(number);
		this.stale = true;
		const { pack } = this;
		const page = new Uint8Array(pack.pageSize);
		const tree = pack.treeOfPage(number);
		page[0] = tree.leaf;
		page[4] = 1; // cells
		const cell: number[] = [];
		if (tree.leaf === 13) {
			let rowid = pack.rowsOfLeaf(tree, number)?.[1] ?? 1;
			const digits = [rowid % 128];
			while ((rowid = Math.floor(rowid / 128))) digits.unshift((rowid % 128) | 128);
			cell.push(2, ...digits, 2, 0);
		} else cell.push(3, 3, 0, 9);
		const at = pack.pageSize - cell.length;
		page.set(cell, at);
		page[5] = page[8] = at >> 8; // where cells start, and where the first one is
		page[6] = page[9] = at & 255;
		return page;
	}

	/**
	 * Run one statement. `rows` lists the word rows it will read, when the caller knows them: their
	 * blocks are then fetched up front, together, in every word table the statement uses.
	 */
	async query(sql: string, params: unknown[] = [], rows?: number[]): Promise<Row[]> {
		this.active++;
		try {
			if (rows?.length) await this.pack.load(this.blocksFor(this.wordTables(sql), rows));
			for (let round = 0; ; round++) {
				let result: Row[] = [];
				let failure: unknown = null;
				this.missing.clear();
				if (this.stale) {
					this.generation = (this.generation + 1) >>> 0;
					this.stale = false;
				}
				try {
					result = this.db.exec({
						sql,
						bind: params.length ? params : undefined,
						rowMode: 'object',
						returnValue: 'resultRows'
					});
				} catch (error) {
					failure = error;
				}
				if (!this.missing.size) {
					if (failure) throw failure;
					return result;
				}
				if (round > 60) throw new Error('a query keeps asking for more of the database');
				await this.pack.load([...this.missing].map((page) => this.pack.blockWithPage(page)));
			}
		} finally {
			this.release();
		}
	}

	private release(): void {
		if (--this.active === 0) this.pack.trim();
	}

	/** The word tables a statement reads, asked from SQLite's own query plan. */
	private wordTables(sql: string): Tree[] {
		let trees = this.tablesUsed.get(sql);
		if (!trees) {
			const plan = this.db.exec({
				sql: 'EXPLAIN ' + sql,
				rowMode: 'object',
				returnValue: 'resultRows'
			}) as { opcode: string; p2: number }[];
			trees = plan
				.filter((step) => step.opcode === 'OpenRead')
				.map((step) => this.pack.treeByRoot.get(step.p2))
				.filter((tree): tree is Tree => !!tree && WORD_TABLES.has(tree.name));
			this.tablesUsed.set(sql, trees);
		}
		return trees;
	}

	/** The blocks with what a word table holds about the words `from`..`to`. */
	private wordBlocks(tree: Tree, from: number, to: number): number[] {
		const step = WORD_TABLES.get(tree.name)!;
		return this.pack.blocksWithRows(tree, from * step, to * step + step - 1);
	}

	private blocksFor(trees: Tree[], rows: number[]): Set<number> {
		const blocks = new Set<number>();
		for (const tree of trees) for (const rid of rows) for (const b of this.wordBlocks(tree, rid, rid)) blocks.add(b);
		return blocks;
	}

	/**
	 * Fetch what pages about a word read, ahead of their queries. Its family is stored around it, so
	 * this window has all of it for 97 in 100 words, and costs little more than the word alone.
	 */
	async expect(rid: number): Promise<void> {
		const [from, to] = [rid - 200, rid + 300];
		const blocks = this.idBlocks(from, to);
		for (const name of WORD_TABLES.keys())
			if (!LIST_TABLES.includes(name)) blocks.push(...this.wordBlocks(this.pack.treeByName.get(name)!, from, to));
		await this.pack.load(blocks);
	}

	// ── public ids ────────────────────────────────────────────────────────────

	private idBlocks(from: number, to: number): number[] {
		const { firstBlock, endBlock } = this.pack.treeByName.get('ids')!;
		const block = (rid: number) => firstBlock + Math.floor((rid - 1) / ID_CHUNK);
		const out: number[] = [];
		for (let b = block(Math.max(1, from)); b <= Math.min(block(to), endBlock - 1); b++) out.push(b);
		return out;
	}

	/** The row a current public id belongs to. */
	async find(id: string): Promise<number | null> {
		const settings = await this.query("SELECT key, value FROM meta WHERE key IN ('id_bits', 'check_bits')");
		const { id_bits, check_bits } = Object.fromEntries(settings.map((r) => [r.key, r.value]));
		const { bucket, check } = idSlot(id, id_bits, check_bits);
		const [row] = await this.query('SELECT data FROM id_lookup WHERE bucket = ?', [bucket]);
		const candidates = idCandidates(row?.data as Uint8Array, check); // nearly always one, and the right one
		for (const rid of candidates) this.expect(rid).catch(() => {});
		return candidates[(await this.ids(candidates)).indexOf(id)] ?? null;
	}

	/** The public ids of these rows, in the same order. */
	async ids(rows: number[]): Promise<string[]> {
		this.active++;
		try {
			await this.pack.load(new Set(rows.flatMap((rid) => this.idBlocks(rid, rid))));
			const chunks = new Map<number, string[]>();
			return rows.map((rid) => {
				const [block] = this.idBlocks(rid, rid);
				let chunk = chunks.get(block);
				if (!chunk) chunks.set(block, (chunk = decodeIdChunk(this.pack.flat(block))));
				return chunk[(rid - 1) % ID_CHUNK];
			});
		} finally {
			this.release();
		}
	}

	// ── lists and searches ────────────────────────────────────────────────────

	/** How many rows match, and one page of them (or all of them without a limit). */
	async select(selection: Selection): Promise<{ count: number; rids: Int32Array }> {
		this.active++;
		try {
			const { from, where, order, offset = 0, limit = Infinity } = selection;
			const rids = await this.matches(from, where);
			const end = Math.min(rids.length, offset + limit);
			if (!order) return { count: rids.length, rids: rids.slice(offset, end) };
			const source = await this.source(from);
			const sorted = await source.sorted(rids, order, end);
			return { count: rids.length, rids: sorted.slice(offset, end) };
		} finally {
			this.release();
		}
	}

	/** The rows that match, of the last searches without looking again. */
	private matches(from: From, where: Filter): Promise<Int32Array> {
		const key = JSON.stringify([from, where]);
		let rows = this.results.get(key);
		if (rows) this.results.delete(key);
		else rows = this.source(from).then(async (source) => source.rowsIn(await source.evaluate(where, null)));
		this.results.set(key, rows);
		rows.catch(() => this.results.delete(key));
		for (const old of this.results.keys()) {
			if (this.results.size <= 12) break;
			this.results.delete(old);
		}
		return rows;
	}

	/** How many of the matching words each language, source or cited text has, by its stored list. */
	async tally(where: Filter, table: ListTable): Promise<[owner: number, words: number][]> {
		this.active++;
		try {
			const rids = await this.matches('lem', where);
			const wanted = new Uint8Array((rids.at(-1) ?? 0) + 1);
			for (const rid of rids) wanted[rid] = 1;
			const count = new Map<number, number>();
			await this.eachList(table, null, (owner, rows) => {
				let n = 0;
				for (const rid of rows) n += wanted[rid] ?? 0;
				if (n) count.set(owner, (count.get(owner) ?? 0) + n);
			});
			return [...count].sort(([a, m], [b, n]) => n - m || a - b);
		} finally {
			this.release();
		}
	}

	/** The given columns of every matching row, for computations over many of them. */
	async pluck(from: From, where: Filter, numbers: string[], lists: string[] = []): Promise<Columns> {
		this.active++;
		try {
			const source = await this.source(from);
			const found = this.matches(from, where);
			const columns = await source.columns(found, numbers, lists);
			return { rids: (await found).slice(), ...columns };
		} finally {
			this.release();
		}
	}

	/**
	 * Some columns of these rows, which must be in ascending order. This reads them straight from
	 * their blocks: SQLite would first need the whole pages rebuilt, which takes several times as long.
	 */
	async cells(from: From, rids: number[], columns: string[]): Promise<Cells> {
		this.active++;
		try {
			return await (await this.source(from)).cells(rids, columns);
		} finally {
			this.release();
		}
	}

	/** The sound alignments of these words, in the same order; empty where there is none. */
	async alignments(rids: number[]): Promise<Alignments> {
		this.active++;
		try {
			let lists: { starts: Uint32Array; values: ArrayLike<number> };
			const many = rids.length > 2000;
			if (many) {
				const source = await this.source('alignment');
				lists = (await source.columns(Int32Array.from(rids), [], ['segs'])).lists.segs;
			} else {
				const rows = await this.query(
					'SELECT rid, segs FROM alignment WHERE rid IN (SELECT value FROM json_each(?))',
					[JSON.stringify(rids)],
					rids
				);
				const segments = new Map(rows.map((r) => [r.rid, readVarints(r.segs as Uint8Array)]));
				const starts = new Uint32Array(rids.length + 1);
				rids.forEach((rid, i) => (starts[i + 1] = starts[i] + (segments.get(rid)?.length ?? 0)));
				lists = { starts, values: rids.flatMap((rid) => segments.get(rid) ?? []) };
			}
			const ids = [...new Set(Array.from(lists.values))].sort((a, b) => a - b);
			const pairs = await (many ? this.manyPairs(ids) : this.pairs(ids));
			const place = new Map(ids.map((id, i) => [id, i]));
			return { starts: lists.starts, members: Uint32Array.from(lists.values, (id) => place.get(id)!), pairs };
		} finally {
			this.release();
		}
	}

	/** Pairs of sounds, in ascending order of these ids. */
	private async pairs(ids: number[]): Promise<Alignments['pairs']> {
		const sql = 'SELECT id, etymon, reflex, change FROM align_pair WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id';
		return (await this.query(sql, [JSON.stringify(ids)])) as unknown as Alignments['pairs'];
	}

	/** The same without SQL, which fetches the whole table but is faster from a few thousand on. */
	private async manyPairs(ids: number[]): Promise<Alignments['pairs']> {
		const source = await this.source('align_pair');
		const { etymon, reflex, change } = (await source.cells(ids, ['etymon', 'reflex', 'change'])) as Record<string, string[]>;
		return ids.map((id, i) => ({ id, etymon: etymon[i], reflex: reflex[i], change: change[i] }));
	}

	source(name: SourceName): Promise<Source> {
		let source = this.sources.get(name);
		if (!source) {
			source = Source.open(this, name);
			this.sources.set(name, source);
			source.catch(() => this.sources.delete(name));
		}
		return source;
	}

	/** The rows in some lists of a table like `lang_lex`, one list after the other. */
	async listed(table: string, owners: Iterable<number>): Promise<number[]> {
		const out: number[] = [];
		await this.eachList(table, new Set(owners), (_, rows) => {
			for (const rid of rows) out.push(rid);
		});
		return out;
	}

	/** Calls back with the lists of these owners, or of all, which can come in several parts. */
	private async eachList(table: string, owners: Set<number> | null, visit: (owner: number, rows: number[]) => void): Promise<void> {
		const { pack } = this;
		const tree = pack.treeByName.get(table)!;
		const blocks = new Set<number>(owners ? [] : pack.leafBlocks(tree));
		for (const owner of owners ?? [])
			for (const b of pack.blocksWithRows(tree, owner * LIST_PART, (owner + 1) * LIST_PART - 1)) blocks.add(b);
		await pack.load(blocks);
		const add = (part: number, data: Uint8Array | null) => {
			const owner = Math.floor(part / LIST_PART);
			if (data && (!owners || owners.has(owner))) visit(owner, readDeltas(data));
		};
		for (const b of [...blocks].sort((x, y) => x - y)) {
			const block = pack.block(b);
			if (readsByColumn(block)) blobColumn(block, 1).forEach((data, i) => add(block.rowids[i], data));
			else
				for (const row of await this.rowsOfPlainBlock(table, ...pack.rowsOfBlock(tree, b)))
					add(row.part as number, row.data as Uint8Array);
		}
	}

	private redirectRows: Promise<number[]> | null = null;
	redirects(): Promise<number[]> {
		return (this.redirectRows ??= this.query("SELECT value FROM meta WHERE key = 'redirects'").then(
			([row]) => readDeltas(row.value as Uint8Array)
		));
	}

	/** The family of every word, by position; -1 for none. */
	async families(): Promise<Int32Array> {
		const families = joined(await this.query('SELECT data FROM families ORDER BY part'), readFamilies);
		for (let i = 0; i < families.length; i++) families[i] ||= NONE;
		return families;
	}

	/** The flags of every word, by position. */
	async flags(): Promise<Int32Array> {
		return joined(await this.query('SELECT data FROM flags ORDER BY part'), readVarints);
	}

	/** Rows of `heads` that satisfy a filter, as descendants' origins. */
	async childrenOf(where: Filter): Promise<number[]> {
		const heads = await this.source('heads');
		return heads.children(await heads.evaluate(where, null));
	}

	columnsOf(table: string): string[] {
		return (this.db.exec({ sql: `PRAGMA table_info(${table})`, rowMode: 'object', returnValue: 'resultRows' }) as { name: string }[]).map(
			(c) => c.name
		);
	}

	/** Blocks that hold plain pages cannot be read by column; ask SQL for them instead. */
	async rowsOfPlainBlock(table: string, from: number, to: number): Promise<Row[]> {
		return this.query(`SELECT rowid AS rid, * FROM ${table} WHERE rowid BETWEEN ? AND ? ORDER BY rowid`, [from, to]);
	}
}

/** A number for every word, from a table with those of many words in each row. */
function joined(rows: Row[], read: (data: Uint8Array) => number[]): Int32Array {
	const parts = rows.map((row) => read(row.data as Uint8Array));
	const out = new Int32Array(parts.reduce((sum, part) => sum + part.length, 0));
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

/** Buffers in an answer that can be handed over to another thread instead of copied. The engine keeps
 *  none of what it answers with. */
export function buffersOf(value: unknown, depth = 0): ArrayBuffer[] {
	if (value instanceof Int32Array || value instanceof Uint32Array) return [value.buffer as ArrayBuffer];
	if (depth > 3 || !value || typeof value !== 'object' || Array.isArray(value)) return [];
	return Object.values(value).flatMap((v) => buffersOf(v, depth + 1));
}

type Cell = number | string | Uint8Array | null;
/** Columns of some rows. Blobs come as the bytes of all rows and where each row's start. */
export type Cells = Record<string, Cell[] | { starts: Uint32Array; bytes: Uint8Array }>;

/** Many small arrays are slow to send from the database thread to the page, one large one is not. */
function packed(blobs: Cell[]): { starts: Uint32Array; bytes: Uint8Array } {
	const starts = new Uint32Array(blobs.length + 1);
	blobs.forEach((blob, i) => (starts[i + 1] = starts[i] + ((blob as Uint8Array | null)?.length ?? 0)));
	const bytes = new Uint8Array(starts[blobs.length]);
	blobs.forEach((blob, i) => blob && bytes.set(blob as Uint8Array, starts[i]));
	return { starts, bytes };
}

/** The forms in which texts are compared. Each works on many texts at once, separated by NUL. */
const IN_FORM = {
	raw: (text: string) => text,
	lower: (text: string) => text.toLowerCase(),
	fold: unicodeSearchFold
};
type TextForm = keyof typeof IN_FORM;

/** Text of one block for searching: rows separated by NUL, and the position of its first row. */
interface TextBlock {
	text: string;
	/** position of each row of the block in the source; null when they follow each other */
	at: Int32Array | null;
	first: number;
}

/**
 * The rows of `lem` (rid 1..N, position rid - 1) or `heads`, held by column. Filters evaluate to
 * one byte per row.
 */
class Source {
	private readonly numbers = new Map<string, Promise<Int32Array>>();
	private readonly lists = new Map<string, Promise<{ starts: Uint32Array; values: Uint32Array }>>();
	private readonly texts = new Map<string, (TextBlock | undefined)[]>();
	private readonly tables = new Map<string, { tree: Tree; columns: string[]; blocks: number[]; ranges: [number, number][] }>();
	private readonly engine: Engine;
	private readonly name: SourceName;
	readonly size: number;
	/** rid of each row; null when it is simply position + 1 */
	private readonly rids: Int32Array | null;

	private constructor(engine: Engine, name: SourceName, size: number, rids: Int32Array | null) {
		this.engine = engine;
		this.name = name;
		this.size = size;
		this.rids = rids;
	}

	static async open(engine: Engine, name: SourceName): Promise<Source> {
		const { pack } = engine;
		if (name === 'lem') {
			const [row] = await engine.query("SELECT value FROM meta WHERE key = 'total_lemmas'");
			return new Source(engine, name, Number(row.value), null);
		}
		// The others are small enough to hold all of them.
		const tree = pack.treeByName.get(TABLES[name].main)!;
		const blocks = pack.leafBlocks(tree);
		await pack.load(blocks);
		const rids: number[] = [];
		for (const b of blocks) {
			const block = pack.block(b);
			if (block.columnar) for (const rid of block.rowids) rids.push(rid);
			else for (const row of await engine.rowsOfPlainBlock(tree.name, ...pack.rowsOfBlock(tree, b))) rids.push(row.rid as number);
		}
		return new Source(engine, name, rids.length, Int32Array.from(rids));
	}

	private position(rid: number): number {
		if (!this.rids) return rid >= 1 && rid <= this.size ? rid - 1 : NONE;
		let low = 0;
		let high = this.rids.length - 1;
		while (low <= high) {
			const mid = (low + high) >> 1;
			if (this.rids[mid] === rid) return mid;
			if (this.rids[mid] < rid) low = mid + 1;
			else high = mid - 1;
		}
		return NONE;
	}

	/** Positions of a filter's rows → their rids, in display order. */
	rowsIn(mask: Uint8Array): Int32Array {
		let count = 0;
		for (let i = 0; i < mask.length; i++) count += mask[i];
		const out = new Int32Array(count);
		for (let i = 0, n = 0; n < count; i++) if (mask[i]) out[n++] = this.rids ? this.rids[i] : i + 1;
		return out;
	}

	private table(column: string) {
		const name = TABLES[this.name][column] ?? TABLES[this.name].main;
		let table = this.tables.get(name);
		if (!table) {
			const { pack } = this.engine;
			const tree = pack.treeByName.get(name)!;
			const blocks = pack.leafBlocks(tree);
			table = { tree, columns: this.engine.columnsOf(name), blocks, ranges: blocks.map((b) => pack.rowsOfBlock(tree, b)) };
			this.tables.set(name, table);
		}
		const index = table.columns.indexOf(column);
		if (index < 0) throw new Error(`no column ${column} in ${name}`);
		return { ...table, name, index };
	}

	/** Positions of rows that a block lists in ascending order. */
	private positions(rids: ArrayLike<number>): Int32Array {
		const out = new Int32Array(rids.length);
		const first = this.position(rids[0]);
		// Neighbours in one table nearly always are in the other.
		if (first !== NONE && this.position(rids[rids.length - 1]) === first + rids.length - 1)
			for (let i = 0; i < out.length; i++) out[i] = first + i;
		else for (let i = 0; i < out.length; i++) out[i] = this.position(rids[i]);
		return out;
	}

	/** Calls back with these blocks of a table in order, while later ones are still on their way. */
	private async eachBlock(
		table: Omit<ReturnType<Source['table']>, 'index'>,
		wanted: number[],
		visit: (block: Block | null, rows: Row[] | null, positions: Int32Array, i: number) => void
	): Promise<void> {
		const { pack } = this.engine;
		const coming: Promise<void>[] = [];
		const fetchPart = () => {
			const part = wanted.slice(coming.length * PART, (coming.length + 1) * PART);
			coming.push(pack.load(part.map((i) => table.blocks[i])));
			coming[coming.length - 1].catch(() => {}); // reported when its turn comes
		};
		while (coming.length < PARTS_AHEAD) fetchPart();
		for (let part = 0; part * PART < wanted.length; part++) {
			await coming[part];
			fetchPart();
			for (const i of wanted.slice(part * PART, (part + 1) * PART)) {
				const block = pack.block(table.blocks[i]);
				if (readsByColumn(block)) visit(block, null, this.positions(block.rowids), i);
				else {
					const rows = await this.engine.rowsOfPlainBlock(table.name, ...table.ranges[i]);
					visit(null, rows, this.positions(rows.map((r) => r.rid as number)), i);
				}
			}
		}
	}

	/** One number per row, -1 for NULL. The words also have their `family` for one (site_db.py). */
	private number(column: string): Promise<Int32Array> {
		let values = this.numbers.get(column);
		if (!values) {
			values = (async () => {
				if (column === 'family') return this.engine.families();
				if (column === 'flags' && this.name === 'lem') return this.engine.flags();
				const table = this.table(column);
				const out = new Int32Array(this.size).fill(NONE);
				await this.eachBlock(table, [...table.blocks.keys()], (block, rows, positions) => {
					const read = block ? integerColumn(block, table.index) : rows!.map((r) => (r[column] ?? NaN) as number);
					for (let i = 0; i < positions.length; i++) if (read[i] === read[i]) out[positions[i]] = read[i];
				});
				return out;
			})();
			this.numbers.set(column, values);
			values.catch(() => this.numbers.delete(column));
		}
		return values;
	}

	/** The varint lists of a blob column, back to back. */
	private list(column: string): Promise<{ starts: Uint32Array; values: Uint32Array }> {
		let lists = this.lists.get(column);
		if (!lists) {
			lists = (async () => {
				const table = this.table(column);
				const starts = new Uint32Array(this.size + 1);
				const values: number[] = [];
				let next = 0;
				await this.eachBlock(table, [...table.blocks.keys()], (block, rows, positions) => {
					const blobs = block ? blobColumn(block, table.index) : rows!.map((r) => r[column] as Uint8Array | null);
					for (let i = 0; i < positions.length; i++) {
						while (next <= positions[i]) starts[next++] = values.length;
						const blob = blobs[i];
						if (!blob) continue;
						for (let k = 0, v = 0, shift = 0; k < blob.length; k++) {
							v |= (blob[k] & 127) << shift;
							if (blob[k] < 128) {
								values.push(v >>> 0);
								v = shift = 0;
							} else shift += 7;
						}
					}
				});
				while (next <= this.size) starts[next++] = values.length;
				return { starts, values: Uint32Array.from(values) };
			})();
			this.lists.set(column, lists);
			lists.catch(() => this.lists.delete(column));
		}
		return lists;
	}

	/** Searchable text of the blocks that can hold a wanted row. */
	private async text(column: string, form: TextForm, within: Uint8Array | null): Promise<TextBlock[]> {
		const table = this.table(column);
		const key = `${column} ${form}`;
		let held = this.texts.get(key);
		if (held) this.texts.delete(key);
		else held = new Array(table.blocks.length);
		this.texts.set(key, held); // most recently used last
		const wanted = [...table.blocks.keys()].filter((i) => {
			if (!within || this.rids) return true;
			const [from, to] = table.ranges[i];
			return within.subarray(from - 1, to).includes(1);
		});
		await this.eachBlock(table, wanted.filter((i) => !held[i]), (block, rows, positions, i) => {
			const text = block ? textColumn(block, table.index) : rows!.map((r) => `${r[column] ?? ''}\0`).join('');
			const first = positions[0];
			const consecutive = positions[positions.length - 1] === first + positions.length - 1;
			held[i] = { text: IN_FORM[form](text), first, at: consecutive ? null : positions };
		});
		let total = 0;
		for (const [k, blocks] of [...this.texts].reverse()) {
			for (const b of blocks) total += b?.text.length ?? 0;
			if (total > TEXT_BUDGET && k !== key) this.texts.delete(k);
		}
		return wanted.map((i) => held[i]!);
	}

	/**
	 * One byte per row: 1 where the filter holds. `within` marks the only rows whose answer
	 * matters, so that a search inside a small set does not fetch the text of everything else.
	 */
	async evaluate(filter: Filter, within: Uint8Array | null): Promise<Uint8Array> {
		const { size, engine } = this;
		const mask = new Uint8Array(size);
		if ('all' in filter) {
			// Text is the expensive part, so it goes last and only looks at what is left.
			const [cheap, texts] = [filter.all.filter((f) => !readsText(f)), filter.all.filter(readsText)];
			const masks = await Promise.all(cheap.map((f) => this.evaluate(f, within)));
			let left = within;
			for (const m of masks) left = left ? intersect(left, m) : m;
			for (const f of texts) {
				const m = await this.evaluate(f, left);
				left = left ? intersect(left, m) : m;
			}
			return left ? left.slice() : mask.fill(1);
		}
		if ('any' in filter) {
			for (const m of await Promise.all(filter.any.map((f) => this.evaluate(f, within))))
				for (let i = 0; i < size; i++) mask[i] |= m[i];
			return mask;
		}
		if ('not' in filter) {
			const m = await this.evaluate(filter.not, within);
			for (let i = 0; i < size; i++) mask[i] = m[i] ^ 1;
			return mask;
		}
		if ('text' in filter) {
			const { text: column, fold, at } = filter;
			const form = fold ? 'fold' : 'lower';
			const needle = IN_FORM[form](filter.contains);
			if (!needle || needle.includes('\0')) return mask;
			const index = this.name === 'lem' && fold && at && INDEXES[column];
			if (index) {
				// A text has the needle only if it has the words of it, the last one perhaps as the
				// beginning of a longer word. A single word settles it.
				const words = foldedWords(needle);
				const found = words.map((word) => this.indexed(index, word, !needle.endsWith(word)));
				for (const rows of await Promise.all(found)) within = within ? intersect(within, rows) : rows;
				if (words[0] === needle && at === 'word') return within!;
			}
			return this.scan(column, needle, form, at, within);
		}
		if ('spelled' in filter) return this.indexed('word_lex', filter.spelled, filter.whole);
		if ('number' in filter) {
			if (!filter.in.length) return mask;
			const values = await this.number(filter.number);
			const keep = filter.mask ?? -1;
			const wanted = members(filter.in);
			for (let i = 0; i < size; i++) if (values[i] !== NONE) mask[i] = wanted[values[i] & keep] ?? 0;
			return mask;
		}
		if ('empty' in filter) {
			const values = await this.number(filter.empty);
			for (let i = 0; i < size; i++) mask[i] = values[i] === NONE ? 1 : 0;
			return mask;
		}
		if ('list' in filter) {
			if (!filter.has.length) return mask;
			const { starts, values } = await this.list(filter.list);
			const wanted = members(filter.has);
			for (let i = 0; i < size; i++)
				for (let k = starts[i]; k < starts[i + 1]; k++)
					if (wanted[values[k]]) {
						mask[i] = 1;
						break;
					}
			return mask;
		}
		if ('digits' in filter) {
			const values = await this.number(filter.digits);
			const { div = 1, mod = Infinity, contains } = filter;
			for (let i = 0; i < size; i++)
				if (values[i] !== NONE) mask[i] = String(Math.floor(values[i] / div) % mod).includes(contains) ? 1 : 0;
			return mask;
		}
		if ('familyOf' in filter) {
			const [heads, family] = await Promise.all([this.evaluate(filter.familyOf, null), this.number('family')]);
			for (let i = 0; i < size; i++) if (family[i] !== NONE && family[i] !== i + 1) mask[i] = heads[family[i] - 1];
			return mask;
		}
		let rows: Iterable<number>;
		if ('rows' in filter) rows = filter.rows;
		else if ('listed' in filter) rows = await engine.listed(filter.listed, filter.owners);
		else if ('origin' in filter) rows = await engine.childrenOf(filter.origin);
		else rows = await engine.redirects();
		return this.marked(rows);
	}

	private marked(rows: Iterable<number>): Uint8Array {
		const mask = new Uint8Array(this.size);
		for (const rid of rows) {
			const i = this.position(rid);
			if (i !== NONE) mask[i] = 1;
		}
		return mask;
	}

	/** Rows that an index has under this or, unless it is the whole key, under what begins with it. */
	private async indexed(table: string, start: string, whole: boolean): Promise<Uint8Array> {
		const rows = await this.engine.query(`SELECT data FROM ${table} WHERE word BETWEEN ? AND ?`, [start, whole ? start : start + LAST]);
		return this.marked(rows.flatMap((row) => readDeltas(row.data as Uint8Array)));
	}

	/** Look for a needle, already in the same form, in every text of a column. */
	private async scan(column: string, needle: string, form: TextForm, place: Place | undefined, within: Uint8Array | null): Promise<Uint8Array> {
		const mask = new Uint8Array(this.size);
		const fits = (text: string, hit: number) =>
			place === 'word'
				? !WORD_CHARACTER.test(text[hit - 1] ?? '')
				: (!hit || text[hit - 1] === '\0') && (place === 'start' || text[hit + needle.length] === '\0');
		for (const { text, first, at } of await this.text(column, form, within)) {
			let row = 0;
			let start = 0; // of that row
			for (let hit = text.indexOf(needle); hit >= 0; ) {
				if (place && !fits(text, hit)) {
					hit = text.indexOf(needle, hit + 1);
					continue;
				}
				for (let end = text.indexOf('\0', start); end < hit; end = text.indexOf('\0', start)) {
					row++;
					start = end + 1;
				}
				mask[at ? at[row] : first + row] = 1;
				start = text.indexOf('\0', hit) + 1;
				row++;
				hit = text.indexOf(needle, start);
			}
		}
		return mask;
	}

	/** Every descendant listed by the marked headwords. */
	async children(mask: Uint8Array): Promise<number[]> {
		const { starts, values } = await this.list('children');
		const out: number[] = [];
		for (let i = 0; i < mask.length; i++) {
			if (!mask[i] || starts[i] === starts[i + 1]) continue;
			const first = values[starts[i]];
			let rid = this.rids![i] + (first % 2 ? -(first + 1) / 2 : first / 2);
			out.push(rid);
			for (let k = starts[i] + 1; k < starts[i + 1]; k++) out.push((rid += values[k]));
		}
		return out;
	}

	/** See Engine.cells. */
	async cells(rids: number[], columns: string[]): Promise<Cells> {
		const out: Cells = {};
		const tables = new Map<string, string[]>();
		for (const column of columns) {
			const { name } = this.table(column);
			tables.set(name, [...(tables.get(name) ?? []), column]);
		}
		const readTable = async (names: string[]) => {
			const { index, ...table } = this.table(names[0]);
			const indexes = [index, ...names.slice(1).map((name) => this.table(name).index)];
			const values = names.map(() => new Array<Cell>(rids.length).fill(null));
			/** the blocks with rows that are asked for, and the first of these in each */
			const wanted = new Map<number, number>();
			let next = 0;
			table.ranges.forEach(([, last], i) => {
				const first = next;
				while (next < rids.length && rids[next] <= last) next++;
				if (next > first) wanted.set(i, first);
			});
			await this.eachBlock(table, [...wanted.keys()], (block, rows, _, i) => {
				const present = block ? block.rowids : rows!.map((r) => r.rid as number);
				const places: number[] = [];
				const found: number[] = [];
				for (let k = wanted.get(i)!, row = 0; k < rids.length; k++) {
					while (present[row] < rids[k]) row++;
					if (row >= present.length) break;
					if (present[row] === rids[k]) found.push(row), places.push(k);
				}
				names.forEach((name, c) => {
					const read = block ? valuesAt(block, indexes[c], found) : found.map((row) => rows![row][name] as Cell);
					places.forEach((k, n) => (values[c][k] = read[n]));
				});
			});
			names.forEach((name, c) => (out[name] = values[c].some((v) => v instanceof Uint8Array) ? packed(values[c]) : values[c]));
		};
		await Promise.all([...tables.values()].map(readTable));
		return out;
	}

	/** These columns of these rows; -1 or an empty list for a row the source does not have. Columns are
	 *  read as a whole, so this begins before it is known which rows they are. */
	async columns(rids: Int32Array | Promise<Int32Array>, numbers: string[], lists: string[]): Promise<Omit<Columns, 'rids'>> {
		const positions = (async () => Int32Array.from(await rids, (rid) => this.position(rid)))();
		const out: Omit<Columns, 'rids'> = { numbers: {}, lists: {} };
		await Promise.all([
			...numbers.map(async (name) => {
				const [at, values] = await Promise.all([positions, this.number(name)]);
				out.numbers[name] = at.map((p) => (p === NONE ? NONE : values[p]));
			}),
			...lists.map(async (name) => {
				const [at, { starts, values }] = await Promise.all([positions, this.list(name)]);
				const from = new Uint32Array(at.length + 1);
				at.forEach((p, i) => (from[i + 1] = from[i] + (p === NONE ? 0 : starts[p + 1] - starts[p])));
				const kept = new Uint32Array(from[at.length]);
				at.forEach((p, i) => {
					if (p !== NONE) kept.set(values.subarray(starts[p], starts[p + 1]), from[i]);
				});
				out.lists[name] = { starts: from, values: kept };
			})
		]);
		return out;
	}

	/** The first `count` of these rows in the given order; display order breaks ties. */
	async sorted(rids: Int32Array, order: Order, count: number): Promise<Int32Array> {
		const { column, descending, div = 1, mod = Infinity, ranks } = order;
		if (column === 'rid') return descending ? rids.slice().reverse() : rids;
		const sample = await this.sortKeys(rids, column);
		const keys: (string | number | null)[] = sample.map((v) =>
			typeof v !== 'number' ? v : ranks ? ranks[v] || null : Math.floor(v / div) % mod
		);
		const sign = descending ? -1 : 1;
		const compare = (a: number, b: number): number => {
			const x = keys[a];
			const y = keys[b];
			if (x === y) return a - b;
			if (x === null || y === null) return (x === null ? -1 : 1) * sign;
			return (typeof x === 'string' ? compareText(x, y as string) : x - (y as number)) * sign;
		};
		return Int32Array.from(firstInOrder(rids.length, count, compare), (i) => rids[i]);
	}

	private async sortKeys(rids: Int32Array, column: string): Promise<(string | number | null)[]> {
		const isText = TEXTS.includes(column);
		const positions = Int32Array.from(rids, (rid) => this.position(rid));
		if (!isText) {
			const values = await this.number(column);
			return Array.from(positions, (p) => (values[p] === NONE ? null : values[p]));
		}
		const within = new Uint8Array(this.size);
		for (const p of positions) within[p] = 1;
		const byPosition = new Map<number, string>();
		for (const { text, first, at } of await this.text(column, 'raw', within)) {
			let start = 0;
			for (let row = 0, end = text.indexOf('\0'); end >= 0; row++, end = text.indexOf('\0', start)) {
				const p = at ? at[row] : first + row;
				if (within[p]) byPosition.set(p, text.slice(start, end));
				start = end + 1;
			}
		}
		return Array.from(positions, (p) => byPosition.get(p) || null);
	}
}

/** Does evaluating this filter read a text column? */
function readsText(filter: Filter): boolean {
	if ('all' in filter) return filter.all.some(readsText);
	if ('any' in filter) return filter.any.some(readsText);
	if ('not' in filter) return readsText(filter.not);
	return 'text' in filter;
}

function intersect(a: Uint8Array, b: Uint8Array): Uint8Array {
	const out = new Uint8Array(a.length);
	for (let i = 0; i < a.length; i++) out[i] = a[i] & b[i];
	return out;
}

function members(values: number[]): Uint8Array {
	let top = 0;
	for (const v of values) top = Math.max(top, v);
	const out = new Uint8Array(top + 1);
	for (const v of values) out[v] = 1;
	return out;
}

/** Code point order, as SQLite sorts text. UTF-16 order differs only beside surrogate pairs. */
function compareText(a: string, b: string): number {
	const n = Math.min(a.length, b.length);
	for (let i = 0; i < n; i++) {
		let x = a.charCodeAt(i);
		let y = b.charCodeAt(i);
		if (x === y) continue;
		if (x >= 0xd800 && y >= 0xd800) {
			x = x >= 0xe000 ? x - 0x800 : x + 0x2000;
			y = y >= 0xe000 ? y - 0x800 : y + 0x2000;
		}
		return x - y;
	}
	return a.length - b.length;
}

/** Indexes 0..total-1 in order, only as far as `count`: usually one page out of very many. */
function firstInOrder(total: number, count: number, compare: (a: number, b: number) => number): number[] {
	const room = Math.max(1000, 3 * count);
	let kept: number[] = [];
	let bar = NONE; // everything after this one is out
	for (let i = 0; i < total; i++) {
		if (bar !== NONE && compare(i, bar) > 0) continue;
		kept.push(i);
		if (kept.length < room) continue;
		kept = kept.sort(compare).slice(0, count);
		if (count) bar = kept[count - 1] ?? NONE;
	}
	return kept.sort(compare).slice(0, count);
}
