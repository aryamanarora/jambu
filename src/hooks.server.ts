/**
 * hooks.server.ts — runs for every page while the site is built.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { building } from '$app/environment';
import { base } from '$app/paths';
import type { Handle, RequestEvent } from '@sveltejs/kit';
import { PACK } from '$lib/dbMeta';
import { earlyScript } from '$lib/earlyDatabase';
import { wordsOfSource } from '$lib/server/sources';
import { wordFileOf } from '$lib/wordPage';

/** Where the browser build, which is finished by now, put the database thread. */
const WORKERS = '/_app/immutable/workers';
const files = (() => {
	const folder = `.svelte-kit/output/client${WORKERS}`;
	if (!building || !PACK || !existsSync(folder)) return null;
	const find = (where: string, name: RegExp) => readdirSync(folder + where).find((file) => name.test(file));
	const worker = find('', /^sqlite\.worker-.*\.js$/);
	const wasm = find('/assets', /^sqlite3-.*\.wasm$/);
	return worker && wasm ? { worker: `${WORKERS}/${worker}`, wasm: `${WORKERS}/assets/${wasm}`, info: PACK } : null;
})();

/** The pages that have their words, or the first of them, in a file, by its address from there. */
const WORDS_OF: Record<string, (params: Record<string, string | undefined>) => string> = {
	'/entries/[entry]': ({ entry }) => `words/${wordFileOf(entry!)}.bin`,
	'/concepts/[id]': ({ id }) => `${id}/words.bin`,
	'/references/[ref]': ({ ref }) => (wordsOfSource(ref!) ? `${encodeURIComponent(ref!)}/first.bin` : ''),
	'/texts/[text]': ({ text }) => `${encodeURIComponent(text!)}/first.bin`,
	'/reflexes': () => 'reflexes/first.bin'
};
/**
 * The pages that cannot show their words without the database, if their address fits. The lists need it
 * for a search. null is 404.html, which GitHub sends for every address without a finished page: most of
 * them are words. Other pages start it later: see `preloadDb`.
 */
const NEED_DATABASE = new Map<string | null, string>([
	[null, '^/entries/.'],
	['/references/[ref]', '[?]'],
	['/texts/[text]', '[?]'],
	['/reflexes', '[?]'],
	['/correspondences', '']
]);

/** What the browser can fetch while it still reads the page. */
function early({ route: { id }, params }: RequestEvent): string {
	const words = id && WORDS_OF[id]?.(params);
	const only = NEED_DATABASE.get(id);
	return (
		(words ? `<link rel="preload" as="fetch" crossorigin href="${words}">` : '') +
		(files && only !== undefined ? earlyScript({ ...files, base, only }) : '')
	);
}

/**
 * 404.html is empty until the scripts are here and the words too, which takes seconds on a slow line.
 * Meanwhile it has the head of the site, taken from the finished page of a word, and says that the page
 * is on its way. +layout.svelte takes all of this away.
 */
function meanwhile(html: string): string {
	const folder = '.svelte-kit/output/prerendered/pages/entries';
	const word = existsSync(folder) && readdirSync(folder).find((file) => file.endsWith('.html'));
	const header = word && /<header[\s\S]*?<\/header>/.exec(readFileSync(`${folder}/${word}`, 'utf8'))?.[0];
	if (!header) return html;
	const anywhere = header.replaceAll(' aria-current="page"', '').replaceAll('"../', `"${base}/`).replace('<form', '<form inert');
	const shown = `<div id="meanwhile">${anywhere}<main class="content wide"><p class="muted" aria-busy="true">Fetching the page…</p></main></div>`;
	return html.replace('</head>', '<title>Jambu</title>\n</head>').replace('<div style="display: contents">', (start) => start + shown);
}

export const handle: Handle = ({ event, resolve }) => {
	if (!building) return resolve(event);
	const head = early(event);
	return resolve(event, {
		transformPageChunk: ({ html }) => {
			const page = html.replace('<head>', () => `<head>\n${head}`);
			return compact(event.route.id ? page : meanwhile(page));
		}
	});
};

/**
 * Takes out of a page what no browser needs: the indentation of its head and of its last script,
 * which starts SvelteKit, and two thirds of the comments by which Svelte finds its place when it
 * takes the page over. <!--[--> and <![> are the same comment. Together 50 MB in 60,000 pages.
 */
function compact(html: string): string {
	const body = html.indexOf('<body');
	const last = html.lastIndexOf('<script>');
	if (body < 0 || last < body) return html;
	const flat = (part: string) => part.replace(/\n\s+/g, '\n');
	const comments = html.slice(body, last).replace(/<!--(\[(?:-?\d+|!)?|\]|)-->/g, '<!$1>');
	return flat(html.slice(0, body)) + comments + flat(html.slice(last));
}
