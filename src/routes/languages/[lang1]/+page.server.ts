import { error, redirect } from '@sveltejs/kit';
import { base } from '$app/paths';
import { sources } from '$lib/laws/site';
import { languageOf } from '$lib/laws/testWords';
import { allDialectIds, allLanguageIds, getDialectLanguageId } from '$lib/server/db';
import { languagePage } from '$lib/server/languages';
import type { PageServerLoad } from './$types';

export const prerender = true;

export function entries() {
	return [...allLanguageIds(), ...allDialectIds()];
}

/** Where the page of sound laws opens for a language: at itself, at its first dialect there, or for one that
 *  laws begin with at the first that they lead to. '' if it has none yet. */
function lawLanguage(id: string): string {
	const own = sources.flatMap(({ languages }) => languages).find((language) => languageOf(language) === id);
	return (own ?? sources.find(({ old }) => old === id)?.languages[0])?.id ?? '';
}

export const load: PageServerLoad = ({ params }) => {
	const page = languagePage(params.lang1);
	if (!page) {
		const parent = getDialectLanguageId(params.lang1);
		if (parent) throw redirect(308, `${base}/languages/${parent}`);
		throw error(404, 'Language not found');
	}
	return { ...page, laws: lawLanguage(page.language.id) };
};
