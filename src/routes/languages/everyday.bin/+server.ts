import { everydayFile } from '$lib/server/meanings';
import type { RequestHandler } from './$types';

// The old words behind the everyday words of all languages, for the page that compares two of them.
export const prerender = true;

export const GET: RequestHandler = () =>
	new Response(new Uint8Array(everydayFile()), { headers: { 'content-type': 'application/octet-stream' } });
