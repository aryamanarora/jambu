import { error, redirect } from '@sveltejs/kit';
import { base } from '$app/paths';
import { lawsAbout } from '$lib/laws/site';
import { allDialectIds, allLanguageIds, getDialectLanguageId } from '$lib/server/db';
import { languagePage } from '$lib/server/languages';
import type { PageServerLoad } from './$types';

export const prerender = true;

export function entries() {
	return [...allLanguageIds(), ...allDialectIds()];
}

export const load: PageServerLoad = ({ params }) => {
	const page = languagePage(params.lang1);
	if (!page) {
		const parent = getDialectLanguageId(params.lang1);
		if (parent) throw redirect(308, `${base}/languages/${parent}`);
		throw error(404, 'Language not found');
	}
	return { ...page, laws: lawsAbout(page.language.id)[0]?.languages[0] ?? '' };
};
