import { error, json } from '@sveltejs/kit';
import { allReferenceIds, getReferenceRow } from '$lib/server/db';
import type { RequestHandler } from './$types';

// What the small card says that opens over the name of a source (ReferenceLink).
export const prerender = true;

export const entries = () => allReferenceIds();

export const GET: RequestHandler = ({ params }) => {
	const source = getReferenceRow(params.ref);
	if (!source) error(404, 'Source not found');
	const { short, source: citation, editor, lemma_count } = source;
	return json({ short, source: citation, editor, lemma_count });
};
