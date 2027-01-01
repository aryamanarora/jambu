import { readdirSync } from 'node:fs';
import { relative } from 'node:path';
import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// Base path: for a project page served at https://<user>.github.io/<repo>/ set BASE_PATH=/<repo>.
// For a custom domain or a user/org page (root), leave it empty.
const base = process.env.BASE_PATH ?? '';

// Svelte puts a name for its component beside every class that the component's own styles use. Its names are
// 14 letters long, which came to a fifteenth of every finished page; here it is the component's number.
const components = readdirSync('src', { recursive: true }).filter((file) => file.endsWith('.svelte')).sort();
const cssHash = ({ filename, css, hash }) => {
	const number = components.indexOf(relative('src', filename));
	return number < 0 ? `svelte-${hash(css)}` : `s${number}`;
};

/** The evidence of the blog posts stays in the repository, where the posts link it: see src/lib/blog/files.ts. */
const withoutResearch = (site) => ({
	...site,
	async adapt(builder) {
		await site.adapt(builder);
		builder.rimraf('build/research');
	}
});

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	compilerOptions: { cssHash },
	kit: {
		adapter: withoutResearch(adapter({
			// SPA fallback for routes we don't prerender (reflex details, language-vs-language
			// compare, /correspondences/set, filtered views). It MUST be 404.html: GitHub Pages
			// ignores a 200.html fallback and serves its own 404 for unknown paths, so 404.html is
			// the only shell it will return for deep links — the client router then renders them.
			fallback: '404.html',
			precompress: false,
			strict: false
		})),
		paths: { base },
		// Prerendering is opted into per-route (see canonical routes' `prerender = true`).
		prerender: {
			// The routes list their pages themselves (`entries`). Following links would finish a page for
			// every word that another page mentions, without its words in a file (src/lib/wordPage.ts).
			crawl: false,
			...(process.env.PRERENDER_SMOKE === '1'
				? { entries: (process.env.PRERENDER_PATHS ?? '/,/correspondences').split(','), concurrency: 1, handleUnseenRoutes: 'ignore' }
				: {}),
			handleHttpError: 'warn',
			handleInvalidUrl: 'warn',
			handleMissingId: 'warn'
		}
	}
};

export default config;
