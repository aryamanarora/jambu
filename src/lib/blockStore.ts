/**
 * blockStore.ts — keeps the pieces of the database that were fetched in IndexedDB, so that what a
 * visitor has already seen opens without the network.
 *
 * Any of this can fail at any time: private windows, full disks, and iOS, which drops the
 * connection of a page in the background. All a failure costs is fetching a piece again, so no
 * error leaves this module.
 */
import type { BlockStore } from './pack.ts';

const PREFIX = 'jambu-blocks-';
const BLOCKS = 'blocks';
/** Key of the boot file, which is saved next to the blocks. */
const BOOT = -1;

/**
 * IndexedDB can leave a question unanswered for ever, above all in Safari after a page was frozen.
 * The network is quicker than waiting longer than this; saving is allowed to take its time.
 */
const LIMIT_MS = { open: 2000, readonly: 5000, readwrite: 30_000 };

type Settle<T> = (resolve: (value: T) => void, reject: (reason: unknown) => void) => void;
function within<T>(limit: number, start: Settle<T>): Promise<T> {
	let timer: ReturnType<typeof setTimeout>;
	return new Promise<T>((resolve, reject) => {
		timer = setTimeout(() => reject(new Error('the saved data did not answer')), limit);
		start(resolve, reject);
	}).finally(() => clearTimeout(timer));
}

export class SavedBlocks implements BlockStore {
	private readonly name: string;
	private connection: Promise<IDBDatabase> | null = null;
	/** failures in a row; after a few of them the store stops trying */
	private failures = 0;
	private full = false;

	constructor(packId: string) {
		this.name = PREFIX + packId;
	}

	private open(): Promise<IDBDatabase> {
		return (this.connection ??= within<IDBDatabase>(LIMIT_MS.open, (resolve, reject) => {
			const request = indexedDB.open(this.name, 1);
			request.onupgradeneeded = () => request.result.createObjectStore(BLOCKS);
			request.onerror = () => reject(request.error);
			request.onsuccess = () => {
				const db = request.result;
				const forget = () => (this.connection = null);
				db.onclose = forget;
				db.onversionchange = () => {
					db.close();
					forget();
				};
				resolve(db);
			};
		}));
	}

	/** One transaction. A lost connection is reopened once. */
	private async run<T>(
		mode: 'readonly' | 'readwrite',
		work: (blocks: IDBObjectStore, done: (result: T) => void) => void,
		otherwise: T
	): Promise<T> {
		for (let attempt = 0; attempt < 2 && this.failures < 4; attempt++) {
			try {
				const db = await this.open();
				const result = await within<T>(LIMIT_MS[mode], (resolve, reject) => {
					const transaction = db.transaction(BLOCKS, mode, { durability: 'relaxed' });
					let answer = otherwise;
					transaction.oncomplete = () => resolve(answer);
					transaction.onerror = transaction.onabort = () => reject(transaction.error);
					work(transaction.objectStore(BLOCKS), (value) => (answer = value));
				});
				this.failures = 0;
				return result;
			} catch (error) {
				if ((error as DOMException | null)?.name === 'QuotaExceededError') {
					this.full = true;
					return otherwise;
				}
				this.failures++;
				this.connection = null;
			}
		}
		return otherwise;
	}

	get(blocks: number[]): Promise<Map<number, Uint8Array>> {
		const found = new Map<number, Uint8Array>();
		const sorted = [...blocks].sort((a, b) => a - b);
		return this.run('readonly', (store, done) => {
			done(found);
			for (let i = 0; i < sorted.length; ) {
				let end = i + 1;
				while (end < sorted.length && sorted[end] === sorted[end - 1] + 1) end++;
				if (end - i > 3) {
					// a run of neighbours is much quicker to read in one go
					const range = IDBKeyRange.bound(sorted[i], sorted[end - 1]);
					const keys = store.getAllKeys(range);
					const values = store.getAll(range);
					values.onsuccess = () => keys.result.forEach((key, k) => found.set(key as number, values.result[k]));
				} else {
					for (const key of sorted.slice(i, end)) {
						const value = store.get(key);
						value.onsuccess = () => value.result && found.set(key, value.result);
					}
				}
				i = end;
			}
		}, found);
	}

	put(blocks: [number, Uint8Array][]): void {
		if (this.full) return;
		void this.run('readwrite', (store) => {
			for (const [key, data] of blocks) store.put(data, key);
		}, undefined);
	}

	async boot(): Promise<Uint8Array | null> {
		return (await this.get([BOOT])).get(BOOT) ?? null;
	}

	putBoot(file: Uint8Array): void {
		this.put([[BOOT, file]]);
	}

	/** The numbers of all saved blocks. */
	async list(): Promise<number[]> {
		const keys = await this.run<IDBValidKey[]>('readonly', (store, done) => {
			const request = store.getAllKeys();
			request.onsuccess = () => done(request.result);
		}, []);
		return (keys as number[]).filter((key) => key !== BOOT);
	}

	clear(): Promise<void> {
		this.full = false;
		this.failures = 0;
		return this.run('readwrite', (store) => void store.clear(), undefined);
	}

	/** Free what earlier versions of the database left on the device. */
	async removeOthers(): Promise<void> {
		try {
			for (const { name } of await indexedDB.databases())
				if (name?.startsWith(PREFIX) && name !== this.name) indexedDB.deleteDatabase(name);
		} catch {
			/* not supported, or not allowed */
		}
		try {
			// Until db-v40 the whole database was unpacked into a private folder, 180 MB a version.
			const folder = await navigator.storage.getDirectory();
			const names: string[] = [];
			for await (const name of (folder as unknown as { keys(): AsyncIterable<string> }).keys())
				if (name.startsWith('.jambu-opfs-')) names.push(name);
			for (const name of names) await folder.removeEntry(name, { recursive: true });
		} catch {
			/* still open in another tab, or not supported */
		}
	}
}
