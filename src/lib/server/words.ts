/** server/words.ts — BUILD-TIME numbers for the page that lists all words. */
import { FLAG_ENTRY } from '$lib/dbCodec';
import { referenceLabel } from '$lib/render';
import type { WordsPage } from '$lib/wordsView.svelte';
import { allReferences, getDb } from './db';
import { wordsOfSource } from './sources';

export function wordsPage(): WordsPage {
	const total = getDb().prepare("SELECT value FROM meta WHERE key = 'total_lexicon'").pluck().get();
	// The words before the first headword that has its own words behind it are strays, whose headwords
	// come much later.
	const start = getDb()
		.prepare(
			`SELECT MIN(head.rid) FROM lem_core head JOIN lem_core next ON next.rid = head.rid + 1
			  WHERE head.flags & ${FLAG_ENTRY} AND next.origin_rid = head.rid`
		)
		.pluck()
		.get() as number | null;
	const sources = allReferences()
		.map((reference) => ({ id: reference.id, name: referenceLabel(reference), words: wordsOfSource(reference.id) }))
		.filter(({ words }) => words)
		.sort((a, b) => b.words - a.words);
	return { path: '/reflexes', total: Number(total), start: start ?? 1, sources: sources.slice(0, 8), sourceCount: sources.length };
}
