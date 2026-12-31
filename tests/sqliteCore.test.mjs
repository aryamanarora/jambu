// Runs src/lib/sqliteCore.ts with the real SQLite library over a stand-in for private file storage (OPFS) that can
// close every open file at once, as Safari does on an iPhone when its network process exits.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import Database from 'better-sqlite3';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);

// ---- a small database, packed as a Zstandard frame of uncompressed blocks ----
const source = new Database(':memory:');
source.exec('CREATE TABLE words (id INTEGER PRIMARY KEY, word TEXT)');
for (let i = 0; i < 6000; i++) source.prepare('INSERT INTO words (word) VALUES (?)').run(`jambu ${i} `.repeat(6));
const image = new Uint8Array(source.serialize());
const frame = [Uint8Array.of(0x28, 0xb5, 0x2f, 0xfd, 0xa0), new Uint8Array(Uint32Array.of(image.length).buffer)];
for (let at = 0; at < image.length; at += 1 << 17) {
	const block = image.subarray(at, at + (1 << 17));
	const header = (block.length << 3) | (at + block.length === image.length ? 1 : 0);
	frame.push(Uint8Array.of(header, header >> 8, header >> 16), block);
}
const packed = new Uint8Array(Buffer.concat(frame));

// ---- private file storage ----
let storageProcess = {}; // handles from an earlier process are dead
let openFiles = new Set();
let onWrite = () => {};
const newDirectory = () => ({ kind: 'directory', entries: new Map() });
let disk = newDirectory();
const closeAllFiles = () => {
	storageProcess = {};
	for (const file of openFiles) file.close();
};
class FileSystemHandle {
	constructor(node) {
		this.node = node;
		this.kind = node.kind;
		this.process = storageProcess;
	}
	check() {
		if (this.process !== storageProcess) throw new DOMException('Connection is lost', 'UnknownError');
	}
}
class FileSystemDirectoryHandle extends FileSystemHandle {
	child(name, make, options) {
		this.check();
		if (!this.node.entries.has(name)) {
			if (!options?.create) throw new DOMException('not found', 'NotFoundError');
			this.node.entries.set(name, make());
		}
		return this.node.entries.get(name);
	}
	getDirectoryHandle = async (name, options) => new FileSystemDirectoryHandle(this.child(name, newDirectory, options));
	getFileHandle = async (name, options) =>
		new FileSystemFileHandle(this.child(name, () => ({ kind: 'file', bytes: new Uint8Array(0) }), options));
	removeEntry = async (name) => {
		this.check();
		this.node.entries.delete(name);
	};
	async *entries() {
		this.check();
		for (const [name, node] of this.node.entries)
			yield [name, node.kind === 'file' ? new FileSystemFileHandle(node) : new FileSystemDirectoryHandle(node)];
	}
	async *values() {
		for await (const [, handle] of this.entries()) yield handle;
	}
	[Symbol.asyncIterator]() {
		return this.entries();
	}
}
class FileSystemFileHandle extends FileSystemHandle {
	async createSyncAccessHandle() {
		this.check();
		if (this.node.inUse) throw new DOMException('The file is in use', 'NoModificationAllowedError');
		this.node.inUse = true;
		return new SyncAccessHandle(this.node);
	}
}
class SyncAccessHandle {
	constructor(node) {
		this.node = node;
		openFiles.add(this);
	}
	check() {
		if (!openFiles.has(this)) throw new DOMException('AccessHandle is closed', 'InvalidStateError');
	}
	read(target, { at = 0 } = {}) {
		this.check();
		const part = this.node.bytes.subarray(at, at + target.byteLength);
		new Uint8Array(target.buffer, target.byteOffset, target.byteLength).set(part);
		return part.length;
	}
	write(data, { at = 0 } = {}) {
		onWrite(data);
		this.check();
		if (at + data.byteLength > this.node.bytes.length) this.truncate(at + data.byteLength);
		this.node.bytes.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), at);
		return data.byteLength;
	}
	truncate(size) {
		this.check();
		const bytes = new Uint8Array(size);
		bytes.set(this.node.bytes.subarray(0, size));
		this.node.bytes = bytes;
	}
	getSize() {
		this.check();
		return this.node.bytes.length;
	}
	flush() {
		this.check();
	}
	close() {
		if (openFiles.delete(this)) this.node.inUse = false;
	}
}
Object.assign(globalThis, { FileSystemHandle, FileSystemDirectoryHandle, FileSystemFileHandle, location: new URL('http://localhost/') });
Object.defineProperty(globalThis, 'navigator', {
	value: { storage: { getDirectory: async () => new FileSystemDirectoryHandle(disk) } }
});

