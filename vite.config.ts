import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sveltekit } from '@sveltejs/kit/vite';
import Database from 'better-sqlite3';
import { defineConfig, type Plugin } from 'vite';

export default defineConfig(({ command }) => {
	// Which packed database and which sound laws the site is built for (scripts/pack_site_db.mjs and
	// build_laws.mjs). While developing, the page asks the server instead, so new ones show up on reload.
	const built = (path: string) => {
		const file = new URL(path, import.meta.url);
		return JSON.stringify(command === 'build' && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
	};
	return {
		plugins: [sveltekit(), oneScriptForAllPages()],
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
 * Puts what every page needs into one script: the header with its search, Svelte and SvelteKit. Vite
 * would make some forty small ones of it and name them all in the head of each of the 60,000 pages,
 * which came to a tenth of the finished site. Nine in ten pages show a word, so all that such a page
 * needs is in there too; its thirty small scripts and style sheets took another tenth. The styles of
 * the sound laws, whose script such a page loads later, are in its head from the start, and so they
 * belong to the one style sheet as well.
 */
const oneScriptForAllPages = (): Plugin => ({
	name: 'jambu-one-script-for-all-pages',
	outputOptions(options) {
		if (this.environment.name !== 'client') return null;
		const common = [
			/\/src\/routes\/\+layout\.svelte$/,
			/\/src\/routes\/entries\/\[entry\]\/\+page\.(svelte|ts)$/,
			/\/laws\/(WordLaws|DerivationTable)\.svelte\?.*type=style/
		];
		return { ...options, manualChunks: (id: string) => (common.some((file) => file.test(id)) ? 'common' : undefined) };
	}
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
