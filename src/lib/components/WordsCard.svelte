<script lang="ts">
	// All the words that one language has for a meaning, with what the map leaves out: their glosses,
	// where each comes from and who recorded it.
	import { base } from '$app/paths';
	import { floatingPanel } from '$lib/floatingPanel';
	import type { MeaningLanguage } from '$lib/meaning';
	import { getWordsForMeaning } from '$lib/query';
	import { safe } from '$lib/render';
	import type { Lemma } from '$lib/types';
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
		/** the card opens beside this element */
		anchor: HTMLElement;
		onclose: () => void;
	} = $props();

	let card: HTMLElement;
	const words = $derived(
		getWordsForMeaning(meaning, language.id).then((list) => {
			const place = ({ word }: Lemma) => (first.includes(word) ? first.indexOf(word) : first.length);
			return list.sort((a, b) => place(a) - place(b));
		})
	);

	$effect(() => {
		const before = document.activeElement as HTMLElement | null;
		card.focus({ preventScroll: true });
		return () => before?.focus?.({ preventScroll: true });
	});
	function onpointerdown(event: PointerEvent) {
		if (!card.contains(event.target as Node)) onclose();
	}
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && onclose()} {onpointerdown} />

<div
	class="words-card"
	bind:this={card}
	use:floatingPanel={anchor}
	role="dialog"
	aria-label="Words for ‘{name}’ in {language.name}"
	tabindex="-1"
>
	<div class="head">
		<a href="{base}/languages/{language.id}">{language.name}</a>
		<button type="button" aria-label="Close" onclick={onclose}>×</button>
	</div>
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
</div>

<style>
	.words-card {
		position: fixed;
		z-index: 1100;
		width: 25rem;
		max-width: calc(100vw - 1rem);
		max-height: 25rem;
		padding: 0.6rem 1rem 0.8rem;
		overflow-y: auto;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		outline: 0;
		background: var(--paper);
		box-shadow: var(--shadow-md);
	}
	.head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		font-size: 1.1rem;
		font-weight: 600;
	}
	.head a {
		color: var(--ink);
	}
	.head a:hover {
		color: var(--accent);
	}
	button {
		margin: -0.4rem -0.6rem -0.4rem 0;
		padding: 0 0.6rem;
		border: 0;
		background: none;
		color: var(--muted);
		font: inherit;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 2.2rem;
		cursor: pointer;
	}
	p {
		margin: 0;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		padding: 0.35rem 0;
	}
	.lemma {
		margin-right: 0.35rem;
		font-size: 1.1rem;
	}
	@media (max-width: 760px) {
		/* on a phone it comes up from below, whatever was tapped */
		.words-card {
			inset: auto 0 0 !important;
			width: auto;
			max-width: none;
			max-height: 62dvh !important;
			padding: 0.8rem var(--side) 1.2rem;
			overflow-y: auto !important;
			border-width: 1px 0 0;
			border-radius: 0;
		}
	}
</style>
