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
	/** it is started only if this pattern fits the address, which is without the base */
	only: string;
}

/** Copied into pages as text, so it may only use what it is given and what every browser has. */
function start({ base, worker, wasm, info, only }: EarlyFiles): void {
	try {
		const root = location.origin + base + '/db';
		const address = location.pathname.slice(base.length) + location.search;
		if (!RegExp(only).test(address)) return;
		const entry = /^\/entries\/([^/?]+)/.exec(address)?.[1];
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
