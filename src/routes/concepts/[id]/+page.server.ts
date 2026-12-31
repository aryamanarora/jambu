import { error } from '@sveltejs/kit';
import { meaning, meaningIds } from '$lib/server/meanings';
import type { PageServerLoad } from './$types';

export const prerender = true;

export const entries = () => meaningIds().map((id) => ({ id }));

export const load: PageServerLoad = ({ params }) => {
	const found = meaning(Number(params.id));
	if (!found) throw error(404, 'Meaning not found');
	return { meaning: found };
};
