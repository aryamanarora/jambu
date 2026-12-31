/**
 * pack.ts — the packed database: a directory of small compressed blocks that are read on demand.
 *
 * scripts/pack_site_db.mjs writes a few large volumes of blocks. The first, `boot`, is read whole
 * at the start: a directory of all blocks and of the keys in every table, followed by the blocks
 * that nearly every page needs. This module knows where every page and every row lives, fetches
 * the blocks that are asked for, and unpacks them.
 * It does not know about SQLite or the browser: src/lib/engine.ts runs queries on top of it, and
 * tests run both in Node.
 */
import { inflateSync } from 'fflate';
import { decodePages, parseBlock, varintSize, writeVarint, type Block } from './pageCodec.ts';

/** Raised when older code could not read a newly packed database. Same in scripts/pack_site_db.mjs. */
export const PACK_FORMAT = 1;

/** What the build knows about the packed database (static/db/pack.json). */
export interface PackInfo {
	format: number;
	/** content hash; also the directory the files are in */
	id: string;
	bootBytes: number;
	/** every file together, for "keep everything on this device" */
	bytes: number;
}

/**
 * The name of a volume's file; volume 0 is the boot file. They go by the name of a font because
 * they are read in parts. GitHub Pages compresses data files for whoever accepts that, and then
 * sends a part of the compressed file. Browsers ask for plain parts, but Firefox only does since
 * version 148, and could not read anything before. Fonts are always sent as they are.
 */
export const volumeFile = (volume: number): string => `${volume || 'boot'}.woff2`;

/** Reads part of a volume. */
export type ReadRange = (volume: number, from: number, to: number) => Promise<Uint8Array>;

/** Keeps blocks between visits. It may forget or fail at any time. */
export interface BlockStore {
	get(blocks: number[]): Promise<Map<number, Uint8Array>>;
	put(blocks: [number, Uint8Array][]): void;
}

export interface Tree {
	name: string;
	root: number;
	/** first byte of its leaf pages: 13 for a table with rowids, 10 for an index */
	leaf: number;
	firstBlock: number;
	endBlock: number;
}

export const INNER = 0;
export const LEAF = 1;
export const SPILL = 2;
/** Not pages: records of a table the browser reads directly (see `flat`). */
export const FLAT = 3;

/** Blocks closer together than this are fetched in one request. */
const JOIN_GAP = 12_000;
/** Unpacked pages kept in memory for SQL. */
const DECODED_BYTES = 32e6;
/** Unpacked blocks kept for reading by column: a search reads several columns of each in turn. */
const PARSED_BYTES = 16e6;
/** Compressed blocks kept in memory between queries; the store still has the others. */
const PACKED_BYTES = 64e6;

/** `blockOfPage` for inner pages described by the directory, and for pages the browser never reads. */
const REBUILT = -1;
const NOT_PACKED = -2;

/** The leaf pages of a table in key order, and the last rowid each may hold. */
interface Leaves {
	pages: Int32Array;
	last: Float64Array;
	indexOf: Map<number, number>;
}

export class Pack {
	readonly pageSize: number;
	readonly pageCount: number;
	readonly trees: Tree[] = [];
	readonly treeByName = new Map<string, Tree>();
	readonly treeByRoot = new Map<number, Tree>();

	// one item per block
	readonly treeOf: Uint16Array;
	readonly kindOf: Uint8Array;
	readonly volumeOf: Uint16Array;
	readonly offsetOf: Uint32Array;
	readonly sizeOf: Uint32Array;
	/** pages (or flat records) in the block */
	readonly countOf: Uint32Array;
	private readonly firstPageOf: Uint32Array;
	private readonly pageList: Int32Array;

	// one item per page number
	private readonly blockOfPage: Int32Array;
	/** the page's place in its block, or in `rebuilt` */
	private readonly slotOfPage: Uint32Array;
	private readonly rebuilt: Uint8Array[] = [];

	private readonly read: ReadRange;
	private readonly store: BlockStore | null;
	private readonly packed: (Uint8Array | undefined)[];
	private readonly lastUse: Uint32Array;
	private uses = 0;
	private packedBytes = 0;
	private readonly waiting = new Map<number, Promise<void>>();
	private readonly decoded = new Map<number, Uint8Array>();
	private decodedBytes = 0;
	private readonly parsed = new Map<number, Block>();
	private parsedBytes = 0;
	/** room for the largest block, unpacked */
	private readonly scratch: Uint8Array;
	private readonly keys = new Map<Tree, Leaves>();

	/** compressed bytes received from the network so far */
	received = 0;
	/** compressed bytes asked for and not here yet */
	pending = 0;
	onProgress: (() => void) | null = null;

