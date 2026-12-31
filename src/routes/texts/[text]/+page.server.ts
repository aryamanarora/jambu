import { error } from '@sveltejs/kit';
import { allTextIds, getText } from '$lib/server/db';
import type { PageServerLoad } from './$types';

// not `true`, which stops the build if the data has no texts
export const prerender = 'auto';

export const entries = () => allTextIds();

export const load: PageServerLoad = ({ params }) => {
	const text = getText(params.text);
	if (!text?.words) throw error(404, 'Text not found');
	return { text };
};
