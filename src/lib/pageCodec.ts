/**
 * pageCodec.ts — makes SQLite pages compress about as well as a column store.
 *
 * SQLite keeps rows together, so a compressor sees a word, a number, a gloss, a number… This
 * regroups a run of b-tree leaf pages by column (all words, then all glosses, …), which roughly
 * halves the compressed size, and rebuilds equivalent pages from that. SQLite itself is
 * untouched: it is handed ordinary pages.
 *
 * `encodePages` runs at build time (scripts/pack_site_db.mjs) and checks its own work: pages it
 * cannot reproduce cell for cell are stored as they are. `decodePages` runs in the browser.
 *
 * Block layout (all integers are unsigned LEB128 varints unless noted):
 *   mode byte   0 = raw pages follow; 1 = table leaves; 2 = index leaves
 *   pages, columns, then the cell count of every page
 *   mode 1 only: first rowid, step byte (1 = consecutive, 0 = a delta per later row follows)
 *   per column: kind byte, [column it is relative to], byte length of its stream
 *   the streams, in column order
 */

const RAW = 0;
const TABLE = 1;
const INDEX = 2;

const K = {
	/** no stream: every value is NULL */
	null: 0,
	/** value + 1, or 0 for NULL */
	plain: 1,
	/** zigzag difference to the column's previous value, + 1 */
	previous: 2,
	/** zigzag(rowid - value) + 1 */
	rowid: 3,
	/** zigzag(value - other column of the same row) + 1; a NULL there counts as 0 */
	column: 4,
	/** UTF-8 text ending in a 0 byte; a single 1 byte for NULL */
	text: 5,
	/** a varint length + 1 per row (0 for NULL), then all the bytes */
	blob: 6,
	/** SQLite serial types, then the raw values: for anything else */
	other: 7
} as const;

const LEAF_TABLE = 0x0d;
const LEAF_INDEX = 0x0a;

// ── small helpers ───────────────────────────────────────────────────────────

/** Bytes of a value with this SQLite serial type. */
function sizeOfType(type: number): number {
	if (type >= 12) return (type - (type & 1 ? 13 : 12)) / 2;
	return type < 5 ? type : type === 5 ? 6 : type < 8 ? 8 : 0;
}

/** The serial type SQLite picks for an integer. */
function typeOfInteger(v: number): number {
	if (v === 0) return 8;
	if (v === 1) return 9;
	const u = v < 0 ? -v - 1 : v;
	if (u <= 127) return 1;
	if (u <= 32767) return 2;
	if (u <= 8388607) return 3;
	if (u <= 2147483647) return 4;
	return u <= 140737488355327 ? 5 : 6;
}

/** Length of SQLite's own big-endian varint. */
export function varintSize(v: number): number {
	let n = 1;
	while (v >= 128 && n < 8) {
		v = Math.floor(v / 128);
		n++;
	}
	return n;
}

function zigzag(v: number): number {
	return v >= 0 ? v * 2 : -v * 2 - 1;
}

/** Order-preserving list of the cells of one leaf page, as [start, end) offsets. */
function cellsOf(page: Uint8Array, start: number, pageSize: number): [number, number][] {
	const isTable = page[start] === LEAF_TABLE;
	const count = (page[start + 3] << 8) | page[start + 4];
	const cells: [number, number][] = [];
	for (let i = 0; i < count; i++) {
		const pointer = start + 8 + 2 * i;
		const from = start + ((page[pointer] << 8) | page[pointer + 1]);
		const [payload, at] = readSqliteVarint(page, from);
		const body = isTable ? readSqliteVarint(page, at)[1] : at;
		const limit = isTable ? pageSize - 35 : Math.floor(((pageSize - 12) * 64) / 255) - 23;
		if (payload > limit) return []; // spills onto overflow pages: not handled here
		cells.push([from, body + payload]);
	}
	return cells;
}

function readSqliteVarint(b: Uint8Array, at: number): [number, number] {
	let v = 0;
	for (let i = 0; i < 8; i++) {
		const x = b[at++];
		v = v * 128 + (x & 127);
		if (x < 128) return [v, at];
	}
	return [v * 256 + b[at++], at];
}

// ── encoding (build time) ───────────────────────────────────────────────────

