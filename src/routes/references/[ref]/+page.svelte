<script lang="ts">
	// One source: what it is, and its words, with the search and the map that all words have.
	import { addressedSearch } from '$lib/addressedSearch.svelte';
	import AllWords from '$lib/components/AllWords.svelte';
	import SourceRecord from '$lib/components/SourceRecord.svelte';
	import { WordsView } from '$lib/wordsView.svelte';

	let { data } = $props();

	const view = $derived(new WordsView(data));
	$effect(() => void view.load());
	const { find, snapshot: kept } = addressedSearch(() => view);
	export const snapshot = kept;
</script>

<svelte:head>
	<title>{data.name} — Jambu</title>
	<meta
		name="description"
		content={data.total
			? `The ${data.total.toLocaleString('en')} words from ${data.name} in the Jambu etymological dictionary of South Asian languages.`
			: `${data.name}, a source of the Jambu etymological dictionary of South Asian languages.`}
	/>
</svelte:head>

{#if data.total}
	<AllWords {view} onfind={find}>
		{#snippet title()}<h1>{data.name}</h1>{/snippet}
		{#snippet about()}<SourceRecord page={data} />{/snippet}
	</AllWords>
{:else}
	<article>
		<h1>{data.name}</h1>
		<SourceRecord page={data} />
	</article>
{/if}

<style>
	article {
		max-width: 60rem;
		padding: 0.9rem var(--side) 4rem;
	}
	h1 {
		margin: 0;
	}
</style>
