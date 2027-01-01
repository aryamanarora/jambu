import { allTextIds } from '$lib/server/db';
import { textBegins } from '$lib/server/firstWords';
import type { RequestHandler } from './$types';

// not `true`, which stops the build if the data has no texts
export const prerender = 'auto';

export const entries = () => allTextIds();

export const GET: RequestHandler = async ({ params }) =>
	new Response(new Uint8Array(await textBegins(params.text)), { headers: { 'content-type': 'application/octet-stream' } });
