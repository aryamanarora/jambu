<script lang="ts">
	// The page of a meaning: a map with the word of every language in the colour of the older word that
	// it comes from, those older words beside it, and below how the meaning changed and every language
	// with all its words. The map can show one change of meaning instead (?was= an old word).
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import { page } from '$app/state';
	import { BRANCHES, branchName, branchOf, COLOURS, groupColours } from '$lib/branches';
	import { spelledLike, startsWord } from '$lib/match';
	import { changeOf, meaningName, unpackMeaning, type MeaningWord, type Origin, type PackedMeaning } from '$lib/meaning';
	import AreaMap, { type MapMark } from './AreaMap.svelte';
	import FieldSearch from './FieldSearch.svelte';
	import MeaningChanges from './MeaningChanges.svelte';
	import MeaningTimes from './MeaningTimes.svelte';
	import WordsCard from './WordsCard.svelte';

	let { data }: { data: PackedMeaning } = $props();

	const meaning = $derived(unpackMeaning(data));
	const name = $derived(meaningName(meaning.name));
	const { origins, words } = $derived(meaning);
	const count = (n: number, one: string) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;

	const nothing = { language: '', word: '', origin: '' };
	let search = $state({ ...nothing });
	/** the origin whose words are shown alone */
	let chosen = $state<number | null>(null);
	let hot = $state<string | null>(null);
	let everyOrigin = $state(false);
	let open = $state<{ word: MeaningWord; anchor: HTMLElement } | null>(null);
	// the map stays as it is moved, but what was chosen belongs to one meaning
	$effect.pre(() => {
		void data.id;
		search = { ...nothing };
		chosen = open = null;
		everyOrigin = false;
	});

	// a finished page knows nothing of the address behind its question mark
	let mounted = $state(false);
	onMount(() => (mounted = true));
	/** the change of meaning that the map shows, and what became of its old words in each language */
	const change = $derived.by(() => {
		const was = mounted && page.url.searchParams.get('was');
		return was ? changeOf(meaning.before, was) : undefined;
	});
	const changed = $derived(
		new Map((change?.words ?? []).flatMap(({ now }, old) => now.map(({ language, word }) => [language, { word, old }] as const)).reverse())
	);

	const fits = $derived.by(() => {
		const language = search.language.trim() && startsWord(search.language);
		const word = search.word.trim() && spelledLike(search.word);
		const origin = search.origin.trim() && spelledLike(search.origin);
		return (w: MeaningWord) =>
			(!language || language(`${w.language.name} ${branchName(w.language.clade)}`)) &&
			(!word || [w, ...w.others].some((one) => word(one.word))) &&
			(!origin || (w.origin >= 0 && !!origin(origins[w.origin].word)));
	});

	/** Words of one origin have its colour, and so have the areas of their languages. */
	function colours(word: MeaningWord): { ink: string; fill?: string; quiet?: boolean } {
		const unknown = word.origin < 0;
		if (change) {
			const now = fits(word) && changed.get(word.language.id);
			return now ? groupColours(now.old) : { ink: '--muted', fill: unknown ? undefined : '--a0', quiet: true };
		}
		if (unknown || !fits(word) || (chosen !== null && word.origin !== chosen))
			return { ink: '--muted', fill: unknown ? undefined : '--a0', quiet: true };
		// one that has no colour of its own takes the first while it is shown alone
		return groupColours(chosen === null || word.origin < COLOURS ? word.origin : 0);
	}

	type Mark = MapMark & { of: MeaningWord };
	const living = $derived(words.filter(({ language }) => !language.old));
	const marks = $derived(
		living
			.filter(({ language }) => language.lat !== null && language.long !== null)
			.map((word): Mark => {
				const { id, long, lat, words, name } = word.language;
				const size = words > 4000 ? 16 : words > 900 ? 15 : 14;
				const now = changed.get(id);
				const open = !now && word.known === 'guessed';
				return { id, long: long!, lat: lat!, words, size, text: now?.word ?? word.word, name, open, of: word, ...colours(word) };
			})
	);
	const unknown = $derived(living.filter((word) => word.origin < 0).length);
	const today = $derived(origins.map((origin, i) => ({ origin, i })).filter(({ origin }) => origin.languages));
	const SHOWN = 16;
	const listed = $derived(everyOrigin || today.length <= SHOWN + 2 ? today : today.filter(({ i }, k) => k < SHOWN || i === chosen));

	/** the old languages first, and then the living ones by their branches */
	const groups = $derived.by(() => {
		const byOrigin = (a: MeaningWord, b: MeaningWord) =>
			(a.origin < 0 ? 1e6 : a.origin) - (b.origin < 0 ? 1e6 : b.origin) || a.language.name.localeCompare(b.language.name);
		return [
			{ title: 'Old languages', words: words.filter(({ language }) => language.old) },
			...BRANCHES.map(({ name: title }, i) => ({ title, words: living.filter(({ language }) => branchOf(language.clade) === i) }))
		]
			.map(({ title, words }) => ({ title, words: words.filter(fits).sort(byOrigin) }))
			.filter(({ words }) => words.length);
	});
	/** the word of the largest language of today that has the commonest origin */
	const example = $derived.by(() => {
		const known = ({ origin, language }: MeaningWord) => (origin === 0 ? 2 : 0) + (language.old ? 0 : 1);
		return [...words].sort((a, b) => known(b) - known(a) || b.language.words - a.language.words)[0];
	});
	const loans = $derived(words.some((word) => word.loan || word.others.some((other) => other.loan)));

	let spot = $state<HTMLElement>();
	function openAt(mark: Mark, x: number, y: number) {
		if (!spot) return;
		spot.style.translate = `${x}px ${y}px`;
		open = { word: mark.of, anchor: spot };
	}

	/** Where a word comes from, in words. */
	function story(word: MeaningWord): { before: string; origin?: Origin } {
		const origin = origins[word.origin];
		const maybe = word.known === 'guessed';
		const own = !origin || (origin.group && origin.word === word.word); // the group is named after this very word
		if (!word.loan) {
			if (own) return { before: 'Not linked to an older word yet' };
			return { before: origin.group ? (maybe ? 'Probably goes with' : 'Goes with') : maybe ? 'Probably from' : 'From', origin };
		}
		const giver = word.giver === '?' ? (own ? 'A loan. Its source is not linked yet' : 'A loan') : word.giver ? `A loan from ${word.giver}` : 'A loan from';
		if (own) return { before: giver };
		return { before: word.giver ? `${giver}, ${origin.group ? 'listed with' : maybe ? 'probably going back to' : 'going back to'}` : giver, origin };
	}
