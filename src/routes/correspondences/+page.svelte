<script lang="ts">
	// What became of an old sound in every language, counted in words that were matched with their old
	// words: as a table with a bar for each language, as a map, and word by word.
	import { afterNavigate } from '$app/navigation';
	import { addressedSearch } from '$lib/addressedSearch.svelte';
	import FieldSearch from '$lib/components/FieldSearch.svelte';
	import ListAndMap from '$lib/components/ListAndMap.svelte';
	import QueryError from '$lib/components/QueryError.svelte';
	import SoundOutcomes from '$lib/components/SoundOutcomes.svelte';
	import SoundsMap from '$lib/components/SoundsMap.svelte';
	import SoundWords from '$lib/components/SoundWords.svelte';
	import { insertPatternClass, PATTERN_CLASSES } from '$lib/soundPattern';
	import { SoundsView } from '$lib/soundsView.svelte';

	const view = new SoundsView();
	const { find, snapshot: kept } = addressedSearch(() => view);
	export const snapshot = kept;

	/** The words are read from the database, which takes a few seconds: not for every letter that is typed. */
	const PAUSE = 450;
	let began = false;
	$effect(() => {
		void view.key;
		const wait = setTimeout(() => void view.load(), began ? PAUSE : 0);
		began = true;
		return () => clearTimeout(wait);
	});

	let fromTable = $state(false);
	afterNavigate(({ from, to, type }) => {
		const words = (place: typeof from) => place?.route.id === '/correspondences' && place.url.searchParams.has('detail');
		if (type === 'popstate' || !words(to)) fromTable = false;
		else if (!words(from)) fromTable = from?.route.id === '/correspondences';
	});

	const number = (n: number) => n.toLocaleString('en');
	const count = (n: number, one: string) => `${number(n)} ${one}${n === 1 ? '' : 's'}`;
	const EXAMPLES = [
		['kṣ', 'kṣ', ''],
		['V (k) V', 'k between vowels', ''],
		['# (v)', 'v at the start', ''],
		['V ([retroflex+stop]) V', 'retroflex stops between vowels', 'sound']
	];
	const CLASSES: Record<string, string> = { V: 'any vowel', C: 'any consonant' };
	let help = $state(false);
	let letters = $state(false);
	const nothing = $derived(!view.waiting && !view.failure && !view.error && !view.lines.length);
	const typed = (s: string) => find(view.asked({ ...view.fields, s }));
</script>

<svelte:head>
	<title>Sound correspondences — Jambu</title>
	<meta
		name="description"
		content="What became of any sound or group of sounds of Sanskrit, Proto-Dravidian and other old languages in each language of South Asia, in a table, on a map and word by word."
	/>
</svelte:head>

<ListAndMap
	listed={view.listing ? 'Words' : 'Table'}
	bind:shows={() => (view.search.view === 'map' ? 'map' : 'list'), (shows) => find(view.with({ view: shows === 'map' ? 'map' : 'table' }))}
	--map-width={view.columns.length > 1 && !view.listing ? '33vw' : '41vw'}
