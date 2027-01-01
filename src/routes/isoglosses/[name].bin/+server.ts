import { error } from '@sveltejs/kit';
import { comparisonFile, comparisonNames } from '$lib/server/isoglosses';
import type { EntryGenerator, RequestHandler } from './$types';

// All languages compared with each other, by their everyday words or by the sounds of an old language.
export const prerender = true;
export const entries: EntryGenerator = () => comparisonNames.map((name) => ({ name }));

export const GET: RequestHandler = ({ params }) => {
	const packed = comparisonFile(params.name);
	if (!packed) error(404, 'There is no such comparison');
	return new Response(new Uint8Array(packed), { headers: { 'content-type': 'application/octet-stream' } });
};