class Bytes {
	data = new Uint8Array(1 << 16);
	length = 0;
	reserve(n: number): void {
		if (this.length + n <= this.data.length) return;
		const next = new Uint8Array(Math.max(this.data.length * 2, this.length + n));
		next.set(this.data.subarray(0, this.length));
		this.data = next;
	}
	byte(b: number): void {
		this.reserve(1);
		this.data[this.length++] = b;
	}
	varint(v: number): void {
		this.reserve(8);
		while (v >= 128) {
			this.data[this.length++] = (v % 128) | 128;
			v = Math.floor(v / 128);
		}
		this.data[this.length++] = v;
	}
	bytes(b: Uint8Array): void {
		this.reserve(b.length);
		this.data.set(b, this.length);
		this.length += b.length;
	}
	done(): Uint8Array {
		return this.data.subarray(0, this.length);
	}
}

interface Value {
	type: number;
	/** integer value, for serial types 1–6, 8 and 9 */
	int: number;
	bytes: Uint8Array;
}

function readInteger(b: Uint8Array, at: number, type: number): number {
	if (type === 8) return 0;
	if (type === 9) return 1;
	const size = sizeOfType(type);
	let v = b[at] >= 128 ? b[at] - 256 : b[at];
	for (let i = 1; i < size; i++) v = v * 256 + b[at + i];
	return v;
}

/**
 * Regroup `pages` (one or more whole pages) by column. `measure` estimates the compressed size of
 * a stream and picks between the ways of writing an integer column.
 */
export function encodePages(
	pages: Uint8Array,
	pageSize: number,
	measure: (stream: Uint8Array) => number
): Uint8Array {
	const raw = () => {
		const out = new Uint8Array(pages.length + 1);
		out[0] = RAW;
		out.set(pages, 1);
		return out;
	};
	const count = pages.length / pageSize;
	const flag = pages[0];
	if (flag !== LEAF_TABLE && flag !== LEAF_INDEX) return raw();
	const isTable = flag === LEAF_TABLE;

	const rows: Value[][] = [];
	const rowids: number[] = [];
	const cellCounts: number[] = [];
	const original: [number, number][][] = [];
	for (let p = 0; p < count; p++) {
		const start = p * pageSize;
		if (pages[start] !== flag) return raw();
		const cells = cellsOf(pages, start, pageSize);
		if (cells.length !== ((pages[start + 3] << 8) | pages[start + 4])) return raw();
		original.push(cells);
		cellCounts.push(cells.length);
		for (const [from] of cells) {
			let at = readSqliteVarint(pages, from)[1];
			if (isTable) {
				let rowid;
				[rowid, at] = readSqliteVarint(pages, at);
				rowids.push(rowid);
			}
			const [headerSize, first] = readSqliteVarint(pages, at);
			const headerEnd = at + headerSize;
			let body = headerEnd;
			const row: Value[] = [];
			for (let h = first; h < headerEnd; ) {
				let type;
				[type, h] = readSqliteVarint(pages, h);
				const size = sizeOfType(type);
				const isInteger = (type >= 1 && type <= 6) || type === 8 || type === 9;
				row.push({
					type,
					int: isInteger ? readInteger(pages, body, type) : NaN,
					bytes: pages.subarray(body, body + size)
				});
				body += size;
			}
			rows.push(row);
		}
	}
	const columns = rows[0]?.length ?? 0;
	if (!rows.length || rows.some((r) => r.length !== columns)) return raw();
	if (rowids.some((r) => !Number.isSafeInteger(r) || r < 0)) return raw();

	const out = new Bytes();
	out.byte(isTable ? TABLE : INDEX);
	out.varint(count);
	out.varint(columns);
	for (const n of cellCounts) out.varint(n);
	if (isTable) {
		out.varint(rowids[0]);
		const consecutive = rowids.every((r, i) => i === 0 || r === rowids[i - 1] + 1);
		out.byte(consecutive ? 1 : 0);
		if (!consecutive)
			for (let i = 1; i < rowids.length; i++) {
				if (rowids[i] <= rowids[i - 1]) return raw();
				out.varint(rowids[i] - rowids[i - 1]);
			}
	}
	const streams: Uint8Array[] = [];
	for (let c = 0; c < columns; c++) {
		const { kind, other, stream } = encodeColumn(rows, c, isTable ? rowids : null, measure);
		out.byte(kind);
		if (kind === K.column) out.varint(other);
		if (kind !== K.null) out.varint(stream.length);
		streams.push(stream);
	}
	for (const s of streams) out.bytes(s);
	const encoded = out.done().slice();

	// Never trust the transform: the rebuilt pages must hold the same cells in the same order.
	const rebuilt = decodePages(encoded, pageSize);
	if (rebuilt.length !== pages.length) return raw();
	for (let p = 0; p < count; p++) {
		const cells = cellsOf(rebuilt, p * pageSize, pageSize);
		if (cells.length !== original[p].length) return raw();
		for (let i = 0; i < cells.length; i++) {
			const [a, aEnd] = original[p][i];
			const [b, bEnd] = cells[i];
			if (aEnd - a !== bEnd - b) return raw();
			for (let k = 0; k < aEnd - a; k++) if (pages[a + k] !== rebuilt[b + k]) return raw();
		}
	}
	return encoded;
}

