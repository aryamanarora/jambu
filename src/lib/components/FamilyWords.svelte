<script lang="ts">
	// Every word that comes from the headword: by branch and language with what it means, or else with
	// the sound laws that lead to it. The words of each stem of the headword stand by themselves.
	import { untrack } from 'svelte';
	import { base } from '$app/paths';
	import { BRANCHES, branchOf } from '$lib/branches';
	import type { FamilyWord, LanguageWords, Sense } from '$lib/family';
	import type { FamilyView } from '$lib/familyView.svelte';
	import { cladeFavRank, folds, langFavRank } from '$lib/prefs.svelte';
	import type { Stem } from '$lib/query';
	import { looseSpelling } from '$lib/spelling';
	import type { PageLanguage } from '$lib/wordPage';
	import FamilyLaws from './FamilyLaws.svelte';
	import FieldSearch from './FieldSearch.svelte';
	import FormWord from './FormWord.svelte';
	import WordsOrLaws, { LAWS } from './WordsOrLaws.svelte';

	let {
		view,
		head,
		onopen
	}: {
		view: FamilyView;
		/** how the headword is written */
		head: string;
		/** asks for all about these words of one language, beside this element */
		onopen: (words: FamilyWord[], language: PageLanguage, anchor: HTMLElement) => void;
	} = $props();

	let fields = $state(false); // the search is open
	let whole = $state<string[]>([]); // languages with all of their words
	const SHOWN = 8;
	/** On a phone each branch can be closed to one line, and a stem everywhere. */
	const narrow = matchMedia('(max-width: 760px)').matches;
	let closed = $state<string[]>([]);

	/** The colours of the map go with what stands below it. */
	const onswitch = (laws: boolean) => view.colourBy(laws ? 'laws' : 'meaning');
	untrack(() => {
		if (view.inherited && folds.open(LAWS)) onswitch(true);
	});

	const words = $derived(view.family.words);
	/** the meaning of most of these languages */
	function commonest(items: LanguageWords[], least: number): Sense | null {
		const count = new Map<Sense, number>();
		for (const { words } of items) for (const sense of new Set(words.map((word) => word.sense))) if (sense) count.set(sense, (count.get(sense) ?? 0) + 1);
		const [sense, n] = [...count].sort(([, a], [, b]) => b - a)[0] ?? [null, 0];
		return n >= least && n > items.length / 2 ? sense : null;
	}
	/** the meaning that is not repeated with every word: that of the headword, or else of most languages */
	const usual = $derived(view.family.oldSense ?? commonest(view.languages, 3));
	const allLoans = $derived(words.every((word) => word.kind === 'loan'));
	const someLoans = $derived(!allLoans && words.some((word) => word.kind === 'loan'));
	/** words that are listed here by a second proposal, while their accepted origin is another */
	const doubtful = $derived(words.some((word) => word.kind === 'alternate'));
	/** some words have their meaning beside them and others leave it out */
	const meant = $derived(!!usual && words.some((word) => word.sense === usual) && words.some((word) => word.sense && word.sense !== usual));

	const fitting = (items: LanguageWords[]) => items.filter((item) => item.words.some(view.fits));
	/** the words without a stem, by branch */
	const groups = $derived.by(() => {
		const own = fitting(view.parts.find(({ stem }) => !stem)?.languages ?? []);
		const favourite = (items: LanguageWords[]) => Math.min(...items.map(({ language }) => cladeFavRank(language.clade)));
		const branches = BRANCHES.map(({ name }, i) => ({
			title: name,
			items: own
				.filter((item) => !item.old && branchOf(item.language.clade) === i)
				.sort(
					(a, b) => langFavRank(a.language.id) - langFavRank(b.language.id) || a.language.name.localeCompare(b.language.name)
				)
		}))
			.filter(({ items }) => items.length)
			.map((group) => ({ ...group, favourite: favourite(group.items) }))
			.sort((a, b) => (a.favourite === b.favourite ? 0 : a.favourite - b.favourite));
		return [{ title: 'Old languages', items: own.filter((item) => item.old) }, ...branches].filter(({ items }) => items.length);
	});
	/** the stems, each with the meaning that its words do not repeat */
	const stems = $derived(
		view.parts.flatMap(({ stem, languages }) => {
			const items = stem ? fitting(languages) : [];
			return items.length ? [{ stem: stem!, items, usual: commonest(languages, 2) }] : [];
		})
	);
	const found = $derived(view.searching || view.chosen !== null ? words.filter(view.fits).length : words.length);

	/** The same spelling once, with all the records of it, and the words of one meaning together. */
	function spellings({ words }: LanguageWords, usual: Sense | null): { word: FamilyWord; records: FamilyWord[]; meaning: string }[] {
		const by = new Map<string, FamilyWord[]>();
		for (const word of view.searching ? words.filter(view.matches) : words) by.set(word.word, [...(by.get(word.word) ?? []), word]);
		const list = [...by.values()].map((records) => {
			const word = records.find(view.fits) ?? records[0];
			return { word, records, meaning: word.sense && word.sense !== usual ? brief(word.gloss) : '' };
		});
		const order = [...new Set(list.map(({ meaning }) => meaning))];
		return list.sort((a, b) => order.indexOf(a.meaning) - order.indexOf(b.meaning));
	}
	/** Closes or opens a branch or a stem; a link in its line leads to its page. */
	function toggle(event: MouseEvent, name: string) {
		if ((event.target as Element).closest('a')) return;
		event.preventDefault();
		closed = closed.includes(name) ? closed.filter((other) => other !== name) : [...closed, name];
	}
	const count = (n: number) => (n === 1 ? '1 word' : `${n.toLocaleString('en')} words`);
	/** the commonest words of a branch or a stem, for its closed line */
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
	<span class="word-text" class:quiet={!view.fits(word)} style:color={!quiet && ink !== '--ink' ? `var(${ink})` : undefined}>{word.word}</span>
{/snippet}

