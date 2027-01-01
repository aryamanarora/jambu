<script lang="ts">
	// The letters that Jambu writes, in the order of their sounds. Beside them, a map shows how often the
	// chosen one stands in the words of each language; for a chosen language, the table says it of every
	// letter. Below, how the sources write them.
	import { afterNavigate } from '$app/navigation';
	import { base } from '$app/paths';
	import { addressedSearch } from '$lib/addressedSearch.svelte';
	import CountMap from '$lib/components/CountMap.svelte';
	import FieldSearch from '$lib/components/FieldSearch.svelte';
	import ListAndMap from '$lib/components/ListAndMap.svelte';
	import QueryError from '$lib/components/QueryError.svelte';
	import { LettersView } from '$lib/lettersView.svelte';
	import {
		ambiguous,
		CONSONANT_COLUMNS,
		CONSONANT_GROUPS,
		CONSONANTS,
		MARKS,
		NOTES,
		soundName,
		spellingsOf,
		VOWEL_COLUMNS,
		VOWELS,
		type Letter,
		type LetterRow
	} from '$lib/transcription';
	import chart from '$lib/transcriptionChart.json';

	const view = new LettersView(chart.letters);
	$effect(() => void view.load());
	const { find, snapshot: kept } = addressedSearch(() => view);
	export const snapshot = kept;

	const number = (n: number) => n.toLocaleString('en');
	const FEW = 24;
	/** what a phone has room for */
	let shows = $state<'list' | 'map'>('list');
	// a link to a letter is one to its map
	afterNavigate(() => {
		if (view.search.letter && !view.search.language) shows = 'map';
	});
	let all = $state(false);

	const bySource = spellingsOf(chart.letters);
	const byAnother = ambiguous(chart.letters);
	const letters = [...CONSONANTS, ...VOWELS].flatMap(({ cells }) => cells.flat());
	const choices = [
		...letters.map(({ letter }) => ({ value: letter, text: `${letter}  ${soundName(letter)}` })),
		...MARKS.map(({ key, sign, name }) => ({ value: key, text: `${sign}  ${name}` }))
	];
	const languages = $derived(view.languages.map(([id, name]) => ({ value: id, text: name })));
	const mark = $derived(MARKS.find(({ key }) => key === view.letter));
	const own = $derived(view.own?.[1]);

	function choose(letter: string) {
		find({ ...view.search, letter });
		shows = 'map';
	}
	/** of 1,000 words */
	const share = (key: string) => {
		const n = view.ofOwn.get(key.normalize('NFC')) ?? 0;
		return n >= 1 ? number(Math.round(n)) : n ? '<1' : '';
	};
	const ipaOf = ({ letter, ipa }: Letter) => ipa.filter((one) => one !== letter).join(' ');
	const written = $derived(Object.entries((chart.letters as Record<string, Record<string, number>>)[view.letter.normalize('NFC')] ?? {}).slice(0, 8));
</script>

<svelte:head>
	<title>Transcription — Jambu</title>
	<meta
		name="description"
		content="The letters with which Jambu writes the words of all its sources, their sounds in IPA, how each source writes them, and maps of the languages that have them."
	/>
</svelte:head>

