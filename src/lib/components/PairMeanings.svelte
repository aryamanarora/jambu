<script lang="ts">
	// What the two languages call the same things, side by side, with the old word that both words come
	// from, if they do.
	import { base } from '$app/paths';
	import type { Meant, MeantOrder } from '$lib/pair';
	import type { PairView } from '$lib/pairView.svelte';
	import SortedBy from './SortedBy.svelte';
	import WordColumns from './WordColumns.svelte';

	let { view }: { view: PairView } = $props();
	const names = $derived(view.languages.map(([, name]) => name));
	const list = $derived(view.meanings);
	const number = (n: number) => n.toLocaleString('en');

	const ORDERS: [MeantOrder, string][] = [
		['common', 'how common'],
		['topic', 'topic'],
		['meaning', 'meaning']
	];
	const guide = (first: Meant, last: Meant) =>
		view.meantOrder === 'meaning' ? `${first.name} – ${last.name}` : first.topic === last.topic ? first.topic : `${first.topic} – ${last.topic}`;
	function choose(order: MeantOrder) {
		view.meantOrder = order;
		list.top();
	}
</script>

{#snippet line({ id, name, words, same, guessed }: Meant)}
	<div class="line">
		<a class="word" href="{base}/concepts/{id}" title={name}>
			<span class="name">{name}</span>
			{#each words as { word, loan }, side (side)}<span class="word-text">{loan ? '← ' : ''}{word}</span>{/each}
		</a>
		{#if same && words[0].old}
			<a class="side word-text" class:guessed href="{base}/entries/{words[0].old.id}">{words[0].old.word}{guessed ? ' ?' : ''}</a>
		{:else}
			<span class="side">{same === null ? '?' : ''}</span>
		{/if}
	</div>
{/snippet}

<section class="map-below" id="meanings">
	<header>
		<h2>{view.searching ? `${number(list.found.length)} of ${number(view.meant.length)} meanings` : 'Their words for the same meanings'}</h2>
		{#if view.searching}<a href={view.link()}>Show the whole page</a>{/if}
		<SortedBy orders={ORDERS} order={view.meantOrder} onchoose={choose} />
		<p class="muted">
			The meaning, the word in {names[0]}, the one in {names[1]}, and the old word if both come from the same one; ? where that is a guess or
			not known. Choose a meaning for its map.
		</p>
	</header>
	<WordColumns
		{list}
		{line}
		guide={view.meantOrder === 'common' ? undefined : guide}
		guideIsWord={false}
		narrowest={380}
		noun="meaning"
		parts={view.meantOrder === 'topic' ? 'Topic' : undefined}
	/>
</section>

<style>
	section :global(.line .word) {
		display: grid;
		grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1fr);
		gap: 0 0.7rem;
	}
	section :global(.line .word .word-text) {
		max-width: none;
	}
	section :global(.line .side) {
		flex: 0 0 22%;
		max-width: none;
	}
	section :global(.line a.side:not(.guessed)) {
		color: var(--accent);
	}
	header p {
		flex-basis: 100%;
	}
	.name {
		overflow: hidden;
		color: var(--muted);
		text-overflow: ellipsis;
	}
	.word:hover .name {
		color: var(--accent);
	}
</style>
