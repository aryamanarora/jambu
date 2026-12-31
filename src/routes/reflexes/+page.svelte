<script lang="ts">
	// All words, with a field for each part of an entry.
	import { addressedSearch } from '$lib/addressedSearch.svelte';
	import AllWords from '$lib/components/AllWords.svelte';
	import { WordsView } from '$lib/wordsView.svelte';

	let { data } = $props();

	const view = $derived(new WordsView(data));
	$effect(() => void view.load());
	const { find, snapshot: kept } = addressedSearch(() => view);
	export const snapshot = kept;
</script>

<svelte:head>
	<title>All words — Jambu</title>
	<meta
		name="description"
		content="Search the {data.total.toLocaleString('en')} words of the Jambu etymological dictionary of South Asian languages by spelling, meaning, language, origin and source."
	/>
</svelte:head>

<AllWords {view} onfind={find}>
	{#snippet title()}<h1>All words</h1>{/snippet}
</AllWords>
