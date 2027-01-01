/**
 * node_query.mjs — ask the site's own questions (src/lib/query.ts) in Node, for tests and checks.
 * They run in the same engine as in the browser, on the packed files that the browser would fetch:
 *
 *     const { queries } = await openSite('static/db');
 *     const { count, rows } = await queries.fetchLemmaList({ mode: 'entries', params: { word: 'water' } });
 */
import { closeSync, openSync, readFileSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { build, transform } from 'esbuild';
import { compileModule } from 'svelte/compiler';
import { buffersOf, Engine } from '../src/lib/engine.ts';
import { Pack, volumeFile } from '../src/lib/pack.ts';

/**
 * The engine on the packed database in a folder that has a pack.json. `store` may keep blocks as
 * the browser's storage does, and `onRead(volume, from, to)` is told about everything fetched.
 */
export async function openEngine(folder, { store = null, onRead = () => {} } = {}) {
	const { id } = JSON.parse(readFileSync(join(folder, 'pack.json'), 'utf8'));
	const read = async (volume, from, to) => {
		await onRead(volume, from, to);
		const file = openSync(join(folder, id, volumeFile(volume)), 'r');
		const bytes = new Uint8Array(to - from);
		readSync(file, bytes, 0, bytes.length, from);
		closeSync(file);
		return bytes;
	};
	const boot = new Uint8Array(readFileSync(join(folder, id, volumeFile(0))));
	return new Engine(await sqlite3InitModule(), new Pack(boot, read, store));
}

/** Takes the place of src/lib/db.svelte.ts: the engine is in this process instead of a worker. */
const DATABASE = `
	let engine, handOver;
	export const connect = (...to) => { [engine, handOver] = to; };
	const ask = (method) => async (...args) => handOver(await engine[method](...structuredClone(args)));
	export const query = ask('query');
	export const queryOne = async (...args) => (await query(...args))[0] ?? null;
	export const select = ask('select');
	export const tally = ask('tally');
	export const pluck = ask('pluck');
	export const cells = ask('cells');
	export const publicIds = ask('ids');
	export const findWord = ask('find');
	export const expectWord = (rid) => void ask('expect')(rid).catch(() => {});
`;

/**
 * Everything that src/lib/query.ts exports, on such an engine. `also` names more modules of src/lib
 * that work with it, such as './laws/site'.
 */
export async function openSite(folder, { also = [], ...options } = {}) {
	const { outputFiles } = await build({
		stdin: {
			contents: ['./query', ...also].map((name) => `export * from '${name}';`).join('') + "export { connect } from './db.svelte';",
			resolveDir: fileURLToPath(new URL('../src/lib', import.meta.url))
		},
		bundle: true,
		write: false,
		format: 'esm',
		platform: 'node',
		logLevel: 'error',
		define: { __JAMBU_LAWS__: 'null' },
		plugins: [
			{
				name: 'without a browser',
				setup({ onResolve, onLoad }) {
					onResolve({ filter: /\/db\.svelte$|^\$app\/paths$/ }, ({ path }) => ({ path, namespace: 'here' }));
					onLoad({ filter: /^\$app/, namespace: 'here' }, () => ({ contents: "export const base = '';" }));
					onLoad({ filter: /.*/, namespace: 'here' }, () => ({ contents: DATABASE }));
					// modules with runes, such as laws/wordLab.svelte.ts
					onLoad({ filter: /\.svelte\.ts$/ }, async ({ path }) => {
						const { code } = await transform(readFileSync(path, 'utf8'), { loader: 'ts', target: 'esnext' });
						return { contents: compileModule(code, { filename: path, generate: 'client' }).js.code };
					});
				}
			}
		]
	});
	// a new copy of the module each time, because it remembers answers
	const code = `${outputFiles[0].text}\n// ${Math.random()}`;
	const { connect, ...queries } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
	const engine = await openEngine(folder, options);
	// as the browser hands them from the database's thread to the page
	connect(engine, (result) => structuredClone(result, { transfer: buffersOf(result) }));
	return { queries, engine };
}
