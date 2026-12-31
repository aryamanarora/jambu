import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sveltekit } from '@sveltejs/kit/vite';
import Database from 'better-sqlite3';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => {
	// Which packed database and which sound laws the site is built for (scripts/pack_site_db.mjs and
	// build_laws.mjs). While developing, the page asks the server instead, so new ones show up on reload.
	const built = (path: string) => {
		const file = new URL(path, import.meta.url);
		return JSON.stringify(command === 'build' && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
	};
	return {
		plugins: [sveltekit()],
		define: {
			__JAMBU_PACK__: built('./static/db/pack.json'),
			__JAMBU_LAWS__: built('./static/laws/index.json'),
			__JAMBU_TAGS__: JSON.stringify(tagNames())
		},
		// @sqlite.org/sqlite-wasm ships its own wasm (loaded via import.meta.url); don't pre-bundle it,
		// so Vite emits the wasm asset correctly for the worker.
		optimizeDeps: {
			exclude: ['@sqlite.org/sqlite-wasm']
		},
		worker: {
			format: 'es'
		},
		server: {
			fs: { allow: ['..'] }
		}
	};
});

/**
 * Tag → [group, name] for src/lib/tags.ts, as the data lists them (cldf/tags.csv there). Pages show
 * tags before they have asked the database anything, so the ones in use are built into the site.
 */
function tagNames(): Record<string, [string, string]> {
	const file = fileURLToPath(new URL('./.dbwork/jambu.db', import.meta.url));
	if (!existsSync(file)) return {};
	const rows = new Database(file, { readonly: true })
		.prepare<[], { tag: string; category: string; name: string }>(
			'SELECT tag, category, name FROM tag_names WHERE tag IN (SELECT txt FROM tags) ORDER BY category, tag'
		)
		.all();
	return Object.fromEntries(rows.map(({ tag, category, name }) => [tag, [category, name]]));
}
