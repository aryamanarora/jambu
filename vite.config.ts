import { existsSync, readFileSync } from 'node:fs';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => {
	// Which packed database the site is built for (scripts/pack_site_db.mjs). While developing, the
	// page asks the server instead, so a new pack shows up on reload.
	const file = new URL('./static/db/pack.json', import.meta.url);
	const pack = command === 'build' && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
	return {
		plugins: [sveltekit()],
		define: { __JAMBU_PACK__: JSON.stringify(pack) },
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
