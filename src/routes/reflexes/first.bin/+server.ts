import { listBegins } from '$lib/server/firstWords';
import { wordsPage } from '$lib/server/words';
import type { RequestHandler } from './$types';

export const prerender = true;

export const GET: RequestHandler = async () =>
	new Response(new Uint8Array(await listBegins(wordsPage())), { headers: { 'content-type': 'application/octet-stream' } });
