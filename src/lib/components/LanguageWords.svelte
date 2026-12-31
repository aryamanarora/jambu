<script lang="ts">
	// All words of a language as in a dictionary, in columns: the word, its meaning, and the older word
	// that it comes from. Each block has its first and last word above it, like a page of a dictionary.
	import { tick } from 'svelte';
	import { base } from '$app/paths';
	import type { LexiconWord, Order, Placed, Row } from '$lib/language';
	import type { LanguageView } from '$lib/languageView.svelte';
	import { getWordsByRow } from '$lib/query';
	import type { Lemma } from '$lib/types';
	import Card from './Card.svelte';
	import QueryError from './QueryError.svelte';
	import WordRecord from './WordRecord.svelte';

	let { view }: { view: LanguageView } = $props();
	const { kinds, language } = $derived(view.page);

	const NARROWEST = 290; // a column
	const GAP = 36;
	const LINES = 30; // a block is as high as a window
	let width = $state(0);
	const columns = $derived(Math.max(1, Math.floor((width + GAP) / (NARROWEST + GAP))));
	const size = $derived(Math.max(2, columns) * LINES);
	const MORE = 3;
	const blocks = $derived(
		Array.from({ length: Math.min(view.blocks, Math.ceil(view.listed.length / size)) }, (_, i) => view.listed.slice(i * size, (i + 1) * size))
	);
	const left = $derived(Math.max(0, view.listed.length - blocks.length * size));

	const loans = $derived(kinds.some(({ loan }) => loan));
	const ORDERS: [Order, string][] = [
		['word', 'word'],
		['meaning', 'meaning'],
		['older', 'old word']
	];
	const count = (n: number, one: string) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;

	/** what the list goes by, for the words above a block */
	function guide({ row }: Placed): string {
		if (view.order === 'word') return row.word;
		if (view.order === 'meaning') return row.gloss.length > 30 ? `${row.gloss.slice(0, 30).trimEnd()}…` : row.gloss;
		const { older } = row.words[0];
		return older ? older.word || older.language : '';
	}
	/** what stands at the right: the older word, or else the language that gave it or how many have it now */
	const source = ({ older, heirs }: LexiconWord): string =>
		older ? older.word || older.language : heirs > 1 ? `in ${heirs} languages` : '';

	const change = $derived(view.change);
	const old = $derived(view.lexicon?.old?.name ?? '');

	let open = $state.raw<{ row: Row; words: Promise<Lemma[]>; anchor: HTMLElement } | null>(null);
	const show = (row: Row, anchor: HTMLElement) => (open = { row, words: getWordsByRow(row.words.map(({ rid }) => rid)), anchor });

	let letters = $state<HTMLElement>();
	async function choose(letter: string) {
		view.letter = letter;
		view.blocks = 1;
		// the list may have become shorter than what was above it
		await tick();
		if (letters && letters.getBoundingClientRect().top < 0) letters.scrollIntoView();
	}
</script>

