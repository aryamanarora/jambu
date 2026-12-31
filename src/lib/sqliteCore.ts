/**
 * sqliteCore.ts — the SQLite/OPFS logic shared by both worker entry points.
 *
 * A SharedWorker (sqlite.shared.worker.ts) is used when available so every tab on the origin
 * shares ONE OPFS SAHPool — the SAHPool VFS takes an exclusive lock on its files, so only one
 * connection may hold it. A plain dedicated Worker (sqlite.worker.ts) is the single-tab fallback
 * for browsers without SharedWorker.
 */
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { decompress } from './vendor/fzstd.js';
import { DB_DOWNLOAD_BYTES, DB_LOCAL_BYTES, DB_VERSION, OPFS_DB_PATH } from './dbMeta';
import { makeVdeltaIn, makeVinIn } from './dbShared';
import { unicodeSearchFold } from './unicodeSearch';

// In dev we skip the versioned OPFS cache and load the current local DB straight into an in-memory
// SQLite, so a rebuilt db.db is picked up on reload with no DB_VERSION bump / re-download dance.
// Production keeps the OPFS SAHPool (one-time download, cached across visits).
const DEV = import.meta.env.DEV;
// Separate versions must not contend for the same SAHPool's exclusive handles.
// Older pools remain untouched; users can reclaim them through site-storage controls.
const POOL_NAME = `jambu-opfs-v${DB_VERSION}`;
const POOL_DIRECTORY = `.jambu-opfs-v${DB_VERSION}`;

type Pool = {
	getFileNames(): string[];
	importDb(path: string, bytes: Uint8Array): void;
	unlink(path: string): boolean;
	pauseVfs(): unknown;
	OpfsSAHPoolDb: new (path: string) => DbHandle;
};
type DbHandle = {
	close(): void;
	exec(opts: {
		sql: string;
		bind?: unknown[];
		rowMode?: string;
		returnValue?: string;
	}): Record<string, unknown>[];
	createFunction(
		name: string,
		xFunc: (ctx: number, ...args: unknown[]) => unknown,
		opts?: { arity?: number; deterministic?: boolean }
	): void;
};

/**
 * Candidate sets for `vin_in`, installed by the query that uses them (see runQuery) and cleared
 * on the next one. Passing them out of band rather than as a bind parameter is what keeps a
 * whole-table blob scan affordable: sqlite-wasm converts every UDF argument to a JS value on
 * every row, so a bound id list would be re-decoded 480k times per query.
 */
const setRegistry = new Map<number, Set<number>>();

/** Register the custom SQL functions the compact-schema query layer relies on. */
function registerFunctions(h: DbHandle): DbHandle {
	const vinIn = makeVinIn((setId) => setRegistry.get(setId));
	const vdeltaIn = makeVdeltaIn((setId) => setRegistry.get(setId));
	h.createFunction(
		'vin_in',
		(_ctx: number, blob: unknown, setId: unknown) =>
			vinIn(blob as Uint8Array | null, Number(setId)),
		{ arity: 2, deterministic: true }
	);
	h.createFunction(
		'vdelta_in',
		(_ctx: number, blob: unknown, setId: unknown) =>
			vdeltaIn(blob as Uint8Array | null, Number(setId)),
		{ arity: 2, deterministic: true }
	);
	h.createFunction(
		'unicode_fold',
		(_ctx: number, value: unknown) => unicodeSearchFold(String(value ?? '')),
		{ arity: 1, deterministic: true }
	);
	return h;
}
/* eslint-disable @typescript-eslint/no-explicit-any */
type Sqlite3 = any;

let sqlite3: Sqlite3 = null;
let pool: Pool | null = null; // null while the DB is in memory
let poolsOpened = 0;
let db: DbHandle | null = null;
let loadingPromise: Promise<void> | null = null;
let opening: Promise<boolean> | null = null; // the saved DB is being opened
let loadedVersion: string | null = null;

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export function isReady(): boolean {
	return !!db;
}

async function ensureSqlite(): Promise<Sqlite3> {
	if (!sqlite3) sqlite3 = await sqlite3InitModule();
	return sqlite3;
}

/** Close the DB and the pool's files. Harmless if the browser has already closed the files. */
function closeAll(): void {
	const [oldDb, oldPool] = [db, pool];
	db = null;
	pool = null;
	oldDb?.close();
	oldPool?.pauseVfs();
}

/**
 * Wait until nobody holds the pool's files: a page that was just reloaded or hidden can keep them a
 * moment longer, and SQLite answers a file in use by deleting the whole pool, saved DB included.
 */
