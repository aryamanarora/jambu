// The two languages are compared in the browser: there are too many pairs to write a page for each.
import { error, redirect } from '@sveltejs/kit';
import { base } from '$app/paths';
import { pageFile } from '$lib/pageFiles';
import type { LanguageListRow } from '$lib/types';
import type { PageLoad } from './$types';

export const prerender = false;
export const ssr = false;

export const load: PageLoad = async ({ params }) => {
	const languages = await pageFile<LanguageListRow[]>('languages/list.json');
	const find = (wanted: string): LanguageListRow => languages.find(([id]) => id === wanted) ?? error(404, `There is no language “${wanted}” in Jambu.`);
	const [first, second] = [find(params.lang1), find(params.lang2)];
	if (first === second) redirect(307, `${base}/languages/${encodeURIComponent(first[0])}`);
	return { languages, pair: [first, second] as [LanguageListRow, LanguageListRow] };
};
