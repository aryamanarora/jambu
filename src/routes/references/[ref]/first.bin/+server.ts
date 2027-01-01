import { allReferenceIds } from '$lib/server/db';
import { listBegins } from '$lib/server/firstWords';
import { wordsOfSource } from '$lib/server/sources';
import type { RequestHandler } from './$types';

export const prerender = true;

export const entries = () => allReferenceIds().filter(({ ref }) => wordsOfSource(ref));

export const GET: RequestHandler = async ({ params }) =>
	new Response(new Uint8Array(await listBegins({ of: params.ref })), { headers: { 'content-type': 'application/octet-stream' } });