{#snippet lines(items: LanguageWords[], usual: Sense | null, stem?: Stem)}
	{#each items as item (item.language.id)}
		{@const { language } = item}
		{@const list = spellings(item, usual)}
		{@const key = `${language.id} ${stem?.id ?? ''}`}
		{@const shown = whole.includes(key) || list.length <= SHOWN + 2 ? list : list.slice(0, SHOWN)}
		<!-- svelte-ignore a11y_no_static_element_interactions (it only shows the same language on the map) -->
		<div class="line" class:hot={view.hot === language.id} onpointerenter={() => (view.hot = language.id)} onpointerleave={() => (view.hot = null)}>
			<a href="{base}/languages/{language.id}">{language.name}</a>
			<span class="words">
				{#each shown as { word, records, meaning }, i (word.lemma.id)}
					{@const last = shown[i + 1]?.meaning !== meaning}
					{@const stop = i === shown.length - 1 ? '' : last ? ';' : ','}
					<span class="one"
						><button onclick={(event) => onopen(records, language, event.currentTarget)}
							>{#if word.kind === 'loan' && !allLoans}<span class="loan" title="a loan">←</span>{:else if word.kind === 'alternate'}<span class="loan" title="probably from another word">?</span>{/if}{@render print(word)}</button
						>{meaning && last ? '' : stop}</span
					>{#if meaning && last}{' '}<span class="muted">‘{meaning}’{stop}</span>{/if}{' '}
				{/each}
				{#if shown.length < list.length}
					<button class="plain" onclick={() => (whole = [...whole, key])}>and {list.length - shown.length} more</button>
				{/if}
			</span>
		</div>
	{/each}
{/snippet}

{#snippet legend()}
	{#if meant && usual}Those without a meaning mean ‘{usual.name}’.{/if}
	{#if allLoans}Every word here is a loan.{:else if someLoans}<span class="loan">←</span>&nbsp;marks a loan.{/if}
	{#if doubtful}<span class="loan">?</span>&nbsp;marks a word that probably comes from another one.{/if}
	Choose a word for its source.
{/snippet}

<WordsOrLaws both={view.inherited} {onswitch}>
	{#snippet tools()}
		{#if words.length > 12}<button class="plain search" aria-pressed={fields} aria-expanded={fields} onclick={() => (fields = !fields)}>Search</button>{/if}
	{/snippet}
	{#snippet children(laws)}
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
				{count(words.length)} in {view.languages.length} {view.languages.length === 1 ? 'language' : 'languages'}{#if stems.length && groups.length && !laws}, those of its {stems.length === 1 ? 'stem' : `${stems.length} stems`} below the others{/if}{#if !narrow && !laws}. {@render legend()}{/if}
			{/if}
		</p>
		{#if laws}
			<FamilyLaws {view} />
		{:else}
			<div class="index-columns" class:few={view.languages.length < 9}>
				{#each groups as { title, items } (title)}
					{#if narrow}
						{@const open = !closed.includes(title)}
						<details {open}>
							<summary onclick={(event) => toggle(event, title)}>
								<h3>{title} <span class="n">{items.length}</span></h3>
								{#if !open}<span class="some word-text">{some(items)}</span>{/if}
							</summary>
							{#if open}{@render lines(items, usual)}{/if}
						</details>
					{:else}
						<div>
							<h3>{title} <span class="n">{items.length}</span></h3>
							{@render lines(items, usual)}
						</div>
					{/if}
				{/each}
			</div>
			{#each stems as { stem, items, usual } (stem.id)}
				{@const open = !closed.includes(stem.id)}
				<details class="stem" {open}>
					<summary onclick={(event) => toggle(event, stem.id)}>
						<h3>
							<a class="eref" data-eref={stem.id} href="{base}/entries/{stem.id}"><FormWord word={stem.word} /></a>{' '}<span class="muted">‘{stem.gloss}’</span>{' '}<span
								class="n">{items.length}</span
							>
						</h3>
						{#if !open}<span class="some word-text">{some(items)}</span>{/if}
					</summary>
					{#if open}<div class="index-columns"><div>{@render lines(items, usual, stem)}</div></div>{/if}
				</details>
			{/each}
		{/if}
		{#if !groups.length && !stems.length}<p class="muted">No word fits.</p>{/if}
		{#if narrow && !laws}<p class="muted">{@render legend()}</p>{/if}
	{/snippet}
</WordsOrLaws>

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
	.search {
		margin-left: auto;
	}
	.search:not([aria-pressed='true']):not(:hover) {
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
	.index-columns > :last-child {
		margin-bottom: 0;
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
	/* a stem of the headword, and its words */
	.stem {
		padding-top: 1rem;
		border-top: 1px solid var(--border);
	}
	.index-columns + .stem {
		margin-top: 1.5rem;
	}
	.stem h3 {
		flex: 0 1 auto;
		margin: 0;
		font-size: 1rem;
		font-weight: 400;
	}
	.stem h3 a {
		font-size: 1.25rem;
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
		.index-columns {
			columns: 1;
		}
		.index-columns .line {
			grid-template-columns: 6rem minmax(0, 1fr);
		}
	}
</style>