async function filesReleased(): Promise<void> {
	const root: any = await navigator.storage.getDirectory();
	const directory = await root.getDirectoryHandle(POOL_DIRECTORY, { create: true });
	const files = await directory.getDirectoryHandle('.opaque', { create: true });
	for (let tries = 1; ; tries++) {
		try {
			for await (const file of files.values()) (await file.createSyncAccessHandle()).close();
			return;
		} catch (err) {
			if (tries === 30) throw err;
			await sleep(100);
		}
	}
}

/**
 * Open the OPFS pool with new file handles.
 *
 * Handles don't last. Safari closes all of a page's handles whenever its network process exits, which
 * iOS can make it do in the background or when memory is short. The files are intact, but every later
 * call throws "AccessHandle is closed" until they are opened again from the root directory (the
 * pool's own unpauseVfs() reuses a directory handle that is just as dead). So use a pool right after
 * opening it, and never open one ahead of a download.
 */
async function openPool(): Promise<Pool> {
	closeAll();
	const s = await ensureSqlite();
	await filesReleased();
	// SQLite returns the same pool for the same VFS name, so each new one needs its own.
	const name = `${POOL_NAME}-${++poolsOpened}`;
	pool = (await s.installOpfsSAHPoolVfs({ name, directory: POOL_DIRECTORY, initialCapacity: 4 })) as Pool;
	return pool;
}

/** Use a new pool at once. If its files were closed even so, start over with another. */
async function withPool<T>(use: (p: Pool) => T): Promise<T> {
	try {
		return use(await openPool());
	} catch (err) {
		console.warn('Jambu: opening the saved files again', err);
		await sleep(500);
		return use(await openPool());
	}
}

/** Open the DB in the pool and read from it once, so that a damaged copy fails here, not in a query. */
function openFrom(p: Pool): void {
	db = registerFunctions(new p.OpfsSAHPoolDb(OPFS_DB_PATH));
	db.exec({ sql: 'SELECT count(*) FROM sqlite_schema' });
}

/** Open the DB saved in OPFS, once for all who ask at the same time. False if there is none. */
function openSaved(): Promise<boolean> {
	return (opening ??= withPool((p) => {
		if (!p.getFileNames().includes(OPFS_DB_PATH)) return false;
		openFrom(p);
		return true;
	}).finally(() => (opening = null)));
}

/** Open the cached DB if it's already in OPFS (prod only). Returns whether the DB is now ready. */
export async function openCached(): Promise<boolean> {
	if (DEV || db) return !!db; // dev: nothing cached; ready only after an in-memory load
	try {
		if (await openSaved()) return true;
	} catch (err) {
		console.warn('Jambu: no saved database could be opened', err);
	}
	closeAll(); // hold no files while the database downloads
	return false;
}

/**
 * Fetch the packed DB artifact into one Uint8Array, reporting transferred bytes. Phones cut long
 * downloads short (another app, a locked screen), so a broken one continues from where it stopped.
 */
async function fetchBytes(url: string, onProgress: (received: number) => void): Promise<Uint8Array> {
	let bytes = new Uint8Array(0);
	let received = 0;
	let modified: string | null = null;
	for (let failures = 0; ; ) {
		const start: number = modified ? received : 0;
		try {
			const resp: Response = await fetch(url, {
				// OPFS is the cache. Keeping a second copy in the HTTP cache took WebKit's network process
				// 190 MB more memory (measured on Linux), and iOS ends processes that use too much.
				cache: 'no-store',
				headers: start && modified ? { Range: `bytes=${start}-`, 'If-Range': modified } : {}
			});
			if (!resp.ok || !resp.body) throw new Error(`download failed: HTTP ${resp.status}`);
			if (resp.status !== 206) {
				// First request, or the file has changed since. Pages gzips it, so its length header is off;
				// dev serves whatever was staged last.
				const length = DEV && Number(resp.headers.get('content-length'));
				bytes = new Uint8Array(length || DB_DOWNLOAD_BYTES);
				received = 0;
				modified = resp.headers.get('last-modified');
			}
			const reader = resp.body.getReader();
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				if (received + value.length > bytes.length)
					throw new Error(`download size mismatch: expected ${bytes.length} bytes, received more`);
				bytes.set(value, received);
				received += value.length;
				onProgress(received);
			}
			if (received === bytes.length) return bytes;
			throw new TypeError(`truncated download: expected ${bytes.length} bytes, received ${received}`);
		} catch (err) {
			// A broken connection rejects with a TypeError; trying again won't help against anything else.
			failures = modified && received > start ? 0 : failures + 1;
			if (!(err instanceof TypeError) || failures > 3) throw err;
			await sleep(500 * 2 ** failures);
		}
	}
}

