import { error } from '@sveltejs/kit';
import type { PackedMeaning } from '$lib/meaning';
import { packedFile } from '$lib/pageFiles';
import type { PageLoad } from './$types';

// The build reads a meaning from its tables. The browser fetches it as one packed file, which
// src/hooks.server.ts names in the head of the page. From a +page.server.ts it would stand twice on
// the site, in the page and in its __data.json, and both times unpacked.
export const prerender = true;

export async function entries() {
	if (import.meta.env.SSR) {
		const { meaningIds } = await import('$lib/server/meanings');
		return meaningIds().map((id) => ({ id }));
	}
	return [];
}

const fetched = (id: string) =>
	packedFile<PackedMeaning>(`concepts/${id}/words.bin`).catch((problem) => {
		if (problem.status !== 404) throw problem;
		return null;
	});

export const load: PageLoad = async ({ params }) => {
	const meaning = import.meta.env.SSR ? (await import('$lib/server/meanings')).meaning(Number(params.id)) : await fetched(params.id);
	if (!meaning) throw error(404, 'Meaning not found');
	return { meaning };
};
