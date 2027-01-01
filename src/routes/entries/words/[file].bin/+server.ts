import { error } from '@sveltejs/kit';
import { wordFile, wordFiles } from '$lib/server/wordPages';
import type { RequestHandler } from './$types';

// The words that the finished pages of headwords show, those of some 25 pages in each file.
export const prerender = true;

export const entries = () => wordFiles().map((file) => ({ file: String(file) }));

export const GET: RequestHandler = async ({ params }) => {
	const file = await wordFile(Number(params.file));
	if (!file) error(404, 'No such file');
	return new Response(new Uint8Array(file), { headers: { 'content-type': 'application/octet-stream' } });
};