function encodeColumn(
	rows: Value[][],
	c: number,
	rowids: number[] | null,
	measure: (stream: Uint8Array) => number
): { kind: number; other: number; stream: Uint8Array } {
	const values = rows.map((r) => r[c]);
	const none = { kind: K.null, other: 0, stream: new Uint8Array() };
	if (values.every((v) => v.type === 0)) return none;
	const isInteger = (v: Value) =>
		v.type === 0 || (Number.isSafeInteger(v.int) && Math.abs(v.int) < 2 ** 51 && typeOfInteger(v.int) === v.type);

	if (values.every(isInteger)) {
		const options: { kind: number; other: number; stream: Uint8Array }[] = [];
		const attempt = (kind: number, other: number, code: (v: number, row: number) => number) => {
			const s = new Bytes();
			for (let i = 0; i < values.length; i++) {
				if (values[i].type === 0) s.varint(0);
				else {
					const x = code(values[i].int, i);
					if (x < 0 || !Number.isSafeInteger(x + 1)) return;
					s.varint(x + 1);
				}
			}
			options.push({ kind, other, stream: s.done() });
		};
		attempt(K.plain, 0, (v) => v);
		let previous = 0;
		attempt(K.previous, 0, (v) => {
			const d = zigzag(v - previous);
			previous = v;
			return d;
		});
		if (rowids) attempt(K.rowid, 0, (v, i) => zigzag(rowids[i] - v));
		for (let k = 0; k < c; k++)
			if (rows.some((r) => r[k].type !== 0) && rows.every((r) => isInteger(r[k])))
				attempt(K.column, k, (v, i) => zigzag(v - (rows[i][k].type ? rows[i][k].int : 0)));
		let best = options[0];
		let bestSize = Infinity;
		for (const option of options) {
			const size = measure(option.stream);
			if (size < bestSize) [best, bestSize] = [option, size];
		}
		if (best) return best;
	}
	if (values.every((v) => v.type === 0 || (v.type >= 13 && v.type & 1 && v.bytes[0] !== 1 && !v.bytes.includes(0)))) {
		const s = new Bytes();
		for (const v of values) {
			if (v.type === 0) s.byte(1);
			else {
				s.bytes(v.bytes);
				s.byte(0);
			}
		}
		return { kind: K.text, other: 0, stream: s.done() };
	}
	const s = new Bytes();
	if (values.every((v) => v.type === 0 || (v.type >= 12 && !(v.type & 1)))) {
		for (const v of values) s.varint(v.type === 0 ? 0 : v.bytes.length + 1);
		for (const v of values) s.bytes(v.bytes);
		return { kind: K.blob, other: 0, stream: s.done() };
	}
	for (const v of values) s.varint(v.type);
	for (const v of values) s.bytes(v.bytes);
	return { kind: K.other, other: 0, stream: s.done() };
}

// ── decoding (browser) ──────────────────────────────────────────────────────

/** Where everything is in one encoded block; the values stay in `data` until asked for. */
export interface Block {
	data: Uint8Array;
	/** false for a block that holds plain pages, which only `decodePages` can read */
	columnar: boolean;
	isTable: boolean;
	pages: number;
	columns: number;
	rows: number;
	cells: Uint32Array;
	rowids: Float64Array;
	kinds: Uint8Array;
	others: Uint8Array;
	/** start of each column's stream, plus the end of the last one */
	starts: Uint32Array;
}

/** Reads LEB128 varints one after another. */
class Reader {
	readonly data: Uint8Array;
	at: number;
	constructor(data: Uint8Array, at: number) {
		this.data = data;
		this.at = at;
	}
	varint(): number {
		let b = this.data[this.at++];
		if (b < 128) return b;
		let v = b & 127;
		let scale = 128;
		do {
			b = this.data[this.at++];
			v += (b & 127) * scale;
			scale *= 128;
		} while (b >= 128);
		return v;
	}
}

