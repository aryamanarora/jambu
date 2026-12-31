/**
 * hooks.server.ts — runs for every page while the site is built.
 */
import { existsSync, readdirSync } from 'node:fs';
import { building } from '$app/environment';
import { base } from '$app/paths';
import type { Handle } from '@sveltejs/kit';
import { PACK } from '$lib/dbMeta';
import { earlyScript } from '$lib/earlyDatabase';
import { currentRid } from '$lib/server/db';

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

export const handle: Handle = ({ event, resolve }) => {
	if (!files) return resolve(event);
	const entry = event.route.id === '/entries/[entry]' && event.params.entry;
	const rid = (entry && currentRid(entry)) || undefined;
	const script = earlyScript({ ...files, base, rid });
	return resolve(event, { transformPageChunk: ({ html }) => withoutIndents(html.replace('<head>', () => `<head>\n${script}`)) });
};

/** Takes the indentation out of a page's head and of its last script, which starts SvelteKit: 20 MB in 60,000 pages. */
function withoutIndents(html: string): string {
	const body = html.indexOf('<body');
	const last = html.lastIndexOf('<script>');
	if (body < 0 || last < body) return html;
	const flat = (part: string) => part.replace(/\n\s+/g, '\n');
	return flat(html.slice(0, body)) + html.slice(body, last) + flat(html.slice(last));
}
