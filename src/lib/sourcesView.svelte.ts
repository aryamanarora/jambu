/**
 * sourcesView.svelte.ts — what is chosen on the page of all sources. The list, the map beside it and the
 * counts below the map all go by the same search.
 */
import { base } from '$app/paths';
import type { Searched } from './addressedSearch.svelte';
import { pageFile } from './pageFiles';
import { findSources, NO_SOURCE_SEARCH, sortSources, type SourceOrder, type SourceRow, type SourceSearch, type SourcesPage } from './sources';
import type { LanguageListRow } from './types';
import { fieldsFrom, fieldsQuery } from './urlParams';

export class SourcesView implements Searched<SourceSearch, Place> {
	readonly page: SourcesPage;
	/** names and places of all languages, for the map */
	languages = $state.raw<LanguageListRow[]>([]);
	search = $state.raw<SourceSearch>(NO_SOURCE_SEARCH);
	order = $state<SourceOrder>('words');
	/** the source whose languages the map shows */
	pointed = $state.raw<SourceRow | null>(null);
	readonly complete = true;

	constructor(page: SourcesPage) {
		this.page = page;
	}
	async load() {
		this.languages = await pageFile<LanguageListRow[]>('languages/list.json').catch(() => []); // the map stays empty then
	}

	searching = $derived(Object.values(this.search).some((typed) => typed.trim()));
	found = $derived.by(() => findSources(this.page, this.search));
	listed = $derived(sortSources(this.found.sources, this.order));
	/** By the ids of the languages: how many words the pointed-at source has in each, or how many of the
	 *  found sources have words of it. */
	counts = $derived.by((): Map<string, number> => {
		const { pointed, page } = this;
		const counts = new Array<number>(page.languages.length).fill(0);
		if (pointed) for (const [place, words] of pointed.languages) counts[place] = words;
		else for (const { source } of this.found.sources) for (const [place] of source.languages) counts[place]++;
		return new Map(counts.flatMap((n, place) => (n ? [[page.languages[place].id, n] as const] : [])));
	});

	ask(search: SourceSearch) {
		this.search = search;
		this.pointed = null;
	}
	address() {
		return `${base}/references${fieldsQuery(this.search)}`;
	}
	read(address: URLSearchParams) {
		const search = fieldsFrom(address, NO_SOURCE_SEARCH);
		if (JSON.stringify(search) !== JSON.stringify(this.search)) this.ask(search);
	}
	place() {
		return { search: this.search, order: this.order, y: Math.round(scrollY) };
	}
	back({ search, order }: Place) {
		[this.search, this.order] = [search, order];
	}
}
export type Place = ReturnType<SourcesView['place']>;
