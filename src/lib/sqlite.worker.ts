/**
 * sqlite.worker.ts — the database thread: runs the engine and gets it the pieces it needs, from
 * this device where they are saved and from the server otherwise.
 *
 * It keeps no files open. A phone may freeze the page, drop its connections and wake it up again;
 * whatever was under way is then simply asked for once more.
 */
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { SavedBlocks } from './blockStore';
import { Engine } from './engine';
import { Pack, PACK_FORMAT, volumeFile, type PackInfo } from './pack';

export interface Start {
	/** where the packed databases are served from */
	root: string;
	/** the one this build of the site was made with; asked from the server when null */
	info: PackInfo | null;
	/** the page is still loading its scripts and sends what is `Handed` over next */
	early?: boolean;
	/** the word the page is about: its public id, and its row if the page was rendered with it */
	entry?: string;
	rid?: number;
}
/** Files the page fetched for the thread; null for one that it could not get. */
export type Handed = { boot: ArrayBuffer | null } | { wasm: WebAssembly.Module | null };
export interface Call {
	id: number;
	method: string;
	args: unknown[];
}
export type Reply =
	| { id: number; result: unknown }
	| { id: number; error: string; outdated: boolean }
	| { received: number; expected: number };

/** The site was updated and the files this page was built for are gone. */
class Outdated extends Error {}

const post = (message: Reply, transfer: Transferable[] = []) =>
	(self as unknown as Worker).postMessage(message, transfer);
const pause = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));

/** Longest silence before a request is given up and sent again. */
const STALL_MS = 15_000;
const PAUSES_MS = [300, 1000, 3000, 6000, 10_000];

/** Fetch a file or part of one, trying again when the connection fails. */
async function download(url: string, range?: [number, number]): Promise<{ bytes: Uint8Array; whole: boolean }> {
	for (let attempt = 0; ; attempt++) {
		const abort = new AbortController();
		let timer = setTimeout(() => abort.abort(), STALL_MS);
		try {
			const response = await fetch(url, {
				signal: abort.signal,
				// Parts of one file would otherwise wait for each other in the browser's cache, and they
				// are saved here anyway.
				...(range ? { cache: 'no-store', headers: { Range: `bytes=${range[0]}-${range[1] - 1}` } } : {})
			});
			if (response.status === 404) throw new Outdated('this version of the dictionary data is gone');
			if (!response.ok) throw new Error(`the server answered ${response.status}`);
			const parts: Uint8Array[] = [];
			let size = 0;
			const reader = response.body!.getReader();
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				parts.push(value);
				size += value.length;
				clearTimeout(timer);
				timer = setTimeout(() => abort.abort(), STALL_MS);
			}
			const whole = response.status !== 206;
			if (!whole && range && size !== range[1] - range[0]) throw new Error('the connection was cut');
			const bytes = new Uint8Array(size);
			let at = 0;
			for (const part of parts) {
				bytes.set(part, at);
				at += part.length;
			}
			return { bytes, whole };
		} catch (error) {
			if (error instanceof Outdated || attempt === PAUSES_MS.length) throw error;
			await pause(PAUSES_MS[attempt]);
		} finally {
			clearTimeout(timer);
		}
	}
}

interface Database {
	engine: Engine;
	pack: Pack;
	saved: SavedBlocks;
}

/** Something the page may hand over: `value` settles when it does, or when it will not. */
function expected<T>() {
	let settle!: (value: T | null) => void;
	const value = new Promise<T | null>((resolve) => (settle = resolve));
	return { value, settle };
}
const bootFile = expected<ArrayBuffer>();
const compiled = expected<WebAssembly.Module>();

/** Whichever of these comes up with something first; null if none does. */
const firstOf = <T>(...sources: Promise<T | null>[]): Promise<T | null> =>
	Promise.any(sources.map(async (source) => (await source) ?? Promise.reject())).catch(() => null);

async function openPack(root: string, info: PackInfo, handed: Promise<ArrayBuffer | null>) {
	const folder = `${root}/${info.id}`;
	const saved = new SavedBlocks(info.id);
	const kept = saved.boot();
	const boot =
		(await firstOf(kept, handed.then((file) => file && new Uint8Array(file)))) ??
		(await download(`${folder}/${volumeFile(0)}`)).bytes;
	void kept.then((file) => file ?? saved.putBoot(boot));
	// A server or proxy may ignore `Range` and send a whole volume; use all of it then.
	const wholeVolumes = new Map<number, Uint8Array>();
	const read = async (volume: number, from: number, to: number) => {
		let bytes = wholeVolumes.get(volume);
		if (!bytes) {
			const answer = await download(`${folder}/${volumeFile(volume)}`, [from, to]);
			if (!answer.whole) return answer.bytes;
			bytes = answer.bytes;
			wholeVolumes.set(volume, bytes);
			if (wholeVolumes.size > 4) wholeVolumes.delete(wholeVolumes.keys().next().value!);
		}
		return bytes.subarray(from, to);
	};
	return { pack: new Pack(boot, read, saved), saved };
}

