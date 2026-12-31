import { error, json } from '@sveltejs/kit';
import { meaningsBySpelling, spellingStarts } from '$lib/server/meanings';

// Which meanings a word has, for finding a meaning by a word: one file for each beginning of a word.
export const prerender = true;

export const entries = () => spellingStarts().map((start) => ({ start }));

export const GET = ({ params }) => json(meaningsBySpelling(params.start) ?? error(404));