	constructor(bootFile: Uint8Array, read: ReadRange, store: BlockStore | null = null) {
		this.read = read;
		this.store = store;
		const length = new DataView(bootFile.buffer, bootFile.byteOffset).getUint32(0);
		const boot = inflateSync(bootFile.subarray(4, 4 + length));
		let at = 0;
		const varint = () => {
			let v = 0;
			let scale = 1;
			for (;;) {
				const b = boot[at++];
				v += (b & 127) * scale;
				if (b < 128) return v;
				scale *= 128;
			}
		};
		const signed = () => {
			const v = varint();
			return v % 2 ? -(v + 1) / 2 : v / 2;
		};
		this.pageSize = varint();
		this.pageCount = varint();
		const text = new TextDecoder();
		for (let n = varint(); n > 0; n--) {
			const size = varint();
			const name = text.decode(boot.subarray(at, (at += size)));
			const tree = { name, root: varint(), leaf: varint(), firstBlock: 0, endBlock: 0 };
			this.trees.push(tree);
			this.treeByName.set(name, tree);
			if (tree.root) this.treeByRoot.set(tree.root, tree);
		}
		const blocks = varint();
		this.treeOf = new Uint16Array(blocks);
		this.kindOf = new Uint8Array(blocks);
		this.volumeOf = new Uint16Array(blocks);
		this.offsetOf = new Uint32Array(blocks);
		this.sizeOf = new Uint32Array(blocks);
		this.countOf = new Uint32Array(blocks);
		this.firstPageOf = new Uint32Array(blocks);
		this.packed = new Array(blocks);
		this.lastUse = new Uint32Array(blocks);
		let pages = 0;
		for (let b = 0, tree = 0, volume = 0, offset = 4 + length; b < blocks; b++) {
			tree += signed();
			const step = varint();
			if (step) offset = 0;
			volume += step;
			this.treeOf[b] = tree;
			this.volumeOf[b] = volume;
			this.kindOf[b] = varint();
			this.countOf[b] = varint();
			this.offsetOf[b] = offset;
			offset += this.sizeOf[b] = varint();
			this.firstPageOf[b] = pages;
			if (this.kindOf[b] !== FLAT) pages += this.countOf[b];
			const t = this.trees[tree];
			if (!t.endBlock) t.firstBlock = b;
			t.endBlock = b + 1;
		}
		this.pageList = new Int32Array(pages);
		this.blockOfPage = new Int32Array(this.pageCount + 1).fill(NOT_PACKED);
		this.slotOfPage = new Uint32Array(this.pageCount + 1);
		for (let b = 0, i = 0, page = 0; b < blocks; b++) {
			if (this.kindOf[b] === FLAT) continue;
			for (let slot = 0; slot < this.countOf[b]; slot++, i++) {
				page += signed() + 1;
				this.pageList[i] = page;
				this.blockOfPage[page] = b;
				this.slotOfPage[page] = slot;
			}
		}
		for (let n = varint(), page = 0; n > 0; n--) {
			page += signed() + 1;
			const children = new Array<number>(varint());
			for (let i = 0, child = 0; i < children.length; i++) children[i] = child += signed() + 1;
			const last = new Array<number>(children.length - 1);
			for (let i = 0, key = 0; i < last.length; i++) last[i] = key += varint();
			this.blockOfPage[page] = REBUILT;
			this.slotOfPage[page] = this.rebuilt.push(this.innerPage(children, last)) - 1;
		}
		if (at !== boot.length) throw new Error('damaged database directory');
		this.scratch = new Uint8Array(this.countOf.reduce((most, n) => Math.max(most, n)) * this.pageSize + 1);
		for (let b = 0; b < blocks && this.volumeOf[b] === 0; b++)
			this.keep(b, bootFile.subarray(this.offsetOf[b], this.offsetOf[b] + this.sizeOf[b]));
	}

	/** An inner page of a table: its child pages, and the last key in each but the last of them. */
	private innerPage(children: number[], last: number[]): Uint8Array {
		const page = new Uint8Array(this.pageSize);
		const view = new DataView(page.buffer);
		let at = page.length;
		last.forEach((key, i) => {
			at -= 4 + varintSize(key);
			view.setUint32(at, children[i]);
			writeVarint(page, at + 4, key);
			view.setUint16(12 + 2 * i, at);
		});
		page[0] = 5;
		view.setUint16(3, last.length);
		view.setUint16(5, at);
		view.setUint32(8, children[last.length]);
		return page;
	}

	/** The block a page is in, or -1 for an inner page that is always here. */
	blockWithPage(page: number): number {
		return this.blockOfPage[page];
	}

	has(block: number): boolean {
		return this.packed[block] !== undefined;
	}