const currentInfo = async (root: string): Promise<PackInfo> => {
	const response = await fetch(`${root}/pack.json`, { cache: 'no-cache' });
	if (!response.ok) throw new Error(`the server answered ${response.status}`);
	return response.json();
};

/** Start SQLite from the module the page compiled, or let it fetch its own. */
async function startSqlite() {
	const module = await compiled.value;
	const instantiateWasm = (imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance) => void) =>
		void WebAssembly.instantiate(module!, imports).then(done);
	// its types leave out the options that Emscripten modules take
	return (sqlite3InitModule as (options?: object) => ReturnType<typeof sqlite3InitModule>)(
		module ? { instantiateWasm } : undefined
	);
}

async function open({ root, info }: Start): Promise<Database> {
	const sqlite3 = startSqlite();
	const found = openPack(root, info ?? (await currentInfo(root)), bootFile.value).catch(async (error) => {
		// The page may come from a cache and be older than the site. That does no harm as long as the
		// new data has the same form, because nothing of the old was used yet.
		if (!(error instanceof Outdated)) throw error;
		const latest = await currentInfo(root);
		if (latest.format !== PACK_FORMAT || latest.id === info?.id) throw error;
		return openPack(root, latest, Promise.resolve(null));
	});
	const { pack, saved } = await found;
	let told = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const tell = () => {
		clearTimeout(timer);
		told = performance.now();
		post({ received: pack.received, expected: pack.received + pack.pending });
	};
	pack.onProgress = () => {
		clearTimeout(timer);
		if (performance.now() - told > 100) tell();
		else timer = setTimeout(tell, 100);
	};
	setTimeout(() => void saved.removeOthers(), 10_000);
	return { engine: new Engine(await sqlite3, pack), pack, saved };
}

let where: Start;
let database: Promise<Database> | null = null;

/** Open the database, or wait for it. After a failure the next question tries again. */
function opened(): Promise<Database> {
	if (!database) {
		database = open(where);
		database.catch(() => (database = null));
	}
	return database;
}

async function run(method: string, args: unknown[]): Promise<unknown> {
	const { engine, pack, saved } = await opened();
	switch (method) {
		case 'query':
			return engine.query(...(args as Parameters<Engine['query']>));
		case 'select':
			return engine.select(...(args as Parameters<Engine['select']>));
		case 'pluck':
			return engine.pluck(...(args as Parameters<Engine['pluck']>));
		case 'tally':
			return engine.tally(...(args as Parameters<Engine['tally']>));
		case 'cells':
			return engine.cells(...(args as Parameters<Engine['cells']>));
		case 'ids':
			return engine.ids(...(args as Parameters<Engine['ids']>));
		case 'alignments':
			return engine.alignments(...(args as Parameters<Engine['alignments']>));
		case 'find':
			return engine.find(...(args as Parameters<Engine['find']>));
		case 'expect':
			return engine.expect(...(args as Parameters<Engine['expect']>));
		case 'savedBytes':
			return (await saved.list()).reduce((sum, b) => sum + pack.sizeOf[b], 0);
		case 'saveAll':
			return pack.loadAll();
		case 'forgetSaved':
			return saved.clear();
		default:
			throw new Error(`unknown request ${method}`);
	}
}

/** Buffers in an answer that can be handed over instead of copied. */
function buffersOf(value: unknown, depth = 0): ArrayBuffer[] {
	if (value instanceof Int32Array || value instanceof Uint32Array) return [value.buffer as ArrayBuffer];
	if (depth > 3 || !value || typeof value !== 'object' || Array.isArray(value)) return [];
	return Object.values(value).flatMap((v) => buffersOf(v, depth + 1));
}

self.onmessage = async ({ data }: MessageEvent<Start | Handed | Call>) => {
	if ('boot' in data) return bootFile.settle(data.boot);
	if ('wasm' in data) return compiled.settle(data.wasm);
	if ('root' in data) {
		where = data;
		if (!data.early) {
			bootFile.settle(null);
			compiled.settle(null);
		}
		// Failures are reported by the calls that need the same.
		opened()
			.then(({ engine }) => {
				if (data.rid) engine.expect(data.rid).catch(() => {});
				if (data.entry) engine.find(data.entry).catch(() => {});
			})
			.catch(() => {});
		return;
	}
	try {
		const result = await run(data.method, data.args);
		post({ id: data.id, result }, data.method === 'query' ? [] : buffersOf(result));
	} catch (error) {
		post({
			id: data.id,
			error: error instanceof Error ? error.message : String(error),
			outdated: error instanceof Outdated
		});
	}
};
