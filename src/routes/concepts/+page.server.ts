import { error } from '@sveltejs/kit';
import { meaning, meaningList } from '$lib/server/meanings';
import type { PageServerLoad } from './$types';

export const prerender = true;

// The list of all meanings. Where there is room beside it, it opens with 'village' or, should that
// ever be gone, with the meaning that the most languages have a word for.
const VILLAGE = 930;

export const load: PageServerLoad = () => {
	const first = meaning(VILLAGE) ?? meaning(meaningList().meanings[0]?.[0]);
	if (!first) throw error(404, 'No meanings available');
	return { meaning: first };
};
