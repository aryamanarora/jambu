/**
 * listState.svelte.ts — reactive filter/sort/paginate state for the list views.
 * Reads state from the URL, re-queries on change, and writes changes back to the URL
 * (client-side navigation) — the SPA equivalent of the old AJAX fragment refresh.
 */
import { page } from '$app/state';
import { goto } from '$app/navigation';
import { base } from '$app/paths';
import { browser } from '$app/environment';
import { paramsFromUrl, buildQuery } from './urlParams';
import { fetchLemmaList } from './query';
import type { Lemma, ListParams } from './types';

interface Listed<Row> {
	rows: Row[];
	count: number;
	page: number;
}
export interface ListState<Row = Lemma> {
	readonly params: ListParams;
	readonly result: Listed<Row> | null;
	readonly loading: boolean;
	readonly error: string | null;
	setFilter: (key: string, value: string) => void;
	setSort: (sortValue: string) => void;
	setPage: (n: number) => void;
}

export function createListState<Row = Lemma>(
	mode: 'reflexes' | 'entries' | 'lexicon',
	opts: {
		languageId?: string;
		referenceId?: string;
		textId?: string;
		conceptId?: string;
		withOrigin?: boolean;
		/** searches always ignore accents, not only when the address says so */
		relaxed?: boolean;
		/** the beginning of the list from somewhere else than the database, for an address that asks for nothing */
		begins?: () => Promise<Listed<Row>>;
	} = {}
): ListState<Row> {
	let result = $state.raw<Listed<Row> | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	// `url.searchParams` is off-limits during prerender; the interactive list is client-only anyway,
	// so on the server we render an empty default frame and populate params after hydration.
	const params = $derived.by((): ListParams => {
		if (!browser) return {};
		const asked = paramsFromUrl(page.url.searchParams);
		return opts.relaxed ? { ...asked, relaxed: true } : asked;
	});

	$effect(() => {
		const p = params; // track
		let cancelled = false;
		loading = true;
		error = null;
		const { begins, relaxed, ...asked } = opts;
		const ask = () => fetchLemmaList({ mode, params: p, ...asked }) as unknown as Promise<Listed<Row>>;
		(begins && !page.url.search ? begins().catch(ask) : ask())
			.then((r) => {
				if (!cancelled) {
					result = r;
					loading = false;
				}
			})
			.catch((e) => {
				if (!cancelled) {
					error = String(e);
					loading = false;
				}
			});
		return () => {
			cancelled = true;
		};
	});

	function nav(qs: string) {
		goto(base + page.url.pathname.slice(base.length) + qs, {
			keepFocus: true,
			noScroll: true,
			replaceState: false
		});
	}

	return {
		get params() {
			return params;
		},
		get result() {
			return result;
		},
		get loading() {
			return loading;
		},
		get error() {
			return error;
		},
		setFilter: (key, value) => nav(buildQuery(page.url.searchParams, { [key]: value })),
		setSort: (sortValue) => nav(buildQuery(page.url.searchParams, { sort: sortValue })),
		setPage: (n) => nav(buildQuery(page.url.searchParams, { page: String(n) }, false))
	};
}
