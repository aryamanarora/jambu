<script lang="ts">
	// The meanings: the search and the list of them all, which stay while one page after the other
	// opens beside them. On a phone the list is a page of its own.
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import FieldSearch, { type Field } from '$lib/components/FieldSearch.svelte';
	import MeaningList, { allMeanings, noSearch, type MeaningSearch } from '$lib/components/MeaningList.svelte';
	import type { MeaningList as List } from '$lib/meaning';

	let { children } = $props();

	let list = $state.raw<List | null>(null);
	let search = $state<MeaningSearch>({ ...noSearch });
	let first = $state<number>();
	const inside = $derived(page.route.id === '/concepts/[id]');
	const current = $derived<number | null>(page.data.meaning?.id ?? null);

	onMount(() => {
		allMeanings().then((loaded) => (list = loaded)).catch(() => {}); // the page works without it
	});

	const any = { value: '', text: 'Any' };
	const kinds = ['noun', 'verb', 'adjective', 'numeral', 'other'];
	const fields = $derived<(Field & { key: string })[]>([
		{ key: 'meaning', label: 'Meaning', hint: 'village' },
		{ key: 'word', label: 'A word for it', hint: 'gaanv, in any language' },
		{
			key: 'topic',
			label: 'Topic',
			choices: [{ value: '', text: 'Every topic' }, ...(list?.topics ?? []).map((text, i) => ({ value: String(i), text }))],
			more: true
		},
		{
			key: 'kind',
			label: 'Kind of word',
			choices: [any, ...kinds.map((value) => ({ value, text: value[0].toUpperCase() + value.slice(1) }))],
			more: true
		}
	]);
</script>

<div class="meanings" class:inside>
	<div class="page-strip">
		<FieldSearch
			label="Search the meanings"
			{fields}
			bind:values={search}
			onsubmit={() => first && goto(`${base}/concepts/${first}`)}
		/>
	</div>
	<div class="list" data-scrolls>
		<MeaningList {list} {search} {current} bind:first />
	</div>
	<div class="sheet">
		<a class="back" href="{base}/concepts">‹ All meanings</a>
		{@render children()}
	</div>
</div>

<style>
	.meanings {
		display: grid;
		grid-template-columns: 266px minmax(0, 1fr);
		align-items: start;
	}
	.page-strip {
		grid-column: 1 / -1;
	}
	.list {
		position: sticky;
		top: calc(var(--bar) + var(--strip));
		height: calc(100dvh - var(--bar) - var(--strip));
		padding: 0.75rem 1rem 1rem var(--side);
		overflow-y: auto;
		border-right: 1px solid var(--border);
		scrollbar-width: thin;
	}
	.back {
		display: none;
	}
	@media (max-width: 1000px) {
		.meanings {
			grid-template-columns: 230px minmax(0, 1fr);
		}
	}
	@media (max-width: 760px) {
		.meanings {
			display: block;
		}
		.list {
			position: static;
			height: auto;
			padding-right: var(--side);
			overflow: visible;
			border: 0;
			line-height: 34px;
		}
		.inside .page-strip,
		.inside .list,
		.meanings:not(.inside) .sheet {
			display: none;
		}
		.back {
			display: block;
			padding: 0.5rem var(--side) 0;
			color: var(--muted);
		}
	}
</style>
