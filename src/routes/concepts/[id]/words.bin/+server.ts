import { error } from '@sveltejs/kit';
import { meaningFile, meaningIds } from '$lib/server/meanings';
import type { RequestHandler } from './$types';

// The words of all languages for a meaning and where they come from, for its page.
export const prerender = true;
export const entries = () => meaningIds().map((id) => ({ id }));

export const GET: RequestHandler = ({ params }) => {
	const packed = meaningFile(Number(params.id));
	if (!packed) error(404, 'Meaning not found');
	return new Response(new Uint8Array(packed), { headers: { 'content-type': 'application/octet-stream' } });
};
