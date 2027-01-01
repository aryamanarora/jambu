import { error, redirect } from '@sveltejs/kit';
import { researchFile } from '$lib/blog/files';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	const file = researchFile(`/research/${params.path}`);
	if (!file) throw error(404, 'No such file');
	throw redirect(308, file);
};
