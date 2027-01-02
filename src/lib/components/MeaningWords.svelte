<script lang="ts">
	// The words of every language for a meaning. Where there are many, each branch is a line or two with
	// the words of its largest languages, and opens to all its languages with all their words.
	import { base } from '$app/paths';
	import { ofLargest, type MeaningWord } from '$lib/meaning';
	import type { MeaningView } from '$lib/meaningView.svelte';
	import { folds } from '$lib/prefs.svelte';
	import FieldSearch from './FieldSearch.svelte';
	import WordsOrLaws from './WordsOrLaws.svelte';

	let {
		view,
		name,
		onopen
	}: {
		view: MeaningView;
		name: string;
		/** asks for all about the words of this language, beside this element */
		onopen: (word: MeaningWord, anchor: HTMLElement) => void;
	} = $props();

	/** With fewer languages, all rows in three columns are no longer than a closed line for each branch. */
	const MANY = 45;
	/** two lines of a wide window have room for about as many */
	const LARGEST = 20;
	let fields = $state(false); // the search is open

	const words = $derived(view.meaning.words);
	const found = $derived(view.found.length);
	const folded = $derived(found >= MANY && !view.searching);
	const everyOpen = $derived(view.branches.every(({ title }) => folds.open(title)));
	function openAll(open: boolean) {
		for (const { title } of view.branches) folds.keep(title, open);
	}
	const loans = $derived(words.some((word) => word.loan || word.others.some((other) => other.loan)));
	/** the word of the largest language of today that has the commonest origin */
	const example = $derived.by(() => {
		const known = ({ origin, language }: MeaningWord) => (origin === 0 ? 2 : 0) + (language.old ? 0 : 1);
		return [...words].sort((a, b) => known(b) - known(a) || b.language.words - a.language.words)[0];
	});
	const count = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'language' : 'languages'}`;
	/** the colour of a word, as a class of app.css */
	function colour(word: MeaningWord): string | undefined {
		const { ink, quiet } = view.colours(word);
		return quiet ? 'quiet' : ink === '--ink' ? undefined : ink.slice(2);
	}
</script>

{#snippet arrow()}<span class="loan" title="a loan">←</span>{/snippet}

{#snippet lines(words: MeaningWord[])}
	{#each words as word (word.language.id)}
		{@const [first, ...others] = view.wordsOf(word)}
		<!-- svelte-ignore a11y_no_static_element_interactions (it only shows the same language on the map) -->
		<div class="line" class:hot={view.hot === word.language.id} onpointerenter={() => (view.hot = word.language.id)} onpointerleave={() => (view.hot = null)}>
			<a href="{base}/languages/{word.language.id}">{word.language.name}</a>
			<button onclick={(event) => onopen(word, event.currentTarget)}
				>{#if first.loan}{@render arrow()}{/if}<b class={colour(word)}>{first.word}</b
				>{#if others.length}<small>{#each others as other}, {#if other.loan}{@render arrow()}{/if}<b>{other.word}</b>{/each}</small>{/if}</button
			>
		</div>
	{/each}
{/snippet}

<WordsOrLaws>
	{#snippet tools()}
		<span class="tools">
			{#if folded}
				<button class="plain" onclick={() => openAll(!everyOpen)}>{everyOpen ? 'Close all' : 'Open all'}</button>
			{/if}
			{#if words.length > 12}<button class="plain" aria-pressed={fields} aria-expanded={fields} onclick={() => (fields = !fields)}>Search</button>{/if}
		</span>
	{/snippet}
	{#snippet children()}
		{#if words.length > 12 && (fields || view.searching)}
			<div class="fields">
				<FieldSearch
					label="Search the words for ‘{name}’"
					bind:values={() => view.search, (search) => (view.search = search)}
					fields={[
						{ key: 'language', label: 'Language or branch', hint: 'Marathi' },
						{ key: 'word', label: 'Word', hint: example.word },
						{ key: 'origin', label: 'Old word it comes from', hint: view.meaning.origins[0]?.word ?? '', more: true }
					]}
				/>
			</div>
		{/if}
		<p class="muted" aria-live="polite">
			{#if found === words.length}
				The best recorded word{found > 1 ? ' of each language' : ''}.{#if loans}{' '}<span class="together">{@render arrow()} marks a loan.</span>{/if}
			{:else}
				{count(found)}.
				{#if view.change}<a href="{base}/concepts/{view.meaning.id}">Show all</a>{:else}<button class="plain" onclick={() => view.showAll()}>Show all</button>{/if}
			{/if}
		</p>
		{#if folded}
			{#each view.branches as { title, words } (title)}
				{@const open = folds.open(title)}
				<details {open} ontoggle={(event) => folds.keep(title, event.currentTarget.open)}>
					<summary>
						<h3>{title} <span class="n">{words.length}</span></h3>
						{#if !open}
							<span class="some" aria-hidden="true">
								{#each ofLargest(words, LARGEST) as word, i (word.language.id)}
									{@const [first] = view.wordsOf(word)}
									<span>{word.language.name}&nbsp;{#if first.loan}{@render arrow()}{/if}<b class={colour(word)}>{first.word}</b>{i < Math.min(words.length, LARGEST) - 1 ? ',' : ''}</span
									>{' '}
								{/each}
							</span>
						{/if}
					</summary>
					{#if open}<div class="index-columns"><div>{@render lines(words)}</div></div>{/if}
				</details>
			{/each}
		{:else}
			<div class="index-columns" class:few={found < 9}>
				{#each view.branches as { title, words } (title)}
					<div>
						<h3>{title} <span class="n">{words.length}</span></h3>
						{@render lines(words)}
					</div>
				{/each}
			</div>
		{/if}
		{#if !found}<p class="muted">No language has such a word.</p>{/if}
	{/snippet}
</WordsOrLaws>

<style>
	.plain {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	.tools {
		display: flex;
		gap: 1.2rem;
		margin-left: auto;
	}
	.tools > .plain:not([aria-pressed='true']):not(:hover) {
		color: var(--muted);
	}
	p {
		margin: 0 0 1.2rem;
	}
	.fields {
		margin-bottom: 1rem;
	}
	.index-columns {
		margin: 0;
	}
	summary + .index-columns {
		margin-top: 0.25rem;
	}
	.few {
		columns: 1;
	}
	details {
		margin-bottom: 0.8rem;
	}
	summary {
		display: grid;
		grid-template-columns: 12.5rem minmax(0, 1fr);
		gap: 0 1.5rem;
		position: relative;
		cursor: pointer;
	}
	summary::before {
		position: absolute;
		top: 0.6rem;
		left: -1rem;
		margin: 0 !important;
		color: var(--muted);
	}
	h3 {
		margin: 0;
		color: var(--accent);
		font-size: 1rem;
		font-weight: 400;
		line-height: 24px;
	}
	.n {
		margin-left: 0.25em;
		color: var(--muted);
		font-variant-numeric: lining-nums tabular-nums;
	}
	/* two lines, and a word is never divided between them */
	.some {
		display: -webkit-box;
		overflow: hidden;
		color: var(--muted);
		line-height: 24px;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}
	.some > span,
	.together {
		white-space: nowrap;
	}
	.some b {
		color: var(--ink);
		font-family: var(--font-serif);
		font-weight: normal;
	}
	@media (max-width: 760px) {
		summary {
			display: block;
		}
	}
</style>
