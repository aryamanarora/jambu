import { error } from '@sveltejs/kit';
import { EVERYDAY_WORDS } from '$lib/isoglosses';
import { comparisonFile } from '$lib/server/isoglosses';
import type { EntryGenerator, RequestHandler } from './$types';

// All languages compared with each other by their everyday words.
export const prerender = true;
export const entries: EntryGenerator = () => [{ name: EVERYDAY_WORDS }];

export const GET: RequestHandler = ({ params }) => {
	const packed = comparisonFile(params.name);
	if (!packed) error(404, 'There is no such comparison');
	return new Response(new Uint8Array(packed), { headers: { 'content-type': 'application/octet-stream' } });
};