{#snippet one(letter: Letter)}
	{@const below = own ? share(letter.letter) : ipaOf(letter)}
	<button class="letter" class:absent={own && !below} aria-pressed={view.letter === letter.letter} title={soundName(letter.letter)} onclick={() => choose(letter.letter)}
		><span class="word-text">{letter.letter}</span><span class="below">{below}</span></button
	>
{/snippet}
{#snippet rows(table: LetterRow[])}
	{#each table as { name, cells } (name)}
		<tr>
			<th scope="row">{name}</th>
			{#each cells as letters, i (i)}
				<td>{#each letters as letter (letter.letter)}{@render one(letter)}{/each}</td>
			{/each}
		</tr>
	{/each}
{/snippet}

<ListAndMap listed="Letters" bind:shows --map-width="36vw">
	{#snippet search()}
		<FieldSearch
			label="Find a letter"
			bind:values={() => ({ ...view.search, language: own ? view.search.language : '' }), find}
			fields={[
				{ key: 'written', label: 'Written in a source', hint: 'sh, or ɳ' },
				{ key: 'letter', label: 'Languages that have', choices: [{ value: '', text: 'Choose a letter' }, ...choices] },
				{ key: 'language', label: 'Letters of', choices: [{ value: '', text: 'Choose a language' }, ...languages] }
			]}
		/>
	{/snippet}
	{#snippet head()}
		<h1>Transcription</h1>
		<p class="muted">{letters.length} letters for the words of every source</p>
	{/snippet}
	{#snippet about()}
		<p class="muted" aria-live="polite">
			{#if view.search.written.trim()}
				{#if view.meant.length}
					{@const typed = view.search.written.trim()}
					<span class="word-text typed">{typed}</span> is
					{#each view.meant as { letter, key, tables }, i (letter)}
						{i ? (i === view.meant.length - 1 ? ' and ' : ', ') : ''}<button class="text" onclick={() => choose(key)}><span class="word-text">{letter}</span></button>
						in {number(tables)}{/each}
					of the {chart.profiles} tables that turn the spelling of a source into these letters.
				{:else}
					No source writes that, as far as the {chart.profiles} tables say that turn their spelling into these letters.
				{/if}
			{:else if own}
				Below each letter stands how many of 1,000 words of <a href="{base}/languages/{encodeURIComponent(view.own![0])}">{own}</a> have it.
			{:else}
				Below each letter stand its sounds in IPA. Choose one to see which languages have it.
			{/if}
		</p>
	{/snippet}

	<div class="wide">
		<table class="consonants">
			<caption class="visually-hidden">Consonants</caption>
			<colgroup><col style:width="84px" />{#each CONSONANT_COLUMNS as { width }, i (i)}<col style:width="{width}px" />{/each}</colgroup>
			<thead>
				<tr class="groups">
					<td></td>
					{#each CONSONANT_GROUPS as [title, columns] (title)}<th scope="colgroup" colspan={columns}>{title}</th>{/each}
				</tr>
				<tr>
					<td></td>
					{#each CONSONANT_COLUMNS as { title }, i (i)}{#if title}<th scope="col">{title}</th>{:else}<td></td>{/if}{/each}
				</tr>
			</thead>
			<tbody>{@render rows(CONSONANTS)}</tbody>
		</table>
	</div>
	<div class="two">
		<table class="vowels">
			<caption class="visually-hidden">Vowels</caption>
			<thead>
				<tr><td></td>{#each VOWEL_COLUMNS as title (title)}<th scope="col">{title}</th>{/each}</tr>
			</thead>
			<tbody>{@render rows(VOWELS)}</tbody>
		</table>
		<ul class="signs">
			{#each MARKS as { key, sign, name } (key)}
				<li>
					<button class="sign" class:absent={own && !share(key)} aria-pressed={view.letter === key} onclick={() => choose(key)}
						><span class="word-text">{sign}</span><span class="name">{name}</span><span class="n">{own ? share(key) : ''}</span></button
					>
				</li>
			{/each}
		</ul>
	</div>

	<section>
		<h2>How the sources write them</h2>
		<p class="muted">With the number of spelling tables for each. What a source writes like Jambu in all of them is left out.</p>
		<div class="columns">
			{#each bySource as { letter, written } (letter)}
				<p>
					<button class="text" onclick={() => choose(letter)}><span class="word-text">{letter}</span></button>
					<span>{#each written as [spelling, tables], i (spelling)}{i ? ', ' : ''}<span class="nowrap"><span class="word-text">{spelling}</span>{' '}<span class="n">{tables}</span></span>{/each}</span>
				</p>
			{/each}
		</div>
	</section>
	<section>
		<h2>The same sign for different sounds</h2>
		<p class="muted">What a sign of the sources stands for, and in how many of the tables.</p>
		<div class="columns">
			{#each all ? byAnother : byAnother.slice(0, FEW) as { spelling, meant } (spelling)}
				<p>
					<span class="word-text">{spelling}</span>
					<span>{#each meant as { letter, tables }, i (letter)}{i ? ', ' : ''}<span class="nowrap"><span class="word-text">{letter}</span>{' '}<span class="n">{tables}</span></span>{/each}</span>
				</p>
			{/each}
		</div>
		{#if !all}<button class="text more" onclick={() => (all = true)}>Show {byAnother.length - FEW} more</button>{/if}
	</section>

	{#snippet map()}
		<div class="chosen">
			<span class="word-text big">{mark?.sign ?? view.letter}</span>
			<div>
				<h2>{mark?.name ?? soundName(view.letter)}</h2>
				<p class="muted" aria-live="polite">
					{#if view.waiting}Fetching its words…{:else if view.total.words}
						{number(view.total.words)} words in {number(view.total.languages)} languages. The map says how many of 1,000 words have it.
					{/if}
					{NOTES[view.letter] ?? ''}
				</p>
			</div>
		</div>
		{#if view.failure}
			<QueryError error={view.failure} />
		{:else}
			<CountMap
				languages={view.languages}
				counts={view.shares}
				label="Map of the languages that have the chosen letter, with the number of their words that have it, out of 1,000."
				says={(n) => (n ? `In ${number(n)} of 1,000 words` : 'In less than 1 of 1,000 words')}
				again="Tap again to see its letters"
				onpick={([id]) => (find({ ...view.search, language: id }), (shows = 'list'))}
			/>
			<div class="key">
				<section>
					<h3>In everyday words</h3>
					{#each view.examples as { language: [id, name], word, meaning } (id)}
						<p>
							<span class="text"><span class="word-text">{word}</span> <span class="muted">‘{meaning}’</span></span>
							<a href="{base}/languages/{encodeURIComponent(id)}">{name}</a>
						</p>
					{/each}
				</section>
				{#if written.length}
					<section>
						<h3>In the sources</h3>
						{#each written as [spelling, tables] (spelling)}
							<p><span class="word-text">{spelling}</span><span class="n">{tables} tables</span></p>
						{/each}
					</section>
				{/if}
			</div>
		{/if}
	{/snippet}
</ListAndMap>

<style>
	p,
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		cursor: pointer;
	}
	.n {
		color: var(--muted);
		font-variant-numeric: lining-nums tabular-nums;
	}
	.nowrap {
		white-space: nowrap;
	}
	.text {
		color: var(--accent);
		text-align: left;
	}
	.typed {
		color: var(--ink);
	}

	/* the letters */
	.wide {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-spacing: 0;
		table-layout: fixed;
	}
	th {
		padding: 0;
		color: var(--muted);
		font-weight: 400;
		font-size: 0.85rem;
		line-height: 18px;
		text-align: left;
		vertical-align: bottom;
	}
	td {
		padding: 0;
		vertical-align: top;
	}
	.groups th {
		padding-top: 0.5rem;
		color: var(--accent);
		font-size: 1rem;
		line-height: 24px;
	}
	.consonants {
		min-width: 726px;
	}
	.consonants :is(th, td):first-child {
		position: sticky;
		left: 0;
		background: var(--paper);
	}
	.vowels tr > :first-child {
		width: 84px;
	}
	tbody th {
		padding-top: 7px;
		font-size: 0.95rem;
		vertical-align: top;
	}
	tbody :is(th, td) {
		border-top: 1px solid var(--border);
	}
	td {
		white-space: nowrap;
	}
	.letter {
		display: inline-grid;
		min-width: 27px;
		margin-right: 5px;
		padding-top: 3px;
		text-align: left;
	}
	.letter .word-text {
		font-size: 1.35rem;
		line-height: 27px;
	}
	.below {
		height: 17px;
		color: var(--muted);
		font-size: 0.82rem;
		font-variant-numeric: lining-nums tabular-nums;
		line-height: 15px;
	}
	.letter:hover,
	.sign:hover,
	[aria-pressed='true'],
	[aria-pressed='true'] * {
		color: var(--accent);
	}
	.letter[aria-pressed='true'] {
		box-shadow: inset 0 -2px 0 var(--accent);
	}
	.absent,
	.absent * {
		color: var(--coast);
	}
	.two {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 0.9fr);
		align-items: start;
		gap: 0 2rem;
		margin-top: 1.4rem;
	}
	.signs {
		padding-top: 18px;
	}
	.signs li {
		border-top: 1px solid var(--border);
	}
	.sign {
		display: grid;
		grid-template-columns: 56px minmax(0, 1fr) auto;
		align-items: baseline;
		width: 100%;
		line-height: 24px;
		text-align: left;
	}
	.sign .name {
		overflow: hidden;
		color: var(--muted);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* how they are written */
	section h2 {
		margin: 0;
		font-size: 1.15rem;
		font-weight: 600;
	}
	section {
		margin-top: 1.8rem;
	}
	.columns {
		columns: 230px auto;
		column-gap: 28px;
		margin-top: 0.6rem;
	}
	.columns p {
		display: grid;
		grid-template-columns: 38px minmax(0, 1fr);
		align-items: baseline;
		break-inside: avoid;
		line-height: 23px;
	}
	.more {
		margin-top: 0.4rem;
	}

	/* the chosen letter */
	.chosen {
		display: grid;
		flex: none;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: start;
		gap: 0 14px;
		min-height: 62px;
		padding-bottom: 0.5rem;
	}
	.big {
		font-size: 2.4rem;
		line-height: 50px;
	}
	.chosen h2 {
		margin: 0;
		font-size: 1.15rem;
		font-weight: 600;
		line-height: 26px;
	}
	.chosen h2::first-letter {
		text-transform: uppercase;
	}
	/* a low window has room for a few lines of it */
	.key {
		display: grid;
		grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr);
		gap: 0 28px;
		min-height: 0;
		overflow: hidden;
		padding-top: 0.3rem;
	}
	.key section {
		margin: 0;
	}
	.key h3 {
		margin: 0;
		color: var(--accent);
		font-size: 1rem;
		font-weight: 400;
		line-height: 24px;
	}
	.key p {
		display: flex;
		justify-content: space-between;
		gap: 0 10px;
		line-height: 23px;
		white-space: nowrap;
	}
	.key .text {
		overflow: hidden;
		color: var(--ink);
		text-overflow: ellipsis;
	}
	.key a {
		color: var(--muted);
	}
	@media (max-width: 760px) {
		.two {
			display: block;
		}
		.signs {
			padding-top: 1rem;
		}
		.sign {
			line-height: 34px;
		}
	}
</style>