>
	{#snippet search()}
		<FieldSearch
			label="Choose a sound and the words"
			bind:values={() => view.fields, (values) => find(view.asked(values))}
			fields={[
				{ key: 'p', label: 'Old language', choices: view.choices.families, always: true },
				{ key: 's', label: 'Old sound', hint: 'kṣ, or V (k) V' },
				{ key: 'word', label: 'In old words with', hint: 'pakṣ', more: true },
				{ key: 'meaning', label: 'Of the meaning', hint: 'wing', more: true },
				{ key: 'only', label: 'Only where', choices: view.choices.only, more: true },
				{ key: 'langs', label: 'Languages', choices: view.choices.languages, more: true },
				{ key: 'facet', label: 'A column for', choices: view.choices.columns, more: true },
				{ key: 'groupBy', label: 'What became of it', choices: view.choices.outcomes, more: true }
			]}
		/>
	{/snippet}
	{#snippet head()}
		<h1>Sound correspondences</h1>
		<p class="muted" aria-live="polite">
			{#if view.waiting}Reading the words…
			{:else if !view.blank && !view.error && !view.failure && !nothing}{count(view.summary.forms, 'word')} in {count(view.lines.length, 'language')}, from {count(view.summary.families, 'old word')}{/if}
		</p>
	{/snippet}
	{#snippet about()}
		<p class="muted">
			{#if view.error}
				<span role="alert">{view.error}</span>
			{:else if view.blank}
				Type a sound of the old language, or a few beside each other, or choose one.
			{:else}
				What became of
				{#if view.pattern.whole}whole {view.old} words.
				{:else}
					{#each view.inWords as { text, sound }, i (i)}{#if sound}<span class="word-text asked">{text}</span>{:else}{text}{/if}{/each}
					in {view.old} words.
				{/if}
				{#if !view.listing && !nothing}Choose a language or a part of its bar for the words.{/if}
			{/if}
		</p>
		{#if view.conditions.length}
			<p class="conditions">
				{#each view.conditions as { text, without } (text)}
					<button title="Without this" onclick={() => find(view.with(without))}>{text} <span aria-hidden="true">×</span></button>
				{/each}
			</p>
		{/if}
		{#if !view.listing}
			<p class="examples">
				<span class="muted">For example</span>
				{#each EXAMPLES as [s, name, facet] (s)}
					<button aria-pressed={view.search.s === s} onclick={() => find(view.asked({ ...view.fields, s, facet }))}>{name}</button>
				{/each}
				<span class="more">
					<button aria-expanded={letters} onclick={() => (letters = !letters)}>All sounds</button>
					<button aria-expanded={help} onclick={() => (help = !help)}>Help</button>
				</span>
			</p>
			{#if letters || view.blank || nothing}
				<p class="letters word-text" role="group" aria-label="The sounds of {view.old}">
					{#each view.sounds as group, i (i)}
						<span>
							{#each group as sound (sound)}
								<button aria-pressed={view.search.s === sound} onclick={() => typed(sound)}>{sound}</button>
							{/each}
						</span>
					{/each}
				</p>
			{/if}
			{#if help}
				<dl>
					<dt class="word-text">kṣ</dt>
					<dd>Sounds that stand beside each other. Under ‘All sounds’ each can be picked, and kh can be typed for <span class="word-text">kʰ</span>.</dd>
					<dt>Classes</dt>
					<dd>
						{#each PATTERN_CLASSES as name (name)}
							<button onclick={() => typed(insertPatternClass(view.search.s, view.search.s.length, view.search.s.length, name).text)}
								>{name.length > 1 ? `[${name}]` : name}</button
							>{CLASSES[name] ? ` ${CLASSES[name]}` : ''}{' '}
						{/each}
						and two at once, as in [retroflex+stop].
					</dd>
					<dt class="word-text">V (k) V</dt>
					<dd>What stands in round brackets is counted, and the rest only has to stand around it.</dd>
					<dt class="word-text">#</dt>
					<dd>The start or the end of a word, as in # (v) or (a) #.</dd>
					<dt class="word-text">*</dt>
					<dd>Whole words, for instance to see how many syllables were lost.</dd>
					<dt>Counted</dt>
					<dd>
						Each word counts once. If it has the sound twice and different things became of it, each of them counts half. A program matched
						the sounds of the words with those of the old ones, so a few are wrong: <span class="word-text">∅</span> means that the sound is lost,
						and <span class="word-text">?</span> that the program could not read the spelling. Of two doubled consonants one often counts as lost,
						which ‘Only where: Single’ leaves out.
					</dd>
					<dt>Accents</dt>
					<dd>
						They are read off the spelling, like the syllables, and a word without a mark counts as not marked, not as one without an accent. In
						Palula and the Shina of Gilgit a mark says which half of a long vowel has the accent. More on both:
						<a href="https://dsal.uchicago.edu/dictionaries/soas/frontmatter/introduction.html">Turner’s introduction</a>,
						<a href="https://langsci-press.org/catalog/view/82/85/399-1">the grammar of Palula</a>.
					</dd>
				</dl>
			{/if}
		{/if}
	{/snippet}

	{#if view.failure}
		<QueryError error={view.failure} />
	{:else if !view.blank && !view.error}
		<div class="results" class:waiting={view.waiting} aria-busy={view.waiting}>
			{#if view.listing}<SoundWords {view} {find} {fromTable} />
			{:else if view.lines.length}<SoundOutcomes {view} {find} />
			{:else if !view.waiting}<p class="muted">No such words. A shorter group of sounds or fewer conditions may find some.</p>{/if}
		</div>
	{/if}

	{#snippet map()}
		<SoundsMap {view} {find} />
	{/snippet}
</ListAndMap>

<style>
	p {
		margin: 0;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	.asked {
		color: var(--ink);
	}
	.conditions,
	.examples,
	.more {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1rem;
	}
	.letters {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.3rem;
		padding: 0.2rem 0;
		font-size: 1.15rem;
		line-height: 28px;
	}
	.letters span {
		display: flex;
		gap: 0.15rem;
	}
	.letters button {
		min-width: 24px;
		text-align: left;
		color: var(--ink);
	}
	.letters button:hover,
	.letters [aria-pressed='true'] {
		color: var(--accent);
	}
	.conditions button span {
		color: var(--muted);
	}
	.examples [aria-pressed='true'] {
		color: var(--muted);
	}
	dl {
		display: grid;
		grid-template-columns: 74px minmax(0, 1fr);
		gap: 0.1rem 1rem;
		max-width: 48rem;
		margin: 0.5rem 0;
	}
	dt {
		color: var(--muted);
	}
	dt.word-text {
		color: var(--ink);
	}
	dd {
		margin: 0;
	}
	.results {
		min-height: 60dvh;
		padding-top: 0.3rem;
	}
	.waiting {
		opacity: 0.45;
	}
</style>