	/** A page's bytes, or null when its block has not been fetched. */
	page(n: number): Uint8Array | null {
		const block = this.blockOfPage[n];
		if (block === REBUILT) return this.rebuilt[this.slotOfPage[n]];
		if (block === NOT_PACKED) throw new Error(`page ${n} is not part of the packed database`);
		let pages = this.decoded.get(block);
		if (pages) {
			// keep recently used blocks at the end of the map
			this.decoded.delete(block);
			this.decoded.set(block, pages);
		} else {
			if (!this.packed[block]) return null;
			const data = this.unpack(block);
			pages = decodePages(data, this.pageSize);
			if (pages.buffer === data.buffer) pages = pages.slice();
			if (pages.length !== this.countOf[block] * this.pageSize) throw new Error('damaged database block');
			this.decoded.set(block, pages);
			this.decodedBytes += pages.length;
			for (const [old, bytes] of this.decoded) {
				if (this.decodedBytes <= DECODED_BYTES || old === block) break;
				this.decoded.delete(old);
				this.decodedBytes -= bytes.length;
			}
		}
		const at = this.slotOfPage[n] * this.pageSize;
		return pages.subarray(at, at + this.pageSize);
	}

	private take(b: number): Uint8Array {
		const data = this.packed[b];
		if (!data) throw new Error('block is not loaded');
		this.lastUse[b] = ++this.uses;
		return data;
	}

	/** Unpack a fetched block. The next one overwrites the result. */
	private unpack(b: number): Uint8Array {
		return inflateSync(this.take(b), { out: this.scratch });
	}

	/** A fetched block of leaf pages, ready to be read by column. */
	block(b: number): Block {
		let block = this.parsed.get(b);
		if (block) this.parsed.delete(b);
		else {
			block = parseBlock(this.unpack(b).slice());
			this.parsedBytes += block.data.length;
			for (const [old, { data }] of this.parsed) {
				if (this.parsedBytes <= PARSED_BYTES) break;
				this.parsed.delete(old);
				this.parsedBytes -= data.length;
			}
		}
		this.parsed.set(b, block); // most recently used last
		return block;
	}

	/** A fetched flat block, which is stored as it is. */
	flat(b: number): Uint8Array {
		return this.take(b);
	}

	/** Let go of the blocks used longest ago. Only safe while no query is running. */
	trim(): void {
		if (!this.store || this.packedBytes <= PACKED_BYTES) return;
		const held = [...this.packed.keys()].filter(
			(b) => this.packed[b] && this.volumeOf[b] && !this.waiting.has(b)
		);
		held.sort((a, b) => this.lastUse[a] - this.lastUse[b]);
		for (const b of held) {
			if (this.packedBytes <= PACKED_BYTES * 0.8) break;
			this.packedBytes -= this.sizeOf[b];
			this.packed[b] = undefined;
		}
	}

	private keep(b: number, data: Uint8Array): void {
		if (this.packed[b]) return;
		this.packed[b] = data;
		this.packedBytes += data.length;
		this.lastUse[b] = ++this.uses;
	}

	treeOfPage(page: number): Tree {
		return this.trees[this.treeOf[this.blockOfPage[page]]];
	}

	/**
	 * The leaf pages of a table and the last rowid each may hold, read from its inner pages.
	 * Null when those are not here.
	 */
	private leaves(tree: Tree): Leaves | null {
		let found = this.keys.get(tree);
		if (found) return found;
		if (tree.leaf !== 13) return null;
		const pages: number[] = [];
		const last: number[] = [];
		const visit = (n: number): boolean => {
			const block = this.blockOfPage[n];
			const page = block === REBUILT ? this.page(n)! : null;
			if (!page) {
				if (this.kindOf[block] !== LEAF) return false;
				pages.push(n);
				last.push(last.length ? last[last.length - 1] + 1 : 1);
				return true;
			}
			const view = new DataView(page.buffer, page.byteOffset, page.byteLength);
			const cells = view.getUint16(3);
			for (let i = 0; i < cells; i++) {
				let at = view.getUint16(12 + 2 * i);
				if (!visit(view.getUint32(at))) return false;
				at += 4;
				let key = 0;
				for (let k = 0; ; k++) {
					const b = page[at++];
					if (k === 8) {
						key = key * 256 + b;
						break;
					}
					key = key * 128 + (b & 127);
					if (b < 128) break;
				}
				last[last.length - 1] = key;
			}
			return visit(view.getUint32(8));
		};
		if (!visit(tree.root)) return null;
		found = {
			pages: Int32Array.from(pages),
			last: Float64Array.from(last),
			indexOf: new Map(pages.map((page, i) => [page, i]))
		};
		this.keys.set(tree, found);
		return found;
	}

