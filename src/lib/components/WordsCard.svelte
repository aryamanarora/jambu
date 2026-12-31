<script lang="ts">
	// All the words that one language has for a meaning, with what the map leaves out: their glosses,
	// where each comes from and who recorded it.
	import { base } from '$app/paths';
	import type { MeaningLanguage } from '$lib/meaning';
	import { getWordsForMeaning } from '$lib/query';
	import { safe } from '$lib/render';
	import type { Lemma } from '$lib/types';
	import Card from './Card.svelte';
	import FormWord from './FormWord.svelte';
	import QueryError from './QueryError.svelte';
	import ReferenceLink from './ReferenceLink.svelte';
	import Tags from './Tags.svelte';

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
			{#each list as word (word.id)}
				<li>
					<a class="lemma" href="{base}/entries/{word.id}"><FormWord word={word.word} references={word.references} /></a>
					{#if word.gloss}<span>{@html safe(word.gloss)}</span>{/if}
					<Tags tags={word.tags} />
					<div class="muted">
						{#if word.origin_lemma?.word}{word.relation === 'borrowed' ? 'borrowed from' : 'from'}
							<a class="eref" data-eref={word.origin_lemma.id} href="{base}/entries/{word.origin_lemma.id}"
								><FormWord word={word.origin_lemma.word} /></a
							>,
						{/if}
						{#each word.references ?? [] as reference, i (reference.id)}{i ? ', ' : ''}<ReferenceLink {reference} />{/each}
					</div>
				</li>
			{/each}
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
