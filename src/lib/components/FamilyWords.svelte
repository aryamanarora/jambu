<script lang="ts">
	// Every word that comes from the headword: by branch and language with what it means, or else with
	// what became of its sounds.
	import { untrack } from 'svelte';
	import { base } from '$app/paths';
	import { BRANCHES, branchOf } from '$lib/branches';
	import { around, type FamilyWord, type LanguageWords, type Sense } from '$lib/family';
	import type { FamilyView } from '$lib/familyView.svelte';
	import { cladeFavRank, folds, langFavRank } from '$lib/prefs.svelte';
	import { looseSpelling } from '$lib/spelling';
	import { lawsOf } from '$lib/wordLaws';
	import type { PageLanguage } from '$lib/wordPage';
	import FieldSearch from './FieldSearch.svelte';
	import SoundChanges from './SoundChanges.svelte';

	let {
		view,
		id,
		head,
		onopen
	}: {
		view: FamilyView;
		/** of the headword, and how it is written */
		id: string;
		head: string;
		/** asks for all about these words of one language, beside this element */
		onopen: (words: FamilyWord[], language: PageLanguage, anchor: HTMLElement) => void;
	} = $props();

	let fields = $state(false); // the search is open
	let whole = $state<string[]>([]); // languages with all of their words
	const SHOWN = 8;
	/** On a phone each branch can be closed to one line. */
	const narrow = matchMedia('(max-width: 760px)').matches;
	let closed = $state<string[]>([]);

	// The words or their sound changes: what a reader chooses stays chosen on the next page.
	const SOUNDS = 'Sound changes';
	let lawful = $state(false); // words without aligned sounds can still have sound laws
	const both = $derived(view.aligned || lawful);
	const sounds = $derived(both && folds.open(SOUNDS));
	let colours = untrack(() => view.by); // of the map, before the sound changes were chosen
	function show(on: boolean) {
		if (on === sounds) return;
		if (on) colours = view.by;
		folds.keep(SOUNDS, on);
		view.colourBy(on ? 'sound' : colours);
	}
	untrack(() => {
		if (view.aligned && folds.open(SOUNDS)) view.colourBy('sound');
		if (!view.aligned && view.inherited) lawsOf(id).then((laws) => (lawful = !!laws), () => {});
	});

	const words = $derived(view.family.words);
	/** the meaning that is not repeated with every word: that of the headword, or else of most languages */
	const usual = $derived.by(() => {
		if (view.family.oldSense) return view.family.oldSense;
		const count = new Map<Sense, number>();
		for (const { words } of view.languages) for (const sense of new Set(words.map((word) => word.sense))) if (sense) count.set(sense, (count.get(sense) ?? 0) + 1);
		const [sense, n] = [...count].sort(([, a], [, b]) => b - a)[0] ?? [null, 0];
		return n > 2 && n > view.languages.length / 2 ? sense : null;
	});
	const allLoans = $derived(words.every((word) => word.kind === 'loan'));
	const someLoans = $derived(!allLoans && words.some((word) => word.kind === 'loan'));
	/** some words have their meaning beside them and others leave it out */
	const meant = $derived(!!usual && words.some((word) => word.sense === usual) && words.some((word) => word.sense && word.sense !== usual));

	const groups = $derived.by(() => {
		const fitting = view.languages.filter((item) => item.words.some(view.fits));
		const favourite = (items: LanguageWords[]) => Math.min(...items.map(({ language }) => cladeFavRank(language.clade)));
		const branches = BRANCHES.map(({ name }, i) => ({
			title: name,
			items: fitting
				.filter((item) => !item.old && branchOf(item.language.clade) === i)
				.sort(
					(a, b) => langFavRank(a.language.id) - langFavRank(b.language.id) || a.language.name.localeCompare(b.language.name)
				)
		}))
			.filter(({ items }) => items.length)
			.map((group) => ({ ...group, favourite: favourite(group.items) }))
			.sort((a, b) => (a.favourite === b.favourite ? 0 : a.favourite - b.favourite));
		return [{ title: 'Old languages', items: fitting.filter((item) => item.old) }, ...branches].filter(({ items }) => items.length);
	});
	const found = $derived(view.searching || view.chosen !== null ? words.filter(view.fits).length : words.length);

	/** The same spelling once, with all the records of it, and the words of one meaning together. */
	function spellings({ words }: LanguageWords): { word: FamilyWord; records: FamilyWord[]; meaning: string }[] {
		const by = new Map<string, FamilyWord[]>();
		for (const word of view.searching ? words.filter(view.matches) : words) by.set(word.word, [...(by.get(word.word) ?? []), word]);
		const list = [...by.values()].map((records) => {
			const word = records.find(view.fits) ?? records[0];
			return { word, records, meaning: word.sense && word.sense !== usual ? brief(word.gloss) : '' };
		});
		const order = [...new Set(list.map(({ meaning }) => meaning))];
		return list.sort((a, b) => order.indexOf(a.meaning) - order.indexOf(b.meaning));
	}
	const count = (n: number) => (n === 1 ? '1 word' : `${n.toLocaleString('en')} words`);
	/** the commonest words of a branch, for its closed line */
	function some(items: LanguageWords[]): string {
		const count = new Map<string, number>();
		for (const { words } of items) {
			const { word } = view.shown(words);
			count.set(word, (count.get(word) ?? 0) + 1);
		}
		return [...count].sort(([, a], [, b]) => b - a).map(([word]) => word).join(', ');
	}
	/** what somebody might type: the word of the largest language, without its accents */
	const example = $derived.by(() => {
		const known = view.languages.filter(({ old }) => !old || !view.living).sort((a, b) => b.language.lemma_count - a.language.lemma_count);
		const { word } = (known.find(({ words }) => words[0].kind === 'inherited') ?? known[0]).words[0];
		const typed = word.normalize('NFD').replace(/[\u0300-\u036f*-]/g, '').replaceAll('ʰ', 'h');
		return /^[a-z ]+$/i.test(typed) ? typed : looseSpelling(word);
	});
	/** a gloss up to where it goes into details */
	function brief(gloss: string): string {
		const start = gloss.replace(/^\s*\([^)]*\)\s*/, '').split(/[;(]|\. /)[0].replace(/[\s,]+$/, '');
		const text = start.length > 2 ? start : gloss;
		return text.length > 44 ? `${text.slice(0, 42).trimEnd()}…` : text;
	}