export function parseBlock(data: Uint8Array): Block {
	const none = { cells: new Uint32Array(), rowids: new Float64Array(), kinds: new Uint8Array() };
	if (data[0] === RAW)
		return { data, columnar: false, isTable: false, pages: 0, columns: 0, rows: 0, ...none, others: none.kinds, starts: none.cells };
	const isTable = data[0] === TABLE;
	const r = new Reader(data, 1);
	const pages = r.varint();
	const columns = r.varint();
	const cells = new Uint32Array(pages);
	let rows = 0;
	for (let p = 0; p < pages; p++) rows += cells[p] = r.varint();
	const rowids = new Float64Array(isTable ? rows : 0);
	if (isTable) {
		rowids[0] = r.varint();
		const consecutive = data[r.at++] === 1;
		for (let i = 1; i < rows; i++) rowids[i] = rowids[i - 1] + (consecutive ? 1 : r.varint());
	}
	const kinds = new Uint8Array(columns);
	const others = new Uint8Array(columns);
	const starts = new Uint32Array(columns + 1);
	for (let c = 0; c < columns; c++) {
		kinds[c] = data[r.at++];
		if (kinds[c] === K.column) others[c] = r.varint();
		if (kinds[c] !== K.null) starts[c + 1] = r.varint();
	}
	starts[0] = r.at;
	for (let c = 0; c < columns; c++) starts[c + 1] += starts[c];
	return { data, columnar: true, isTable, pages, columns, rows, cells, rowids, kinds, others, starts };
}

/** The integers of one column, with `NaN` for NULL. */
export function integerColumn(block: Block, c: number): Float64Array {
	const out = new Float64Array(block.rows).fill(NaN);
	const kind = block.kinds[c];
	if (kind === K.null) return out;
	if (kind > K.column) throw new Error(`column ${c} does not hold integers`);
	const r = new Reader(block.data, block.starts[c]);
	const relative = kind === K.column ? integerColumn(block, block.others[c]) : null;
	let previous = 0;
	for (let row = 0; row < block.rows; row++) {
		let v = r.varint();
		if (v === 0) continue;
		v--;
		if (kind !== K.plain) {
			v = v % 2 ? -(v + 1) / 2 : v / 2;
			if (kind === K.previous) previous = v += previous;
			else if (kind === K.rowid) v = block.rowids[row] - v;
			else v += relative![row] || 0;
		}
		out[row] = v;
	}
	return out;
}

/** The texts of one column as one string, a NUL after each; NULL reads as an empty text. */
export function textColumn(block: Block, c: number): string {
	const kind = block.kinds[c];
	if (kind === K.null) return '\0'.repeat(block.rows);
	if (kind !== K.text) throw new Error(`column ${c} does not hold text`);
	const from = block.data.subarray(block.starts[c], block.starts[c + 1]);
	const out = new Uint8Array(from.length);
	let first = true;
	for (let i = 0; i < from.length; i++) {
		const b = from[i];
		if (first && b === 1) continue; // stays 0
		out[i] = b;
		first = b === 0;
	}
	return new TextDecoder().decode(out);
}

/** The blobs of one column, as views into the block; NULL and empty ones are `null`. */
export function blobColumn(block: Block, c: number): (Uint8Array | null)[] {
	const out: (Uint8Array | null)[] = new Array(block.rows).fill(null);
	const kind = block.kinds[c];
	if (kind === K.null) return out;
	if (kind !== K.blob) throw new Error(`column ${c} does not hold blobs`);
	const r = new Reader(block.data, block.starts[c]);
	const lengths = new Uint32Array(block.rows);
	for (let row = 0; row < block.rows; row++) lengths[row] = Math.max(0, r.varint() - 1);
	let at = r.at;
	for (let row = 0; row < block.rows; row++) {
		if (lengths[row]) out[row] = block.data.subarray(at, at + lengths[row]);
		at += lengths[row];
	}
	return out;
}

/** Whether every column can be read by itself. Otherwise only SQLite can read the block. */
export const readsByColumn = (block: Block): boolean => block.columnar && !block.kinds.includes(K.other);

/** What one column holds in these rows, which are in ascending order. Empty blobs read as `null`. */
export function valuesAt(block: Block, c: number, rows: number[]): (number | string | Uint8Array | null)[] {
	const kind = block.kinds[c];
	if (kind === K.blob) {
		const blobs = blobColumn(block, c);
		return rows.map((row) => blobs[row]);
	}
	if (kind !== K.text) {
		const integers = integerColumn(block, c);
		return rows.map((row) => (integers[row] === integers[row] ? integers[row] : null));
	}
	const { data } = block;
	const decoder = new TextDecoder();
	/** Behind the text that starts here. A NULL is a single 1. */
	const behind = (at: number): number => {
		if (data[at] !== 1) while (data[at] !== 0) at++;
		return at + 1;
	};
	let at = block.starts[c];
	let next = 0;
	return rows.map((row) => {
		for (; next < row; next++) at = behind(at);
		const start = at;
		at = behind(at);
		next++;
		return data[start] === 1 ? null : decoder.decode(data.subarray(start, at - 1));
	});
}

