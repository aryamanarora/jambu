/**
 * earlyDatabase.ts — starts the database thread from the head of a page.
 *
 * The thread needs its script, SQLite and the start of the database. Waiting for the page's own
 * scripts to ask for them would put these downloads after each other; this way they all start as
 * soon as the page arrives. hooks.server.ts writes `earlyScript` into the finished pages that need
 * the database to show anything, and db.svelte.ts takes the running thread over.
 */
import type { PackInfo } from './pack';
import type { Handed, Start } from './sqlite.worker';

export interface EarlyFiles {
	/** address of the site, without a slash at the end */
	base: string;
	worker: string;
	wasm: string;
	info: PackInfo;
	/** In 404.html, which also opens pages that do without the database: only the address of a word starts it. */
	words: boolean;
}

/** Copied into pages as text, so it may only use what it is given and what every browser has. */
function start({ base, worker, wasm, info, words }: EarlyFiles): void {
	try {
		const root = location.origin + base + '/db';
		const entry = /^\/entries\/([^/]+)/.exec(location.pathname.slice(base.length))?.[1];
		if (words && !entry) return;
		const thread = new Worker(base + worker, { type: 'module' });
		thread.onerror = () => (window.jambuDatabase = null);
		const message: Start = { root, info, early: true, entry: entry && decodeURIComponent(entry) };
		thread.postMessage(message);
		const hand = (get: () => Promise<Handed>, nothing: Handed) =>
			Promise.resolve()
				.then(get)
				.catch(() => nothing)
				.then((data) => thread.postMessage(data));
		void hand(async () => {
			const file = await fetch(`${root}/${info.id}/boot.woff2`);
			return { boot: file.ok ? await file.arrayBuffer() : null };
		}, { boot: null });
		void hand(async () => ({ wasm: await WebAssembly.compileStreaming(fetch(base + wasm)) }), { wasm: null });
		window.jambuDatabase = thread;
	} catch {
		// the page starts the thread itself, later
	}
}

export const earlyScript = (files: EarlyFiles): string =>
	`<script>(${start})(${JSON.stringify(files).replaceAll('<', '\\u003c')})</script>`;
