<script lang="ts">
	// What Jambu knows about one word, for the lists in small windows: how it is written and said, what
	// it means, where it comes from and who recorded it.
	import { base } from '$app/paths';
	import { md, safe } from '$lib/render';
	import type { Lemma } from '$lib/types';
	import FormWord from './FormWord.svelte';
	import ReferenceLink from './ReferenceLink.svelte';
	import Tags from './Tags.svelte';

	let {
		word,
		titled = false
	}: {
		word: Lemma;
		/** the word itself is the title of the window */
		titled?: boolean;
	} = $props();
	const origin = $derived(word.origin_lemma);
	const RELATIONS: Record<string, string> = { borrowed: 'borrowed from', variant: 'a form of' };
</script>

<li>
	{#if !titled}<a class="lemma" href="{base}/entries/{word.id}"><FormWord word={word.word} references={word.references} /></a>{/if}
	{#if word.native}<span class="muted">{word.native}</span>{/if}
	{#if word.phonemic}<span class="phon muted">/{word.phonemic}/</span>{/if}
	{#if word.gloss}<span>{@html safe(word.gloss)}</span>{/if}
	<Tags tags={word.tags} />
	{#if word.notes}<div class="markdown notes">{@html md(word.notes)}</div>{/if}
	{#if origin?.word}
		<div>
			<span class="muted">{RELATIONS[word.relation ?? ''] ?? 'from'}</span>
			<a class="eref" data-eref={origin.id} href="{base}/entries/{origin.id}"><FormWord word={origin.word} /></a>{#if origin.gloss}{' '}<span
					class="muted">‘{@html safe(origin.gloss)}’</span
				>{/if}
		</div>
	{:else if word.built}
		<div class="muted">built from other words</div>
	{/if}
	<div class="muted">
		{#each word.references ?? [] as reference, i (reference.id)}{i ? ', ' : ''}<ReferenceLink {reference} />{#if reference.locator}{' '}{reference.locator}{/if}{/each}
	</div>
</li>

<style>
	.notes {
		color: var(--muted);
		font-size: 0.95rem;
	}
</style>