/** Expand the transferred artifact and reject truncation or the wrong release asset early. */
function unpackDatabase(packed: Uint8Array): Uint8Array {
	const bytes = decompress(packed);
	const header = new TextDecoder().decode(bytes.subarray(0, 16));
	if (header !== 'SQLite format 3\0') throw new Error('download did not unpack to a SQLite database');
	if (bytes.length !== DB_LOCAL_BYTES)
		throw new Error(`database size mismatch: expected ${DB_LOCAL_BYTES}, received ${bytes.length}`);
	return bytes;
}

/** A cheap dev-server identity for the currently served database. */
async function fetchVersion(url: string): Promise<string> {
	const response = await fetch(url, { method: 'HEAD', cache: 'no-store' });
	if (!response.ok) throw new Error(`database freshness check failed: HTTP ${response.status}`);
	return [
		response.headers.get('etag') ?? '',
		response.headers.get('last-modified') ?? '',
		response.headers.get('content-length') ?? ''
	].join('|');
}

/** Open the unpacked DB in memory: always in dev, and in prod when it can't be saved. */
async function openInMemory(bytes: Uint8Array): Promise<DbHandle> {
	const s = await ensureSqlite();
	const h = new s.oo1.DB();
	const ptr = s.wasm.allocFromTypedArray(bytes);
	h.checkRc(
		s.capi.sqlite3_deserialize(
			h.pointer,
			'main',
			ptr,
			bytes.length,
			bytes.length,
			s.capi.SQLITE_DESERIALIZE_FREEONCLOSE | s.capi.SQLITE_DESERIALIZE_RESIZEABLE
		)
	);
	return registerFunctions(h as DbHandle);
}

/**
 * Load the DB and open it. In dev this deserialises the bytes into an in-memory DB (always the
 * current local file); in prod it imports into OPFS and opens from there. Concurrent calls share
 * one load (important for the SharedWorker: many tabs may ask at once).
 */
export function load(url: string, onProgress: (received: number) => void): Promise<void> {
	if (!DEV && db) return Promise.resolve();
	if (loadingPromise) return loadingPromise;
	loadingPromise = (async () => {
		const version = DEV ? await fetchVersion(url) : null;
		if (db && version === loadedVersion) return;
		const bytes = unpackDatabase(await fetchBytes(url, onProgress));
		if (!DEV) {
			try {
				await withPool((p) => {
					for (const name of p.getFileNames()) if (name !== OPFS_DB_PATH) p.unlink(name);
					p.importDb(OPFS_DB_PATH, bytes);
					openFrom(p);
				});
				return;
			} catch (err) {
				// No room, or no OPFS at all (private browsing): works now, but isn't kept for the next visit.
				console.warn('Jambu: the database could not be saved, so it stays in memory', err);
				closeAll();
			}
		}
		const previous = db;
		db = await openInMemory(bytes);
		loadedVersion = version;
		previous?.close();
	})();
	return loadingPromise.finally(() => {
		// Shared dev workers check freshness again whenever a new tab connects or reloads.
		loadingPromise = null;
	});
}

/** Close and remove the current database so the user can reclaim its OPFS storage. */
export async function deleteCached(): Promise<void> {
	await opening?.catch(() => {});
	const saved = !!pool;
	closeAll();
	loadingPromise = null;
	loadedVersion = null;
	if (!saved) return;
	await withPool((p) => p.unlink(OPFS_DB_PATH));
	closeAll();
}

function execute(
	sql: string,
	params: unknown[],
	sets?: Array<[number, number[]]>
): Record<string, unknown>[] {
	if (!db) throw new Error('database not loaded');
	setRegistry.clear();
	if (sets) for (const [setId, members] of sets) setRegistry.set(setId, new Set(members));
	try {
		return db.exec({ sql, bind: params, rowMode: 'object', returnValue: 'resultRows' });
	} finally {
		setRegistry.clear();
	}
}

/** Did a query fail because the browser closed the DB's files? SQLite makes that SQLITE_IOERR (10). */
const filesClosed = (err: unknown) =>
	err instanceof DOMException || ((err as { resultCode?: number }).resultCode ?? 0) % 256 === 10;

/** `sets` are `vin_in` candidate sets for this query only: [setId, members][]. */
export async function runQuery(
	sql: string,
	params: unknown[],
	sets?: Array<[number, number[]]>
): Promise<Record<string, unknown>[]> {
	while (opening) await opening;
	try {
		return execute(sql, params, sets);
	} catch (err) {
		if (!pool || !filesClosed(err)) throw err;
		await openSaved(); // with new file handles, see openPool
		return execute(sql, params, sets);
	}
}
