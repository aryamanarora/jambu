<script lang="ts">
	// All words of a language as in a dictionary, in columns: the word, its meaning, and the older word
	// that it comes from. Or else its sound laws, which run on these words.
	import { base } from '$app/paths';
	import { languageAlone } from '$lib/branches';
	import { tellsOrigin, type LexiconWord, type Order, type Placed, type Row } from '$lib/language';
	import type { LanguageView } from '$lib/languageView.svelte';
	import { getWordsByRow } from '$lib/query';
	import type { Lemma } from '$lib/types';
	import Card from './Card.svelte';
	import LanguageLaws from './LanguageLaws.svelte';
	import QueryError from './QueryError.svelte';
	import SortedBy from './SortedBy.svelte';
	import WordColumns from './WordColumns.svelte';
	import WordRecord from './WordRecord.svelte';
	import WordsOrLaws from './WordsOrLaws.svelte';

	let {
		view,
		laws
	}: {
		view: LanguageView;
		/** the language at which the page of all sound laws opens, '' if there are none yet */
		laws: string;
	} = $props();
	const { kinds, language } = $derived(view.page);

	const loans = $derived(kinds.some(({ loan }) => loan));
	const inherits = $derived(kinds.some(({ name, loan }) => !loan && tellsOrigin(name)));
	const ORDERS: [Order, string][] = [
		['word', 'word'],
		['meaning', 'meaning'],
		['older', 'old word']
	];
	const count = (n: number, one: string) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;

	/** what the list goes by */
	function key({ row }: Placed): string {
		if (view.order === 'word') return row.word;
		if (view.order === 'meaning') return row.gloss.length > 30 ? `${row.gloss.slice(0, 30).trimEnd()}…` : row.gloss;
		const { older } = row.words[0];
		return older ? older.word || older.language : '';
	}
	const guide = (first: Placed, last: Placed) => `${key(first)} – ${key(last)}`;
	/** what stands at the right: the older word, or else the language that gave it or how many have it now */
	const source = ({ older, heirs }: LexiconWord): string =>
		older ? older.word || older.language : heirs > 1 ? `in ${heirs} languages` : '';

	let open = $state.raw<{ row: Row; words: Promise<Lemma[]>; anchor: HTMLElement } | null>(null);
	const show = (row: Row, anchor: HTMLElement) => (open = { row, words: getWordsByRow(row.words.map(({ rid }) => rid)), anchor });
</script>

{#snippet line({ row }: Placed)}
	{@const [first] = row.words}
	<div class="line">
		{#if kinds[first.kind].loan}<span class="mark" title="a loan">←</span>{/if}
		<button class="word" onclick={(event) => show(row, event.currentTarget)}
			><span class="word-text">{row.word || '…'}</span>{#if row.native}<span class="native">{row.native}</span>{/if}<span class="gloss"
				>{row.gloss}</span
			></button
		>
		{#if first.older?.id}
			<a class="side word-text" href="{base}/entries/{first.older.id}">{source(first)}</a>
		{:else if source(first)}
			<span class="side">{source(first)}</span>
		{/if}
	</div>
{/snippet}

<WordsOrLaws
	id="lexicon"
	both={!!laws && !view.searching}
	title={view.searching && view.lexicon ? `${view.count.toLocaleString('en')} of ${count(view.total, 'word')}` : undefined}
>
	{#snippet tools()}
		{#if view.searching}<a class="beside" href={view.link()}>Show all</a>
		{:else if !laws && inherits}<span class="beside muted">No sound laws yet</span>{/if}
	{/snippet}
	{#snippet children(shown)}
		{#if shown}
			<LanguageLaws {view} {laws} />
		{:else if view.failure}
			<QueryError error={view.failure} />
		{:else if !view.lexicon}
			<p class="muted waiting" aria-busy="true">Fetching the words…</p>
		{:else}
			<div class="about">
				<p class="muted">Choose a word for its sources.{#if loans}{' '}← marks a loan.{/if}</p>
				{#if view.told}
					<SortedBy
						orders={ORDERS}
						order={view.order}
						onchoose={(order) => Object.assign(view, { order, letter: '', blocks: 1 })}
					/>
				{/if}
			</div>
			<WordColumns list={view} {line} guide={view.closest ? undefined : guide} guideIsWord={view.order !== 'meaning'} />
			{#if !view.searching && view.total > 1}
				<p class="table"><a href="{base}/reflexes?language={encodeURIComponent(languageAlone(language))}">All its words as a table</a></p>
			{/if}
		{/if}
	{/snippet}
</WordsOrLaws>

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
	.beside {
		margin-left: auto;
	}
	/* room for a finger, without moving the line */
	a.beside {
		margin-block: -0.6rem;
		padding-block: 0.6rem;
	}
	.about {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1rem;
		margin-bottom: 0.6rem;
	}
	p {
		margin: 0;
	}
	.table {
		margin-top: 0.8rem;
	}
	.waiting {
		min-height: 60dvh;
	}
	.native {
		flex-shrink: 0;
		max-width: 6.5rem;
		overflow-x: clip;
		color: var(--muted);
		text-overflow: ellipsis;
	}
</style>
