import { error } from '@sveltejs/kit';
import { allReferenceIds } from '$lib/server/db';
import { sourcePage } from '$lib/server/sources';
import type { PageServerLoad } from './$types';

export const prerender = true;

export function entries() {
	return allReferenceIds();
}

export const load: PageServerLoad = ({ params }) => sourcePage(params.ref) ?? error(404, 'Source not found');