/** Rebuild the pages of one block. The result holds whole pages, back to back. */
export function decodePages(data: Uint8Array, pageSize: number): Uint8Array {
	const block = parseBlock(data);
	if (!block.columnar) return data.subarray(1);
	const { isTable, columns, rows, cells, rowids, kinds, starts } = block;

	// One serial type per value, plus the integer itself or where its bytes start in `data`.
	const types = new Uint32Array(rows * columns);
	const values = new Float64Array(rows * columns);
	const last = rows * columns;
	for (let c = 0; c < columns; c++) {
		const kind = kinds[c];
		if (kind === K.null) continue;
		let at = starts[c];
		if (kind <= K.column) {
			const integers = integerColumn(block, c);
			for (let i = c, row = 0; i < last; i += columns, row++) {
				const v = integers[row];
				if (v !== v) continue;
				types[i] = typeOfInteger(v);
				values[i] = v;
			}
			continue;
		}
		if (kind === K.text) {
			for (let i = c; i < last; i += columns) {
				if (data[at] === 1) {
					at++;
					continue;
				}
				values[i] = at;
				const stop = data.indexOf(0, at);
				types[i] = 13 + 2 * (stop - at);
				at = stop + 1;
			}
		} else {
			const r = new Reader(data, at);
			for (let i = c; i < last; i += columns) {
				const v = r.varint();
				types[i] = kind === K.other ? v : v === 0 ? 0 : 10 + 2 * v;
			}
			at = r.at;
			for (let i = c; i < last; i += columns) {
				values[i] = at;
				at += sizeOfType(types[i]);
			}
		}
		if (at !== starts[c + 1]) throw new Error('damaged database block');
	}

	const out = new Uint8Array(block.pages * pageSize);
	let row = 0;
	for (let p = 0; p < block.pages; p++) {
		const start = p * pageSize;
		let content = start + pageSize;
		let pointer = start + 8;
		for (let n = cells[p]; n > 0; n--, row++) {
			const first = row * columns;
			let header = 0;
			let body = 0;
			for (let c = 0; c < columns; c++) {
				const type = types[first + c];
				header += type < 128 ? 1 : varintSize(type);
				body += sizeOfType(type);
			}
			header += header < 127 ? 1 : 2;
			const payload = header + body;
			const size =
				payload + (payload < 128 ? 1 : varintSize(payload)) + (isTable ? varintSize(rowids[row]) : 0);
			content -= size < 4 ? 4 : size;
			out[pointer++] = (content - start) >> 8;
			out[pointer++] = (content - start) & 255;
			let w = writeVarint(out, content, payload);
			if (isTable) w = writeVarint(out, w, rowids[row]);
			w = writeVarint(out, w, header);
			for (let c = 0; c < columns; c++) {
				const type = types[first + c];
				if (type < 128) out[w++] = type;
				else w = writeVarint(out, w, type);
			}
			for (let c = 0; c < columns; c++) {
				const type = types[first + c];
				const length = sizeOfType(type);
				if (length === 0) continue;
				const v = values[first + c];
				if (kinds[c] <= K.column) {
					let x = v < 0 ? v + 2 ** (8 * length) : v;
					for (let i = w + length - 1; i >= w; i--) {
						out[i] = x % 256;
						x = Math.floor(x / 256);
					}
				} else if (length < 48) for (let i = 0; i < length; i++) out[w + i] = data[v + i];
				else out.set(data.subarray(v, v + length), w);
				w += length;
			}
		}
		out[start] = isTable ? LEAF_TABLE : LEAF_INDEX;
		out[start + 3] = cells[p] >> 8;
		out[start + 4] = cells[p] & 255;
		out[start + 5] = (content - start) >> 8;
		out[start + 6] = (content - start) & 255;
	}
	return out;
}

export function writeVarint(out: Uint8Array, at: number, v: number): number {
	if (v < 128) {
		out[at++] = v;
		return at;
	}
	const n = varintSize(v);
	for (let i = n - 1; i >= 0; i--) {
		out[at + i] = v % 128 | (i === n - 1 ? 0 : 128);
		v = Math.floor(v / 128);
	}
	return at + n;
}
