import { json } from '@sveltejs/kit';
import { meaningList } from '$lib/server/meanings';

// All meanings, for the list beside the page of each one.
export const prerender = true;

export const GET = () => json(meaningList());