</script>

{#snippet print(word: FamilyWord)}
	{@const { ink, quiet } = view.colours(word)}
	{@const parts = view.by === 'sound' && !quiet ? around(word, view.sound) : null}
	{#if parts}<span class="word-text">{parts[0]}<span style:color="var({ink})">{parts[1]}</span>{parts[2]}</span
		>{:else}<span
			class="word-text"
			class:quiet={!view.fits(word)}
			style:color={view.by === 'meaning' && !quiet && ink !== '--ink' ? `var(${ink})` : undefined}>{word.word}</span
		>{/if}
{/snippet}

{#snippet lines(items: LanguageWords[])}
	{#each items as item (item.language.id)}
		{@const { language } = item}
		{@const list = spellings(item)}
		{@const shown = whole.includes(language.id) || list.length <= SHOWN + 2 ? list : list.slice(0, SHOWN)}
		<!-- svelte-ignore a11y_no_static_element_interactions (it only shows the same language on the map) -->
		<div class="line" class:hot={view.hot === language.id} onpointerenter={() => (view.hot = language.id)} onpointerleave={() => (view.hot = null)}>
			<a href="{base}/languages/{language.id}">{language.name}</a>
			<span class="words">
				{#each shown as { word, records, meaning }, i (word.lemma.id)}
					{@const last = shown[i + 1]?.meaning !== meaning}
					{@const stop = i === shown.length - 1 ? '' : last ? ';' : ','}
					<span class="one"
						><button onclick={(event) => onopen(records, language, event.currentTarget)}
							>{#if word.kind === 'loan' && !allLoans}<span class="loan" title="a loan">←</span>{/if}{@render print(word)}</button
						>{meaning && last ? '' : stop}</span
					>{#if meaning && last}{' '}<span class="muted">‘{meaning}’{stop}</span>{/if}{' '}
				{/each}
				{#if shown.length < list.length}
					<button class="plain" onclick={() => (whole = [...whole, language.id])}>and {list.length - shown.length} more</button>
				{/if}
			</span>
		</div>
	{/each}
{/snippet}

{#snippet legend()}
	{#if meant && usual}Those without a meaning mean ‘{usual.name}’.{/if}
	{#if allLoans}Every word here is a loan.{:else if someLoans}<span class="loan">←</span>&nbsp;marks a loan.{/if}
	Choose a word for its source.
{/snippet}

<section class="map-below">
	<header>
		{#if both}
			<h2><button aria-pressed={!sounds} onclick={() => show(false)}>Words</button></h2>
			<h2><button aria-pressed={sounds} onclick={() => show(true)}>Sound changes</button></h2>
		{:else}
			<h2>Words</h2>
		{/if}
		{#if words.length > 12}<button class="plain" aria-pressed={fields} aria-expanded={fields} onclick={() => (fields = !fields)}>Search</button>{/if}
	</header>
	{#if words.length > 12 && (fields || view.searching)}
		<div class="fields">
			<FieldSearch
				label="Search the words that come from {head}"
				bind:values={() => view.search, (search) => (view.search = search)}
				fields={[
					{ key: 'language', label: 'Language or branch', hint: 'Marathi' },
					{ key: 'word', label: 'Word', hint: example },
					{ key: 'meaning', label: 'Meaning', hint: usual?.name ?? '', more: true },
					{ key: 'source', label: 'Source', hint: 'Turner', more: true }
				]}
			/>
		</div>
	{/if}
	<p class="muted" aria-live="polite">
		{#if found < words.length}
			{count(found)}.
			<button class="plain" onclick={() => view.showAll()}>Show all</button>
		{:else}
			{count(words.length)} in {view.languages.length} {view.languages.length === 1 ? 'language' : 'languages'}{#if !narrow && !sounds}. {@render legend()}{/if}
		{/if}
	</p>
	{#if sounds}
		<SoundChanges {id} {view} {groups} {onopen} />
	{:else}
		<div class="index-columns" class:few={view.languages.length < 9}>
			{#each groups as { title, items } (title)}
				{#if narrow}
					{@const open = !closed.includes(title)}
					<details {open}>
						<summary
							onclick={(event) => {
								event.preventDefault();
								closed = open ? [...closed, title] : closed.filter((other) => other !== title);
							}}
						>
							<h3>{title} <span class="n">{items.length}</span></h3>
							{#if !open}<span class="some word-text">{some(items)}</span>{/if}
						</summary>
						{#if open}{@render lines(items)}{/if}
					</details>
				{:else}
					<div>
						<h3>{title} <span class="n">{items.length}</span></h3>
						{@render lines(items)}
					</div>
				{/if}
			{/each}
		</div>
	{/if}
	{#if !groups.length}<p class="muted">No word fits.</p>{/if}
	{#if narrow && !sounds}<p class="muted">{@render legend()}</p>{/if}
</section>

<style>
	/* set apart from what stands above, and further in than the lines around it */
	section {
		padding: 2.6rem calc(var(--side) + 1.5rem) 0;
	}
	section.map-below > header {
		gap: 0 1.6rem;
		margin: 0 -1.5rem 1.1rem;
		border-bottom: 1px solid var(--border);
	}
	h2 {
		padding-bottom: 0.4rem;
	}
	h2:has(button) {
		margin-bottom: -1px;
		padding: 0;
	}
	h2 button {
		padding: 0 0 0.4rem;
		border: solid transparent;
		border-width: 0 0 2px;
		background: none;
		color: var(--muted);
		font: inherit;
		cursor: pointer;
	}
	h2 button[aria-pressed='true'] {
		border-color: var(--accent);
		color: var(--ink);
	}
	h2 button:hover {
		color: var(--accent);
	}
	header > .plain {
		margin-left: auto;
	}
	.plain,
	.index-columns .line button.plain {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	header > .plain:not([aria-pressed='true']):not(:hover) {
		color: var(--muted);
	}
	p {
		margin: 0 0 1.2rem;
	}
	.fields {
		margin-bottom: 1rem;
	}
	.index-columns {
		columns: 300px auto;
		column-gap: 52px;
		margin: 0;
	}
	.index-columns > div,
	details {
		margin-bottom: 1.5rem;
	}
	details:not([open]) {
		margin-bottom: 0.5rem;
	}
	.few {
		columns: 1;
	}
	/* a comma stays with its word */
	.one {
		white-space: nowrap;
	}
	.one > button {
		white-space: normal;
	}
	summary {
		display: flex;
		align-items: baseline;
		gap: 0 0.5rem;
		padding-bottom: 0.3rem;
		cursor: pointer;
	}
	summary::before {
		flex: none;
		align-self: center;
		margin: 0 0.1rem 0 -1rem !important;
		color: var(--muted);
	}
	h3 {
		flex: none;
	}
	h3 > .n {
		margin-left: 0.25em;
	}
	.some {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		color: var(--muted);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	@media (max-width: 760px) {
		section {
			padding-inline: calc(var(--side) + 1rem);
		}
		section.map-below > header {
			margin-inline: -1rem;
		}
		.index-columns {
			columns: 1;
		}
		.index-columns .line {
			grid-template-columns: 6rem minmax(0, 1fr);
		}
	}
</style>
