import { headwordRows } from '$lib/server/headwords';

// The row of each headword in the database, for the search by a later word.
export const prerender = true;

export const GET = () => new Response(new Uint8Array(headwordRows()), { headers: { 'content-type': 'application/octet-stream' } });
