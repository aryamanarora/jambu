import type { ListParams } from './types';

/** The query string for what is typed in the fields of a search; nothing for one without anything. */
export function fieldsQuery(search: Record<string, string>): string {
	const query = new URLSearchParams(Object.entries(search).filter(([, value]) => value.trim())).toString();
	return query && `?${query}`;
}
/** What the lists of words called some of their fields before 2027: links from then still work. */
const FORMERLY: Record<string, string> = { word: 'form', meaning: 'gloss', from: 'origin', note: 'notes' };
/** What an address has for the fields that `empty` names. */
export const fieldsFrom = <Search extends Record<string, string>>(address: URLSearchParams, empty: Search): Search =>
	Object.fromEntries(Object.keys(empty).map((key) => [key, address.get(key) ?? address.get(FORMERLY[key]) ?? ''])) as Search;

/** Read the list filter/sort/page state out of a URL's query string. */
export function paramsFromUrl(sp: URLSearchParams): ListParams {
	const g = (k: string) => sp.get(k) ?? undefined;
	const pageStr = sp.get('page');
	const pageNum = pageStr ? parseInt(pageStr, 10) : 1;
	return {
		lang: g('lang'),
		word: g('word'),
		form: g('form'),
		relaxed: sp.get('relaxed') === '1',
		gloss: g('gloss'),
		etymology: g('etymology'),
		notes: g('notes'),
		source: g('source'),
		origin_lang: g('origin_lang'),
		origin: g('origin'),
		etymon_lang: g('etymon_lang'),
		etymon_langs: g('etymon_langs'),
		source_ids: g('source_ids'),
		unetymologised: sp.get('unetym') === '1',
		dialect: g('dialect'),
		clade: g('clade'),
		tags: g('tags'),
		rootsOnly: sp.get('roots') === '1',
		sectionsOnly: sp.get('sections') === '1',
		loanSourcesOnly: sp.get('loans') === '1',
		crossFamilyOnly: sp.get('comparisons') === '1',
		earliestOnly: sp.get('earliest') === '1',
		sort: g('sort'),
		page: Number.isFinite(pageNum) && pageNum > 0 ? pageNum : 1
	};
}

/**
 * Build the query string for a set of changes. Changing a filter/sort resets to page 1
 * (mirrors the old scripts.js behaviour); an explicit `page` update is preserved.
 */
export function buildQuery(
	current: URLSearchParams,
	updates: Record<string, string>,
	resetPage = true
): string {
	const sp = new URLSearchParams(current);
	for (const [k, v] of Object.entries(updates)) {
		if (v === '' || v == null) sp.delete(k);
		else sp.set(k, v);
	}
	if (resetPage && !('page' in updates)) sp.delete('page');
	const s = sp.toString();
	return s ? '?' + s : '?';
}