</script>

{#snippet arrow()}<span class="loan" title="a loan">←</span>{/snippet}

<article>
	<div class="map-head">
		<h1>‘{name}’</h1>
		<p class="facts">
			{count(words.length, 'language')}, {count(meaning.forms, 'word')}{origins.length ? `, ${count(origins.length, 'origin')}` : ''}
		</p>
		{#if meaning.definition}<p class="definition">{meaning.definition}</p>{/if}
	</div>

	{#if marks.length}
		<div class="map-spread">
			<div class="map-plate">
				<AreaMap {marks} label="Map of the words for ‘{name}’, coloured by their origin. All of them are listed below." bind:hot onpick={openAt}>
					{#snippet tip({ of: word, text })}
						{@const now = change && changed.get(word.language.id)}
						{@const { before, origin } = now ? { before: 'From', origin: change.words[now.old] } : story(word)}
						<div><span class="word-text">{text}</span> {word.language.name}</div>
						<div class="muted">
							{before}
							{#if origin}<span class="word-text">{origin.word}</span>{#if origin.gloss}{' '}‘{origin.gloss}’{/if}{/if}
						</div>
						{#if word.others.length}
							<div class="muted">Also <span class="word-text">{word.others.map((other) => other.word).join(', ')}</span></div>
						{/if}
						<div class="again">Tap again for all its words</div>
					{/snippet}
				</AreaMap>
				<span class="spot" bind:this={spot}></span>
			</div>

			<div class="map-key">
				{#if change}
					<h2>‘{change.name}’ became ‘{name}’</h2>
					{#each change.words as old, i (old)}
						<a class="row" href="{base}/entries/{old.id}">
							<i style:background="var({groupColours(i).fill})"></i>
							<span class="text"><span class="word-text">{old.word}</span><span class="muted">{' '}‘{old.gloss}’</span></span>
							<span class="n">{old.now.length}</span>
						</a>
					{/each}
					<a class="all" href="{base}/concepts/{meaning.id}">Show where all words come from</a>
					<p class="note">The map shows the {change.languages} languages in which an old word for ‘{change.name}’ now means ‘{name}’.</p>
				{:else}
					<h2>Where the words come from</h2>
					{#each listed as { origin, i } (i)}
						<button class="row" aria-pressed={chosen === i} title={origin.gloss || undefined} onclick={() => (chosen = chosen === i ? null : i)}>
							<i style:background="var({groupColours(i).fill})"></i>
							<span class="text"><span class="word-text">{origin.word}</span>{#if origin.gloss}<span class="muted">{' '}‘{origin.gloss}’</span>{/if}</span>
							<span class="n">{origin.languages}</span>
						</button>
						{#if chosen === i && origin.id}<a class="entry" href="{base}/entries/{origin.id}">Open its entry</a>{/if}
					{/each}
					{#if listed.length < today.length}
						<button class="all" onclick={() => (everyOrigin = true)}>and {today.length - listed.length} more</button>
					{/if}
					{#if unknown}
						<p class="row unknown"><i></i><span>Not known yet</span><span class="n">{unknown}</span></p>
					{/if}
					{#if chosen !== null}<button class="all" onclick={() => (chosen = null)}>Show all origins</button>{/if}
					<p class="note">
						Choose an origin to see it alone, or a language to see all its words. A hollow dot means that the origin is guessed from
						the spelling.
					</p>
				{/if}
			</div>
		</div>
	{/if}

	{#if meaning.before.length || meaning.after.length}
		{#key meaning.id}<MeaningChanges {name} before={meaning.before} after={meaning.after} />{/key}
	{/if}

	{#if meaning.times.length}
		{#key meaning.id}<MeaningTimes times={meaning.times} {origins} />{/key}
	{/if}

	<section class="map-below">
		<header>
			<h2>Every language</h2>
			<p class="muted">The best recorded word first.{#if loans}{' '}{@render arrow()} marks a loan.{/if}</p>
		</header>
		{#if words.length > 12}
			<FieldSearch
				label="Search the words for ‘{name}’"
				bind:values={search}
				fields={[
					{ key: 'language', label: 'Language or branch', hint: 'Marathi' },
					{ key: 'word', label: 'Word', hint: example.word },
					{ key: 'origin', label: 'Old word it comes from', hint: origins[0]?.word ?? '', more: true }
				]}
			/>
		{/if}
		<div class="index-columns">
			{#each groups as { title, words } (title)}
				<div>
					<h3>{title} <span class="n">{words.length}</span></h3>
					{#each words as word (word.language.id)}
						{@const { ink, quiet } = colours(word)}
						<!-- svelte-ignore a11y_no_static_element_interactions (it only shows the same language on the map) -->
						<div class="line" class:hot={hot === word.language.id} onpointerenter={() => (hot = word.language.id)} onpointerleave={() => (hot = null)}>
							<a href="{base}/languages/{word.language.id}">{word.language.name}</a>
							<button onclick={(event) => (open = { word, anchor: event.currentTarget })}
								>{#if word.loan}{@render arrow()}{/if}<span class="word-text" class:quiet style:color={quiet || ink === '--ink' ? undefined : `var(${ink})`}
									>{word.word}</span
								>{#each word.others as other}<span class="muted">, {#if other.loan}{@render arrow()}{/if}<span class="word-text">{other.word}</span></span
									>{/each}</button
							>
						</div>
					{/each}
				</div>
			{/each}
		</div>
		{#if !groups.length}<p class="muted">No language has such a word.</p>{/if}
	</section>
</article>

{#if open}
	{#key open}
		<WordsCard
			meaning={meaning.id}
			{name}
			language={open.word.language}
			first={[open.word, ...open.word.others].map((one) => one.word)}
			anchor={open.anchor}
			onclose={() => (open = null)}
		/>
	{/key}
{/if}

<style>
	article {
		padding-bottom: 4rem;
	}
	.spot {
		position: absolute;
		top: 0;
		left: 0;
		width: 1px;
		height: 1px;
		pointer-events: none;
	}
	.entry {
		display: block;
		padding-left: 21px;
		line-height: 23px;
	}
	.row.unknown {
		color: var(--muted);
	}
	.unknown i {
		border: 1px solid var(--border-strong);
	}
	.again {
		display: none;
		color: var(--accent);
	}
	@media (hover: none) {
		.again {
			display: block;
		}
	}
</style>
