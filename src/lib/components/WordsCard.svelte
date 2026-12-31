<script lang="ts">
	// All the words that one language has for a meaning, with what the map leaves out: their glosses,
	// where each comes from and who recorded it.
	import { base } from '$app/paths';
	import type { MeaningLanguage } from '$lib/meaning';
	import { getWordsForMeaning } from '$lib/query';
	import type { Lemma } from '$lib/types';
	import Card from './Card.svelte';
	import QueryError from './QueryError.svelte';
	import WordRecord from './WordRecord.svelte';

	let {
		meaning,
		name,
		language,
		first,
		anchor,
		onclose
	}: {
		meaning: number;
		name: string;
		language: MeaningLanguage;
		/** the words that the page shows, which open the list in this order */
		first: string[];
		anchor: HTMLElement;
		onclose: () => void;
	} = $props();

	const words = $derived(
		getWordsForMeaning(meaning, language.id).then((list) => {
			const place = ({ word }: Lemma) => (first.includes(word) ? first.indexOf(word) : first.length);
			return list.sort((a, b) => place(a) - place(b));
		})
	);
</script>

<Card label="Words for ‘{name}’ in {language.name}" {anchor} {onclose}>
	{#snippet title()}<a href="{base}/languages/{language.id}">{language.name}</a>{/snippet}
	{#await words}
		<p class="muted">Fetching its words…</p>
	{:then list}
		<ul>
			{#each list as word (word.id)}<WordRecord {word} />{/each}
		</ul>
	{:catch error}
		<QueryError {error} />
	{/await}
</Card>

<style>
	p {
		margin: 0;
	}
</style>
