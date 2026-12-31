import { headwordFile } from '$lib/server/headwords';

// All headwords, for the page that lists them.
export const prerender = true;

export const GET = () => new Response(new Uint8Array(headwordFile()), { headers: { 'content-type': 'application/octet-stream' } });