	/** The rowids a leaf page may hold, first and last. */
	rowsOfLeaf(tree: Tree, page: number): [number, number] | null {
		const leaves = this.leaves(tree);
		const i = leaves?.indexOf.get(page);
		if (!leaves || i === undefined) return null;
		return [i ? leaves.last[i - 1] + 1 : 1, leaves.last[i]];
	}

	/** The rowids a block of leaf pages may hold; the last block of a table has no upper end. */
	rowsOfBlock(tree: Tree, b: number): [number, number] {
		const first = this.firstPageOf[b];
		const from = this.rowsOfLeaf(tree, this.pageList[first])![0];
		const last = this.pageList[first + this.countOf[b] - 1];
		const { pages } = this.leaves(tree)!;
		return [from, last === pages[pages.length - 1] ? Infinity : this.rowsOfLeaf(tree, last)![1]];
	}

	/** The blocks holding the rows of a table with these rowids (`from`..`to`, both included). */
	blocksWithRows(tree: Tree, from: number, to: number): number[] {
		const leaves = this.leaves(tree);
		if (!leaves) return [];
		const { pages, last } = leaves;
		let low = 0;
		let high = pages.length - 1;
		while (low < high) {
			const mid = (low + high) >> 1;
			if (last[mid] < from) low = mid + 1;
			else high = mid;
		}
		const out: number[] = [];
		for (let i = low; i < pages.length; i++) {
			const block = this.blockOfPage[pages[i]];
			if (block >= 0 && out[out.length - 1] !== block) out.push(block);
			if (last[i] >= to) break;
		}
		return out;
	}

	/** Every block of leaf pages of a table, in key order. */
	leafBlocks(tree: Tree): number[] {
		const out: number[] = [];
		for (let b = tree.firstBlock; b < tree.endBlock; b++)
			if (this.kindOf[b] === LEAF && this.trees[this.treeOf[b]] === tree) out.push(b);
		return out;
	}

	/** Fetch blocks that are not here yet. Resolves when all of them are. */
	async load(blocks: Iterable<number>): Promise<void> {
		const waits = new Set<Promise<void>>();
		const missing: number[] = [];
		for (const b of new Set(blocks)) {
			if (this.packed[b]) continue;
			const wait = this.waiting.get(b);
			if (wait) waits.add(wait);
			else missing.push(b);
		}
		if (missing.length) {
			const job = this.fetch(missing).finally(() => {
				for (const b of missing) this.waiting.delete(b);
			});
			for (const b of missing) this.waiting.set(b, job);
			waits.add(job);
		}
		await Promise.all(waits);
	}

	/** Fetch every block, so that the store ends up with the whole database. */
	async loadAll(): Promise<void> {
		const volumes = new Map<number, number[]>();
		this.volumeOf.forEach((volume, b) => volumes.set(volume, [...(volumes.get(volume) ?? []), b]));
		const queue = [...volumes.values()];
		const work = async () => {
			for (let blocks = queue.shift(); blocks; blocks = queue.shift()) {
				await this.load(blocks);
				this.trim();
			}
		};
		await Promise.all([work(), work(), work()]);
	}

	private async fetch(blocks: number[]): Promise<void> {
		if (this.store) {
			const kept = await this.store.get(blocks).catch(() => null);
			if (kept) for (const [b, data] of kept) if (data.length === this.sizeOf[b]) this.keep(b, data);
			blocks = blocks.filter((b) => !this.packed[b]);
			if (!blocks.length) return;
		}
		// Blocks are numbered in file order, so neighbours can share a request.
		blocks.sort((a, b) => a - b);
		const runs: [number, number][] = [];
		for (const b of blocks) {
			const run = runs[runs.length - 1];
			if (
				run &&
				this.volumeOf[run[1]] === this.volumeOf[b] &&
				this.offsetOf[b] - this.offsetOf[run[1]] - this.sizeOf[run[1]] <= JOIN_GAP
			)
				run[1] = b;
			else runs.push([b, b]);
		}
		await Promise.all(
			runs.map(async ([first, last]) => {
				const from = this.offsetOf[first];
				const to = this.offsetOf[last] + this.sizeOf[last];
				this.pending += to - from;
				this.onProgress?.();
				try {
					const bytes = await this.read(this.volumeOf[first], from, to);
					if (bytes.length !== to - from) throw new Error('the database server sent the wrong part');
					const fresh: [number, Uint8Array][] = [];
					for (let b = first; b <= last; b++) {
						if (this.packed[b]) continue;
						const at = this.offsetOf[b] - from;
						const data = bytes.slice(at, at + this.sizeOf[b]);
						this.keep(b, data);
						fresh.push([b, data]);
					}
					this.received += to - from;
					this.store?.put(fresh);
				} finally {
					this.pending -= to - from;
					this.onProgress?.();
				}
			})
		);
	}
}
