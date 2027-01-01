<script lang="ts">
	// Every word that comes from the headword, by branch and language, or in a table with a column for
	// each of its sounds.
	import { base } from '$app/paths';
	import { BRANCHES, branchOf } from '$lib/branches';
	import { around, type FamilyWord, type LanguageWords } from '$lib/family';
	import type { FamilyView } from '$lib/familyView.svelte';
	import { cladeFavRank, langFavRank } from '$lib/prefs.svelte';
	import { looseSpelling } from '$lib/spelling';
	import type { PageLanguage } from '$lib/wordPage';
	import FieldSearch from './FieldSearch.svelte';
	import SoundTable from './SoundTable.svelte';

	let {
		view,
		head,
		onopen
	}: {
		view: FamilyView;
		head: string;
		/** asks for all about these words of one language, beside this element */
		onopen: (words: FamilyWord[], language: PageLanguage, anchor: HTMLElement) => void;
	} = $props();

	let inTable = $state(false);
	let whole = $state<string[]>([]); // languages with all of their words
	const SHOWN = 12;

	const words = $derived(view.family.words);
	const old = $derived(view.family.oldSense);
	const allLoans = $derived(words.every((word) => word.kind === 'loan'));
	const someLoans = $derived(!allLoans && words.some((word) => word.kind === 'loan'));
	const meant = $derived(words.some((word) => word.sense && word.sense !== old));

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

	/** The same spelling once, with all the records of it. */
	function spellings({ words }: LanguageWords): { word: FamilyWord; records: FamilyWord[] }[] {
		const by = new Map<string, FamilyWord[]>();
		for (const word of view.searching ? words.filter(view.matches) : words) by.set(word.word, [...(by.get(word.word) ?? []), word]);
		return [...by.values()].map((records) => ({ word: records.find(view.fits) ?? records[0], records }));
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

<section class="map-below">
	<header>
		<h2>Every word</h2>
		<p class="muted" aria-live="polite">
			{#if found < words.length}
				{found === 1 ? '1 word' : `${found.toLocaleString('en')} words`}.
				<button class="plain" onclick={() => view.showAll()}>Show all</button>
			{:else}
				{#if meant && old}A meaning is given where it is not ‘{old.name}’.{/if}
				{#if allLoans}Every word here is a loan.{:else if someLoans}<span class="loan">←</span>&nbsp;marks a loan.{/if}
				Choose a word for its source.
			{/if}
		</p>
		{#if view.aligned}
			<p class="choice" role="group" aria-label="Arrange the words">
				<button class="plain" aria-pressed={!inTable} onclick={() => (inTable = false)}>By language</button>
				<button class="plain" aria-pressed={inTable} onclick={() => (inTable = true)}>Sound by sound</button>
			</p>
		{/if}
	</header>
	{#if words.length > 12}
		<FieldSearch
			label="Search the words that come from {head}"
			bind:values={() => view.search, (search) => (view.search = search)}
			fields={[
				{ key: 'language', label: 'Language or branch', hint: 'Marathi' },
				{ key: 'word', label: 'Word', hint: example },
				{ key: 'meaning', label: 'Meaning', hint: old?.name ?? '', more: true },
				{ key: 'source', label: 'Source', hint: 'Turner', more: true }
			]}
		/>
	{/if}
	{#if inTable && view.aligned}
		<SoundTable {view} {groups} {onopen} />
	{:else}
		<div class="index-columns" class:few={view.languages.length < 9}>
			{#each groups as { title, items } (title)}
				<div>
					<h3>{title} <span class="n">{items.length}</span></h3>
					{#each items as item (item.language.id)}
						{@const { language } = item}
						{@const list = spellings(item)}
						{@const shown = whole.includes(language.id) || list.length <= SHOWN + 2 ? list : list.slice(0, SHOWN)}
						<!-- svelte-ignore a11y_no_static_element_interactions (it only shows the same language on the map) -->
						<div class="line" class:hot={view.hot === language.id} onpointerenter={() => (view.hot = language.id)} onpointerleave={() => (view.hot = null)}>
							<a href="{base}/languages/{language.id}">{language.name}</a>
							<span class="words">
								{#each shown as { word, records }, i (word.lemma.id)}
									{@const comma = i < shown.length - 1 ? ',' : ''}
									{@const meaning = word.sense && word.sense !== old ? brief(word.gloss) : ''}
									<span class="one"
										><button onclick={(event) => onopen(records, language, event.currentTarget)}
											>{#if word.kind === 'loan' && !allLoans}<span class="loan" title="a loan">←</span>{/if}{@render print(word)}</button
										>{meaning ? '' : comma}</span
									>{#if meaning}{' '}<span class="muted">‘{meaning}’</span>{comma}{/if}{' '}
								{/each}
								{#if shown.length < list.length}
									<button class="plain" onclick={() => (whole = [...whole, language.id])}>and {list.length - shown.length} more</button>
								{/if}
							</span>
						</div>
					{/each}
				</div>
			{/each}
		</div>
	{/if}
	{#if !groups.length}<p class="muted">No word fits.</p>{/if}
</section>

<style>
	.plain,
	.index-columns .line button.plain {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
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
	.choice {
		display: flex;
		gap: 0.9rem;
		margin-left: auto !important;
	}
	.choice .plain:not([aria-pressed='true']) {
		color: var(--muted);
	}
	.choice .plain:hover {
		color: var(--accent);
	}
</style>
