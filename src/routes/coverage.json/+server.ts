import { json } from '@sveltejs/kit';
import { coverage } from '$lib/server/db';

// What the map on the front page shows. A file of its own, so that the page itself stays small.
export const prerender = true;

export const GET = () => json(coverage());
