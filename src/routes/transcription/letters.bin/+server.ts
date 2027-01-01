import { letterFile } from '$lib/server/letters';

// How often each letter stands in the words of each language.
export const prerender = true;

export const GET = () => new Response(new Uint8Array(letterFile()), { headers: { 'content-type': 'application/octet-stream' } });
