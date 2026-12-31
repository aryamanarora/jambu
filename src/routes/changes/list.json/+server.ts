import { json } from '@sveltejs/kit';
import { changeList } from '$lib/server/meanings';

// All changes of meaning, for the search on their page.
export const prerender = true;

export const GET = () => json(changeList());
