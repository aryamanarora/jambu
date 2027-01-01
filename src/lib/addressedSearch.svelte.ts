/**
 * addressedSearch.svelte.ts — keeps the search of a page in its address, so that a link to what was
 * found can be sent, and brings the reader back to where they were.
 */
import { tick } from 'svelte';
import { afterNavigate, goto } from '$app/navigation';
import { page } from '$app/state';

/** A page with a search. */
export interface Searched<Search, Place extends { y: number }> {
	/** something is searched */
	readonly searching: boolean;
	/** everything is here that the page needs to have its whole height */
	readonly complete: boolean;
	ask(search: Search): void;
	/** The address of what is searched. */
	address(): string;
	/** Takes a search from the address, if it is another one. */
	read(address: URLSearchParams): void;
	/** Where the reader is, for when they come back. */
	place(): Place;
	back(place: Place): void;
}

/** To be called while the page is set up. */
export function addressedSearch<Search, Place extends { y: number }>(view: () => Searched<Search, Place>) {
	/** The page as it was when a search began, until the history has it. */
	let left: Place | null = null;
	/** where it goes on when the search is over */
	let began = 0;
	/** the last address that a search was written to */
	let written = '';
	let wait: ReturnType<typeof setTimeout> | undefined;
	const scroll = (y: number) => tick().then(() => scrollTo(0, y));

	/** The first step of a search is one in the history too: going back shows the whole page again. */
	function write() {
		const address = view().address();
		const { search } = new URL(address, location.href);
		written = page.url.pathname + search;
		if (search !== page.url.search) void goto(address, { keepFocus: true, noScroll: true, replaceState: !left });
	}
	afterNavigate(({ type, to }) => {
		left = null;
		// typing goes ahead of the address
		if (type === 'goto' && to && to.url.pathname + to.url.search === written) return;
		clearTimeout(wait);
		began = 0;
		view().read(page.url.searchParams);
	});

	/** where to go once the page is complete */
	let awaited = $state(0);
	$effect(() => {
		if (awaited && view().complete) scroll(awaited).then(() => (awaited = 0));
	});

	return {
		find(search: Search) {
			const before = view().searching;
			if (!before) [left, began] = [view().place(), scrollY];
			view().ask(search);
			if (view().searching !== before) scroll(before ? began : 0);
			clearTimeout(wait);
			wait = setTimeout(write, 250);
		},
		/** for SvelteKit, which calls it when the reader leaves the page and comes back */
		snapshot: {
			capture: (): Place => left ?? view().place(),
			restore(place: Place) {
				view().back(place);
				if (view().complete) scroll(place.y);
				else awaited = place.y;
			}
		}
	};
}
