import { error } from '@sveltejs/kit';
import { allLanguageIds } from '$lib/server/db';
import { languageMeanings } from '$lib/server/meanings';
import type { RequestHandler } from './$types';

// The word of a language for each meaning, for the page that compares it with another one.
export const prerender = true;
export const entries = allLanguageIds;

export const GET: RequestHandler = ({ params }) => {
	const packed = languageMeanings(params.lang1);
	if (!packed) error(404, 'Language not found');
	return new Response(new Uint8Array(packed), { headers: { 'content-type': 'application/octet-stream' } });
};
