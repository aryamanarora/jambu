<script lang="ts">
	// All headwords, with a field for each part of an entry. Beside the list, a map shows where the word
	// lives on that is pointed at.
	import { base } from '$app/paths';
	import { addressedSearch } from '$lib/addressedSearch.svelte';
	import FieldSearch from '$lib/components/FieldSearch.svelte';
	import HeadwordMap from '$lib/components/HeadwordMap.svelte';
	import ListAndMap from '$lib/components/ListAndMap.svelte';
	import QueryError from '$lib/components/QueryError.svelte';
	import SortedBy from '$lib/components/SortedBy.svelte';
	import WordColumns from '$lib/components/WordColumns.svelte';
	import { EARLIEST, NO_OLD_FORM, OLD_INDO_ARYAN, type Headword, type HeadwordOrder } from '$lib/headwords';
	import { HeadwordView, KINDS } from '$lib/headwordView.svelte';
	import { fieldsQuery } from '$lib/urlParams';

	let { data } = $props();

	const view = $derived(new HeadwordView(data));
	$effect(() => void view.load());
	const { find, snapshot: kept } = addressedSearch(() => view);
	export const snapshot = kept;

	/** the page of all words, with what of the search also fits there */
	const allWords = $derived.by(() => {
		const { word, meaning, descendant, in: place, language } = view.search;
		return `${base}/reflexes${fieldsQuery({ word: descendant || word, meaning, language: place || (view.languages.get(language)?.[1] ?? '') })}`;
	});

	const number = (n: number) => n.toLocaleString('en');
	const any = { value: '', text: 'Any' };
	const ORDERS: [HeadwordOrder, string][] = [
		['languages', 'number of languages'],
		['word', 'word'],
		['meaning', 'meaning'],
		['age', 'age']
	];
	/** what the list goes by */
	const key = $derived(
		{
			languages: ({ count }: Headword) => String(count),
			word: ({ word }: Headword) => word,
			meaning: ({ gloss }: Headword) => (gloss.length > 30 ? `${gloss.slice(0, 30).trimEnd()}…` : gloss),
			age: ({ earliest }: Headword) => EARLIEST[earliest]
		}[view.order]
	);
	function guide(first: Headword, last: Headword): string {
		const keys = [...new Set([key(first), key(last)])];
		return view.order === 'languages' ? `in ${keys.join(' to ')} ${keys[0] === '1' ? 'language' : 'languages'}` : keys.join(' – ');
	}
</script>

<svelte:head>
	<title>Words — Jambu</title>
	<meta
		name="description"
		content="The {number(data.total)} headwords of the Jambu etymological dictionary of South Asian languages, with the languages in which each lives on."
	/>
</svelte:head>

{#snippet line(word: Headword)}
	{@const { id, name } = data.languages[word.language]}
	{@const later = view.laterOf(word)}
	<!-- svelte-ignore a11y_no_static_element_interactions (it only shows the word on the map, as the link does) -->
	<div class="line" class:pointed={view.pointed === word} onpointerenter={(event) => event.pointerType === 'mouse' && (view.pointed = word)}>
		<a class="word" href="{base}/entries/{word.id}" onfocus={() => (view.pointed = word)}
			><span class="word-text">{word.word || '…'}</span><span class="gloss">{word.guessed && word.gloss ? `(${word.gloss})` : word.gloss}</span></a
		>
		{#if later}
			<span class="side"><span class="word-text">{later.word}</span> {later.language}</span>
		{:else if (id !== OLD_INDO_ARYAN || word.earliest === NO_OLD_FORM) && !view.search.language}
			<span class="side">{name}</span>
		{/if}
		<span class="n">{word.count || ''}</span>
	</div>
{/snippet}

<ListAndMap>
	{#snippet search()}
		<FieldSearch
			label="Search the headwords"
			bind:values={() => view.search, find}
			fields={[
				{ key: 'word', label: 'Headword', hint: 'grāma' },
				{ key: 'meaning', label: 'Meaning', hint: 'village' },
				{ key: 'descendant', label: 'Descendant', hint: 'gaanv, in any language' },
				{ key: 'in', label: 'Lives on in', hint: 'Khowar, or Dardic', more: true },
				{ key: 'language', label: 'Language', choices: [any, ...data.languages.map(({ id, name }) => ({ value: id, text: name }))], more: true },
				{ key: 'earliest', label: 'Earliest text', choices: [any, ...EARLIEST.map((text) => ({ value: text, text }))], more: true },
				{ key: 'kind', label: 'Kind', choices: [any, ...Object.entries(KINDS).map(([value, { name }]) => ({ value, text: name }))], more: true }
			]}
		/>
	{/snippet}
	{#snippet head()}
		<h1>Words</h1>
		<p class="muted">
			{view.searching && (view.found.length || !view.waiting) ? `${number(view.found.length)} of ` : ''}{number(data.total)} headwords
			<a href={allWords}>{view.searching ? 'Search all words' : 'All words'}</a>
		</p>
	{/snippet}
	{#snippet about()}
		<p class="muted">
			The number says in how many languages a word lives on. A meaning in brackets is that of its descendants.{#if !view.search.language}{' '}Words
				without a language are Old Indo-Aryan.{/if}
		</p>
		<SortedBy orders={ORDERS} order={view.order} onchoose={(order) => Object.assign(view, { order, letter: '', blocks: 1 })} />
	{/snippet}

	{#if view.failure}
		<QueryError error={view.failure} />
	{:else if view.waiting && !view.found.length}
		<p class="muted waiting" aria-busy="true">Searching…</p>
	{:else}
		<div class:waiting={view.waiting} onpointerleave={() => (view.pointed = null)} role="presentation">
			<WordColumns
				list={view}
				{line}
				size={60}
				narrowest={320}
				guide={view.closest ? undefined : guide}
				guideIsWord={view.order === 'word'}
			/>
		</div>
	{/if}

	{#snippet map()}<HeadwordMap {view} onfind={find} />{/snippet}
</ListAndMap>

<style>
	p {
		margin: 0;
	}
	p a {
		margin-left: 0.6rem;
	}
	.waiting {
		min-height: 60dvh;
		opacity: 0.6;
	}
	.n {
		min-width: 1.7rem;
		color: var(--muted);
		font-variant-numeric: lining-nums tabular-nums;
		text-align: right;
	}
	.line.pointed .n {
		color: var(--accent);
	}
</style>
