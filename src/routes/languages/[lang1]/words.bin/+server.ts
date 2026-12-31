import { error } from '@sveltejs/kit';
import { allLanguageIds } from '$lib/server/db';
import { languageWords } from '$lib/server/languages';
import type { RequestHandler } from './$types';

// All words of a language, for its page. They are packed, because GitHub Pages only serves sites of
// up to 1 GB, and it compresses what it sends but not what it keeps.
export const prerender = true;
export const entries = allLanguageIds;

export const GET: RequestHandler = ({ params }) => {
	const packed = languageWords(params.lang1);
	if (!packed) error(404, 'Language not found');
	return new Response(new Uint8Array(packed), { headers: { 'content-type': 'application/octet-stream' } });
};
