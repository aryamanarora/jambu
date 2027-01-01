/**
 * db.svelte.ts — the page's side of the database thread (sqlite.worker.ts).
 *
 * Nothing has to be loaded first: each question fetches the pieces of the database it needs, a few
 * tens of kilobytes for a word, and they stay saved on the device. `dbUI` tells the interface what
 * is going on.
 */
import { browser } from '$app/environment';
import { base } from '$app/paths';
import { PACK } from './dbMeta';
import type { Alignments, Cells, Columns, Filter, From, Selection } from './engine';
import type { Call, Reply, Start } from './sqlite.worker';

let errorMessage = $state<string | null>(null);
let outdated = $state(false);
let received = $state(0);
let expected = $state(0);
let savedBytes = $state<number | null>(null);
let saving = $state(false);

export const dbUI = {
	/** The data could not be reached; null again as soon as something works. */
	get error() {
		return errorMessage;
	},
	/** The site was updated while this page was open, so it has to be reloaded. */
	get outdated() {
		return outdated;
	},
	/** Bytes that have arrived of what is being fetched right now; 0 of 0 when nothing is. */
	get progress() {
		return { received, expected };
	},
	/** How much of the database is saved on this device, as of the last `measureSaved`. */
	get savedBytes() {
		return savedBytes;
	},
	/** `saveDatabase` is running. */
	get saving() {
		return saving;
	},
	/** Size of the whole database. */
	totalBytes: PACK?.bytes ?? 0
};

// ---- calls to the worker ---------------------------------------------------

let worker: Worker | null = null;
let nextId = 1;
const calls = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
/** What had arrived before the current burst of requests. */
let burstStart = 0;

function start(): Worker {
	// Pages start the thread before their scripts have loaded: see earlyDatabase.ts.
	const early = window.jambuDatabase;
	window.jambuDatabase = null;
	const thread = early ?? new Worker(new URL('./sqlite.worker.ts', import.meta.url), { type: 'module' });
	thread.onmessage = ({ data }: MessageEvent<Reply>) => {
		if ('received' in data) {
			received = data.received - burstStart;
			expected = data.expected - burstStart;
			if (received === expected) {
				burstStart = data.received;
				received = expected = 0;
			}
			return;
		}
		const call = calls.get(data.id);
		calls.delete(data.id);
		if ('error' in data) {
			errorMessage = data.error;
			outdated = data.outdated;
			call?.reject(new Error(data.error));
		} else {
			errorMessage = null;
			call?.resolve(data.result);
		}
	};
	thread.onerror = () => stop('the database could not be started');
	if (!early) {
		const message: Start = { root: new URL(`${base}/db`, location.href).href, info: PACK };
		thread.postMessage(message);
	}
	return thread;
}

/** End the worker; the next question starts a new one. */
function stop(reason: string): void {
	worker?.terminate();
	worker = null;
	burstStart = received = expected = 0;
	for (const { reject } of calls.values()) reject(new Error(reason));
	calls.clear();
	errorMessage = reason;
}

/** While the site is built there is no thread, and server/answers.ts answers from the file on disk. */
type Answers = Record<string, (...args: any[]) => unknown>;
let answers: Answers | null = null;
export const answerWith = (given: Answers): void => void (answers = given);

async function call<T>(method: string, ...args: unknown[]): Promise<T> {
	if (!browser) {
		if (!answers?.[method]) throw new Error('this question can only be asked in the browser');
		return answers[method](...args) as T;
	}
	worker ??= start();
	const message: Call = { id: nextId++, method, args };
	return new Promise<T>((resolve, reject) => {
		calls.set(message.id, { resolve: resolve as (value: unknown) => void, reject });
		worker!.postMessage(message);
	});
}

// ---- questions (see query.ts for when to use which) ------------------------

/** Run SQL. `rows` lists the word rows it will read, when they are known, to fetch them at once. */
export const query = <T = Record<string, unknown>>(sql: string, params: unknown[] = [], rows?: number[]) =>
	call<T[]>('query', sql, params, rows);

export async function queryOne<T = Record<string, unknown>>(
	sql: string,
	params: unknown[] = [],
	rows?: number[]
): Promise<T | null> {
	return (await query<T>(sql, params, rows))[0] ?? null;
}

/** How many rows match, and one page of them (or all of them without a limit). */
export const select = (selection: Selection) => call<{ count: number; rids: Int32Array }>('select', selection);

/** How many of the matching words each language or source has: its row, and their number, most first. */
export const tally = (where: Filter, table: 'lang_lex' | 'ref_lex') => call<[owner: number, words: number][]>('tally', where, table);

/** The given columns of every matching row. */
export const pluck = (from: From, where: Filter, numbers: string[], lists: string[] = []) =>
	call<Columns>('pluck', from, where, numbers, lists);

/** Some columns of these rows, which must be in ascending order. */
export const cells = (from: From, rids: number[], columns: string[]) => call<Cells>('cells', from, rids, columns);

/** The public ids of these rows, in the same order. */
export const publicIds = (rids: number[]) => call<string[]>('ids', rids);

/** The sound alignments of these words, in the same order. */
export const alignments = (rids: number[]) => call<Alignments>('alignments', rids);

/** The row a current public id belongs to. This also expects the word. */
export const findWord = (id: string) => call<number | null>('find', id);

let expectedWord = 0;
/** Fetch what pages about a word read, before they ask. */
export function expectWord(rid: number): void {
	if (rid === expectedWord) return;
	expectedWord = rid;
	call('expect', rid).catch(() => (expectedWord = 0));
}

// ---- the saved copy --------------------------------------------------------

/** Find out how much is saved on this device (`dbUI.savedBytes`). */
export async function measureSaved(): Promise<void> {
	savedBytes = await call<number>('savedBytes');
}

/** Save the whole database on this device. */
export async function saveDatabase(): Promise<void> {
	if (saving) return;
	saving = true;
	try {
		await call('saveAll');
		await measureSaved();
	} finally {
		saving = false;
	}
}

/** Remove everything saved on this device, and start afresh. */
export async function forgetDatabase(): Promise<void> {
	await call('forgetSaved');
	stop('the saved data was removed');
	errorMessage = null;
	savedBytes = 0;
}

/**
 * Start the thread ahead of the first question, once the page has everything else. On a slow line, where
 * the page took longer than this, its 0.6 MB would only hold up the words, so there it waits for the question.
 */
export function preloadDb(): void {
	const loaded = () => {
		const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
		if (performance.now() < 1500 && !connection?.saveData) setTimeout(() => (worker ??= start()), 1000);
	};
	if (document.readyState === 'complete') loaded();
	else addEventListener('load', loaded, { once: true });
}
if (browser && window.jambuDatabase) worker = start();
