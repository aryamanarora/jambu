import { base } from '$app/paths';
import { error, redirect } from '@sveltejs/kit';
import { getEntryGraph, getLemma } from '$lib/query';
import type { Lemma } from '$lib/types';
import type { PageLoad } from './$types';

// Emit the enumerated canonical pages while retaining this route in the SPA for reflex IDs.
export const prerender = 'auto';

// Kept in this universal module (rather than +page.server.ts) so the production SPA route has no
// server-data dependency. The browser build removes this branch and never bundles better-sqlite3.
export async function entries() {
	if (import.meta.env.SSR) {
		const { allEntryIds } = await import('$lib/server/db');
		return allEntryIds();
	}
	return [];
}

/** Native SQLite during prerender; browser SQLite for reflex IDs served by the SPA fallback. */
export const load: PageLoad = async ({ params }) => {
	if (import.meta.env.SSR) {
		const {
			getEntryGraph: getServerEntryGraph,
			getEntryMeta,
			resolveEntryId
		} = await import('$lib/server/db');
		const id = resolveEntryId(params.entry);
		const row = getEntryMeta(id);
		if (!row) throw error(404, 'Entry not found');
		if (row.id !== params.entry) throw redirect(308, `${base}/entries/${row.id}`);
		const entry: Lemma = { ...row, language: row.language ?? undefined };
		return { entry, graph: getServerEntryGraph(id) };
	}

	const [entry, graph] = await Promise.all([getLemma(params.entry), getEntryGraph(params.entry)]);
	if (!entry) throw error(404, 'Entry not found');
	if (entry.id !== params.entry) throw redirect(308, `${base}/entries/${entry.id}`);

	return { entry, graph };
};
