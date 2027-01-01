import { base } from '$app/paths';
import { error, redirect } from '@sveltejs/kit';
import { wordPage } from '$lib/wordPage';
import type { PageLoad } from './$types';

// The pages that are listed below are finished with the site; those of all other words are drawn in
// the browser, from the same route.
export const prerender = 'auto';

// Both branches are in this universal module, rather than in +page.server.ts, so that the words
// without a finished page need no server. The browser's build drops the first ones, and SQLite with them.
export async function entries() {
	if (import.meta.env.SSR) {
		const { allEntryIds } = await import('$lib/server/db');
		return allEntryIds();
	}
	return [];
}

export const load: PageLoad = async ({ params }) => {
	const ask = import.meta.env.SSR ? (await import('$lib/server/wordPages')).wordPageHead : wordPage;
	const page = await ask(params.entry);
	if (!page) throw error(404, 'Entry not found');
	// an address from an earlier version of the data
	if (page.entry.id !== params.entry) throw redirect(308, `${base}/entries/${page.entry.id}`);
	return page;
};
