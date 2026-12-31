import { json } from '@sveltejs/kit';
import { dialectPlaces } from '$lib/server/db';

// Read when someone first types in the field "Dialect or place", so that the page itself stays small.
export const prerender = true;

export const GET = () => json(dialectPlaces());