// ---- the network ----
const wasm = readFileSync(new URL('node_modules/@sqlite.org/sqlite-wasm/dist/sqlite3.wasm', root));
let requests = [];
let interruptAt = []; // cut the next responses short after this many bytes
let onDownloaded = () => {};
globalThis.fetch = async (url, { headers = {} } = {}) => {
	if (String(url).endsWith('.wasm')) return new Response(wasm, { headers: { 'content-type': 'application/wasm' } });
	requests.push(headers);
	const start = Number(/^bytes=(\d+)-$/.exec(headers.Range)?.[1] ?? 0);
	const end = Math.min(packed.length, start + (interruptAt.shift() ?? Infinity));
	let at = start;
	const body = new ReadableStream({
		pull(controller) {
			if (at < end) controller.enqueue(packed.slice(at, (at = Math.min(end, at + 50_000))));
			else if (end < packed.length) controller.error(new TypeError('Load failed'));
			else {
				onDownloaded();
				controller.close();
			}
		}
	});
	return new Response(body, { status: start ? 206 : 200, headers: { 'last-modified': 'Thu, 31 Dec 2026 03:18:12 GMT' } });
};

// ---- the loader; every newPage() is a page of its own, over the same storage ----
const bundle = await build({
	entryPoints: [new URL('src/lib/sqliteCore.ts', root).pathname],
	bundle: true,
	write: false,
	format: 'esm',
	logLevel: 'error',
	define: { 'import.meta.env.DEV': 'false', 'import.meta.url': '"file:///sqlite.mjs"' },
	plugins: [
		{
			name: 'test-sizes',
			setup: (b) =>
				b.onLoad({ filter: /dbMeta\.ts$/ }, () => ({
					contents: `export const DB_VERSION = 'test', OPFS_DB_PATH = '/test.db', DB_DOWNLOAD_BYTES = ${packed.length}, DB_LOCAL_BYTES = ${image.length};`
				}))
		}
	]
});
let pages = 0;
const newPage = () =>
	import(`data:text/javascript;base64,${Buffer.from(`${bundle.outputFiles[0].text}\n// page ${++pages}`).toString('base64')}`);
const load = (page) => page.load('/db/jambu.db.zst', () => {});
const count = async (page) => (await page.runQuery('SELECT count(*) AS n FROM words', []))[0].n;

test.beforeEach(() => {
	closeAllFiles();
	disk = newDirectory();
	requests = [];
	interruptAt = [];
	onDownloaded = () => {};
	onWrite = () => {};
	for (const level of ['log', 'warn', 'error']) test.mock.method(console, level, () => {});
});

test('no file is open during the download, so closing them all then does no harm', async () => {
	const page = await newPage();
	assert.equal(await page.openCached(), false);
	let open;
	onDownloaded = () => {
		open = openFiles.size;
		closeAllFiles();
	};
	await load(page);
	assert.equal(open, 0);
	assert.equal(await count(page), 6000);
	closeAllFiles(); // the page goes away
	assert.equal(await (await newPage()).openCached(), true, 'the next visit finds the saved database');
	assert.equal(requests.length, 1);
});

test('files closed during the save are opened again without another download', async () => {
	const page = await newPage();
	onWrite = (data) => {
		if (data.byteLength < image.length) return;
		onWrite = () => {};
		closeAllFiles();
	};
	await load(page);
	assert.equal(await count(page), 6000);
	assert.ok(openFiles.size > 0, 'opened from storage, not from memory');
	assert.equal(requests.length, 1);
});

test('a database that cannot be saved is used from memory', async () => {
	const page = await newPage();
	onWrite = (data) => {
		if (data.byteLength >= image.length) closeAllFiles();
	};
	await load(page);
	assert.equal(openFiles.size, 0);
	assert.equal(await count(page), 6000);
	await page.deleteCached();
	await assert.rejects(count(page), /not loaded/);
});

test('queries open the saved database again after its files were closed', async () => {
	const page = await newPage();
	await load(page);
	closeAllFiles();
	assert.deepEqual(await Promise.all([count(page), count(page), count(page)]), [6000, 6000, 6000]);
	await assert.rejects(page.runQuery('SELECT missing FROM words', []), /no such column/);
	closeAllFiles();
	assert.equal(await count(page), 6000);
	assert.equal(requests.length, 1);
});

test('a damaged saved database is downloaded again', async () => {
	await load(await newPage());
	closeAllFiles();
	const files = [...disk.entries.values()].flatMap((directory) => [...directory.entries.get('.opaque').entries.values()]);
	files.find((file) => file.bytes.length > image.length).bytes.fill(7, 4096, 8192);
	const page = await newPage();
	assert.equal(await page.openCached(), false);
	await load(page);
	assert.equal(await count(page), 6000);
	assert.equal(requests.length, 2);
});

test('a broken download continues from where it stopped', async () => {
	const page = await newPage();
	interruptAt = [120_000, 90_000];
	await load(page);
	assert.deepEqual(requests.map((headers) => headers.Range), [undefined, 'bytes=120000-', 'bytes=210000-']);
	assert.equal(await count(page), 6000);
});

test('a reloaded page waits for the files of the page before it', async () => {
	const before = await newPage();
	await load(before);
	setTimeout(() => [...openFiles].forEach((file) => file.close()), 250);
	const after = await newPage();
	const [opened, found] = await Promise.all([after.openCached(), count(after)]);
	assert.equal(opened, true);
	assert.equal(found, 6000, 'a query sent before the database is open waits for it');
});
