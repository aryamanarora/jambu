<script lang="ts">
	// The words that both languages have from the same old one, inherited or borrowed, one row for each
	// old word.
	import { base } from '$app/paths';
	import type { LexiconWord } from '$lib/language';
	import { sensesOf, type Shared, type SharedOrder } from '$lib/pair';
	import type { PairView } from '$lib/pairView.svelte';
	import { getWordsByRow } from '$lib/query';
	import type { Lemma } from '$lib/types';
	import Card from './Card.svelte';
	import QueryError from './QueryError.svelte';
	import SortedBy from './SortedBy.svelte';
	import WordColumns from './WordColumns.svelte';
	import WordRecord from './WordRecord.svelte';

	let { view, old }: { view: PairView; old: string } = $props();
	const names = $derived(view.languages.map(([, name]) => name));
	const list = $derived(view.words);
	const number = (n: number) => n.toLocaleString('en');

	const orders = $derived<[SharedOrder, string][]>([
		['old', view.direct ? 'word' : 'old word'],
		['common', 'how common'],
		['meaning', 'meaning']
	]);
	const cut = (text: string, most: number) => (text.length > most ? `${text.slice(0, most).trimEnd()}…` : text);
	const key = ({ old, meaning }: Shared) => (view.sharedOrder === 'meaning' ? cut(meaning, 30) : old.word || old.language);
	const guide = (first: Shared, last: Shared) => `${key(first)} – ${key(last)}`;
	function choose(order: SharedOrder) {
		view.sharedOrder = order;
		list.top();
	}

	/** What the two words mean: once, if their glosses have something in common. */
	function glosses([a, b]: LexiconWord[]): string[] {
		if (!a.gloss || !b.gloss) return [a.gloss || b.gloss].filter(Boolean);
		const senses = sensesOf(b.gloss);
		if (![...sensesOf(a.gloss)].some((sense) => senses.has(sense))) return [a.gloss, b.gloss];
		return [a.gloss.length > b.gloss.length ? b.gloss : a.gloss];
	}

	const MOST = 8;
	let open = $state.raw<{ row: Shared; words: Promise<Lemma[][]>; anchor: HTMLElement } | null>(null);
	const show = (row: Shared, anchor: HTMLElement) =>
		(open = { row, words: Promise.all(row.words.map((words) => getWordsByRow(words.slice(0, MOST).map(({ rid }) => rid)))), anchor });
</script>

{#snippet line(row: Shared)}
	{@const two = row.words.map((words) => view.first(words))}
	{@const meant = glosses(two)}
	<div class="line">
		<button class="word" class:direct={view.direct} onclick={(event) => show(row, event.currentTarget)}>
			{#if !view.direct}
				<span class="old word-text"
					>{row.old.word}{#if row.old.language !== old}{' '}<span class="language">{row.old.language}</span>{/if}</span
				>
			{/if}
			{#each two as { word, loan }, side (side)}<span class="word-text">{loan ? '← ' : ''}{word || '…'}</span>{/each}
			<span class="meant" class:two={meant.length > 1}
				>{#each meant as gloss, i (i)}{#if i}<span class="muted">:</span>{/if}<span class="gloss">‘{gloss}’</span>{/each}</span
			>
		</button>
	</div>
{/snippet}

<section class="map-below" id="shared">
	<header>
		<h2>{view.searching ? `${number(list.found.length)} of ${number(view.shared.length)} words of the same origin` : 'Words of the same origin'}</h2>
		{#if view.chosen}
			{@const { law, has } = view.chosen}
			{@const { lawHref, compared } = view.laws!}
			<p>on which a law of {has[0] && has[1] ? 'both' : names[has[0] ? 0 : 1]} can be seen: <a href={lawHref(compared!.ids[has[0] ? 0 : 1], law.id)}>{law.name}</a></p>
		{/if}
		{#if view.searching && !view.meanings.found.length}<a href={view.link()}>Show the whole page</a>{/if}
		<SortedBy {orders} order={view.sharedOrder} onchoose={choose} />
		<p class="muted note">
			{#if view.direct}The word in {names[0]}, the one in {names[1]}{:else}The old word, {old} if no other language is named, the word in {names[0]},
				the one in {names[1]}{/if} and the meaning: two where the glosses have nothing in common. Choose a row for its sources.
		</p>
	</header>
	<WordColumns
		{list}
		{line}
		guide={view.closestWords || view.sharedOrder === 'common' ? undefined : guide}
		guideIsWord={view.sharedOrder !== 'meaning'}
		narrowest={560}
	/>
</section>

{#if open}
	{@const { row, words, anchor } = open}
	{#key open}
		<Card label={row.old.word || row.old.language} {anchor} onclose={() => (open = null)}>
			{#snippet title()}
				<span
					><a class="word-text" href="{base}/entries/{row.old.id}">{row.old.word || '…'}</a>
					<span class="language">{row.old.language}</span></span
				>
			{/snippet}
			{#await words}
				<p class="muted">Fetching what is known about it…</p>
			{:then lists}
				{#each lists as list, side (side)}
					<h3>{names[side]}</h3>
					<ul>
						{#each list as word (word.id)}<WordRecord {word} />{/each}
					</ul>
					{#if row.words[side].length > MOST}
						<a href="{base}/entries/{row.old.id}">{number(row.words[side].length - MOST)} more of {names[side]}</a>
					{/if}
				{/each}
			{:catch error}
				<QueryError {error} />
			{/await}
		</Card>
	{/key}
{/if}

<style>
	section :global(.line .word) {
		display: grid;
		grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 2.1fr);
		gap: 0 0.7rem;
	}
	section :global(.line .word.direct) {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 2fr);
	}
	section :global(.line .word .word-text) {
		max-width: none;
	}
	.note {
		flex-basis: 100%;
	}
	.old {
		color: var(--muted);
	}
	.language {
		color: var(--muted);
		font-family: var(--font-text);
		font-size: 0.93rem;
		font-weight: 400;
	}
	.meant {
		display: grid;
		gap: 0.35rem;
		min-width: 0;
	}
	.meant.two {
		grid-template-columns: fit-content(47%) auto minmax(0, 1fr);
	}
	/* a phone has no room for all of it in one line */
	@media (max-width: 760px) {
		section :global(.block .line) {
			height: 50px;
			line-height: 24px;
		}
		section :global(.line .word),
		section :global(.line .word.direct) {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		section :global(.line .word.direct) {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.meant {
			grid-column: 1 / -1;
		}
	}
	h3 {
		margin: 0.5rem 0 0;
		color: var(--accent);
		font-size: 1rem;
		font-weight: 400;
	}
</style>