<section class="map-below" id="lexicon">
	<header>
		<h2>{view.searching && view.lexicon ? `${view.count.toLocaleString('en')} of ${count(view.total, 'word')}` : 'Words'}</h2>
		{#if change}
			<p>
				in which {old} <span class="word-text">{change.at ? '-' : ''}{change.sound}{change.at < 2 ? '-' : ''}</span>
				{#if change.now}became <span class="word-text">{change.now}</span>{:else}was lost{/if}
			</p>
		{/if}
		{#if view.searching}<a href={view.link()}>Show the whole page of {language.name}</a>{/if}
		<p class="muted">Choose a word for its sources.{#if loans}{' '}<span class="mark">←</span> marks a loan.{/if}</p>
		{#if view.told}
			<p class="order" role="group" aria-label="Sort the words">
				<span class="muted">Sorted by</span>
				{#each ORDERS as [order, name] (order)}
					<button
						aria-pressed={view.order === order}
						onclick={() => {
							view.order = order;
							choose('');
						}}>{name}</button
					>
				{/each}
			</p>
		{/if}
	</header>

	{#if view.failure}
		<QueryError error={view.failure} />
	{:else if !view.lexicon}
		<p class="muted waiting" aria-busy="true">Fetching the words…</p>
	{:else}
		{#if view.letters.length > 1 && view.found.length > size}
			<p class="letters" role="group" aria-label="First letter" bind:this={letters}>
				<button aria-pressed={!view.letters.includes(view.letter)} onclick={() => choose('')}>All</button>
				{#each view.letters as letter (letter)}
					<button aria-pressed={view.letter === letter} onclick={() => choose(letter)}>{letter}</button>
				{/each}
			</p>
		{/if}
		<div bind:clientWidth={width}>
			{#if width}
				{#each blocks as block, i (i)}
					{#if view.listed.length > size && !view.closest}
						<p class="guide">
							<span class:word-text={view.order !== 'meaning'}>{guide(block[0])}</span> – <span class:word-text={view.order !== 'meaning'}
								>{guide(block.at(-1)!)}</span
							>
						</p>
					{/if}
					<div class="block" style:columns>
						{#each block as { row } (row)}
							{@const [first] = row.words}
							<div class="line">
								{#if kinds[first.kind].loan}<span class="mark" title="a loan">←</span>{/if}
								<button onclick={(event) => show(row, event.currentTarget)}
									><span class="word-text">{row.word || '…'}</span>{#if row.native}<span class="native">{row.native}</span>{/if}<span class="gloss"
										>{row.gloss}</span
									></button
								>
								{#if first.older?.id}
									<a class="source word-text" href="{base}/entries/{first.older.id}">{source(first)}</a>
								{:else if source(first)}
									<span class="source">{source(first)}</span>
								{/if}
							</div>
						{/each}
					</div>
				{/each}
			{/if}
		</div>
		{#if left}
			<button class="more" onclick={() => (view.blocks += MORE)}>Show {count(Math.min(left, MORE * size), 'more word')}</button>
		{/if}
		{#if !view.found.length}<p class="muted">No such word.</p>{/if}
	{/if}
</section>

{#if open}
	{@const { row, words, anchor } = open}
	{#key open}
		<Card label={row.word} {anchor} onclose={() => (open = null)}>
			{#snippet title()}
				{#await words}
					<span class="word-text">{row.word}</span>
				{:then list}
					{#if list.length === 1}<a class="word-text" href="{base}/entries/{list[0].id}">{row.word}</a>{:else}<span class="word-text">{row.word}</span>{/if}
				{:catch}
					<span class="word-text">{row.word}</span>
				{/await}
			{/snippet}
			{#await words}
				<p class="muted">Fetching what is known about it…</p>
			{:then list}
				<ul>
					{#each list as word (word.id)}<WordRecord {word} titled={list.length === 1} />{/each}
				</ul>
			{:catch error}
				<QueryError {error} />
			{/await}
		</Card>
	{/key}
{/if}

<style>
	p {
		margin: 0;
	}
	.waiting {
		min-height: 60dvh;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	header .order {
		margin-left: auto;
	}
	.order button,
	.letters button {
		color: var(--muted);
	}
	.order button {
		margin-left: 0.5rem;
	}
	.order button:hover,
	.letters button:hover,
	.order [aria-pressed='true'],
	.letters [aria-pressed='true'] {
		color: var(--accent);
	}
	.letters {
		display: flex;
		flex-wrap: wrap;
		margin-bottom: 0.4rem;
		margin-left: -0.45rem;
		scroll-margin-top: calc(var(--bar) + var(--strip) + 0.5rem);
	}
	.letters button {
		min-width: 1.75rem;
		padding: 0 0.45rem;
		line-height: 28px;
	}
	.guide {
		margin-top: 0.8rem;
		padding-top: 0.35rem;
		border-top: 1px solid var(--border);
		color: var(--muted);
		line-height: 24px;
	}
	.block {
		column-gap: 36px;
	}
	.line {
		position: relative;
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
		height: 23px;
		line-height: 23px;
		break-inside: avoid;
	}
	.mark {
		color: var(--muted);
	}
	.line .mark {
		position: absolute;
		left: -17px;
	}
	.line button {
		display: flex;
		flex: 1;
		align-items: baseline;
		gap: 0.5rem;
		min-width: 0;
		color: var(--ink);
		text-align: left;
		white-space: nowrap;
	}
	.line button:hover .word-text {
		color: var(--accent);
	}
	.line .word-text,
	.native,
	.gloss,
	.source {
		min-width: 0;
		text-overflow: ellipsis;
		white-space: nowrap;
		/* the marks above a letter are higher than the line */
		overflow-x: clip;
	}
	.native,
	.gloss,
	.source {
		color: var(--muted);
	}
	/* a meaning is cut short before a word is */
	.line button .word-text {
		flex-shrink: 0;
		max-width: calc(100% - 3rem);
	}
	.native {
		flex-shrink: 0;
		max-width: 6.5rem;
	}
	.source {
		max-width: 45%;
	}
	a.source:hover {
		color: var(--accent);
	}
	.more {
		margin-top: 0.8rem;
		line-height: 32px;
	}
	@media (max-width: 760px) {
		header .order {
			margin-left: 0;
		}
		.line {
			height: 32px;
			line-height: 32px;
		}
		.letters button {
			min-width: 2.3rem;
			line-height: 38px;
		}
	}
</style>
