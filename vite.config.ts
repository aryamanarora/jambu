import { existsSync, readFileSync } from 'node:fs';
import { sveltekit } from '@sveltejs/kit/vite';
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
		define: { __JAMBU_PACK__: built('./static/db/pack.json'), __JAMBU_LAWS__: built('./static/laws/index.json') },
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
