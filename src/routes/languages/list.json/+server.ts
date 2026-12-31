import { json } from '@sveltejs/kit';
import { languageList } from '$lib/server/db';

// The places and names of all languages, for the maps on their pages.
export const prerender = true;

export const GET = () => json(languageList());
