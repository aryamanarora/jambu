<script lang="ts">
	// Every word, or every word from one source, as a table with a field for each part of an entry, and a
	// map of the languages that the found words are from.
	import type { Snippet } from 'svelte';
	import { base } from '$app/paths';
	import { LINKS, type WordOrder, type WordSearch } from '$lib/wordSearch';
	import type { WordsView } from '$lib/wordsView.svelte';
	import FieldSearch from './FieldSearch.svelte';
	import ListAndMap from './ListAndMap.svelte';
	import QueryError from './QueryError.svelte';
	import SortedBy from './SortedBy.svelte';
	import WordTable from './WordTable.svelte';
	import WordsMap from './WordsMap.svelte';

	let {
		view,
		onfind,
		title,
		about: explanation
	}: {
		view: WordsView;
		onfind: (search: WordSearch) => void;
		title: Snippet;
		/** what else is said about these words */
		about?: Snippet;
	} = $props();

	$effect(() => {
		const shown = view;
		return () => shown.close();
	});

	const number = (n: number) => n.toLocaleString('en');
	const orders = $derived<[WordOrder, string][]>([
		['origin', 'old word'],
		['word', 'word'],
		...(view.only ? [] : [['language', 'language'] as [WordOrder, string]])
	]);
	const { answer, waiting } = $derived(view);
	/** the languages of a source */
	const spoken = $derived(view.only ? ` of ${view.only.name}` : view.page.languages ? ` in ${view.page.languages.length} languages` : '');
	const total = $derived(`${number(view.page.total)} ${view.page.total === 1 ? 'word' : 'words'}`);
	const left = $derived(answer ? answer.count - answer.rows.length : 0);
</script>

{#snippet map()}<WordsMap {view} {onfind} />{/snippet}

<ListAndMap map={view.only && view.page.placeless ? undefined : map}>
	{#snippet search()}
		<FieldSearch
			label="Search the words"
			bind:values={() => view.search, onfind}
			fields={[
				...(view.search.any ? [{ key: 'any' as const, label: 'Anywhere' }] : []),
				{ key: 'word', label: 'Word', hint: 'gaanv' },
				{ key: 'meaning', label: 'Meaning', hint: 'village' },
				...(view.only ? [] : [{ key: 'language' as const, label: 'Language', hint: 'Khowar, or Dardic' }]),
				{ key: 'from', label: 'Comes from', hint: 'grāma', more: true },
				{
					key: 'kind',
					label: 'Link to an older word',
					choices: [{ value: '', text: 'Any' }, ...Object.entries(LINKS).map(([value, text]) => ({ value, text }))],
					more: true
				},
				{ key: 'note', label: 'Label or note', hint: 'archaic', more: true },
				...(view.page.of ? [] : [{ key: 'source' as const, label: 'Source', hint: 'Turner', more: true }])
			]}
		/>
	{/snippet}
	{#snippet head()}
		{@render title()}
		<p class="muted" aria-live="polite">
			{view.searching && answer ? `${number(answer.count)} of ${total}` : `${total}${spoken}`}
		</p>
	{/snippet}
	{#snippet about()}
		{@render explanation?.()}
		{#if answer?.meaning && view.search.meaning}
			<p><a href="{base}/concepts/{answer.meaning.id}">{answer.meaning.name}</a> has a page of its own, with a map of its words.</p>
		{/if}
		<SortedBy {orders} order={view.order} onchoose={(order) => view.sort(order)} />
	{/snippet}

	{#if view.failure}
		<QueryError error={view.failure} />
	{:else if answer}
		<div class:waiting>
			<WordTable words={answer.rows} families={view.order === 'origin'} search={view.search} of={view.page.of} alike={!!view.only} />
			{#if left > 0}
				<button disabled={view.growing || waiting} onclick={() => view.more()}
					>Show {number(Math.min(100, left))} more {left === 1 ? 'word' : 'words'}</button
				>
			{:else if !answer.count}
				<p class="muted">No such word.</p>
			{/if}
		</div>
	{:else}
		<p class="muted first" aria-busy="true">Fetching the words…</p>
	{/if}
</ListAndMap>

<style>
	p {
		margin: 0;
	}
	.waiting {
		opacity: 0.5;
	}
	.first {
		min-height: 60dvh;
	}
	button {
		margin-top: 0.8rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		line-height: 32px;
		cursor: pointer;
	}
	button:disabled {
		opacity: 0.5;
	}
</style>
