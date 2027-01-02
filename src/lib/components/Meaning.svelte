<script lang="ts">
	// The page of a meaning: a map with the word of every language in the colour of the older word that
	// it comes from, those older words beside it, and below how the meaning changed, since when its words
	// are written down and the words of every language. The map can show one change of meaning instead
	// (?was= an old word).
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import { page } from '$app/state';
	import { groupColours } from '$lib/branches';
	import { meaningName, type MeaningWord, type Origin, type PackedMeaning } from '$lib/meaning';
	import { MeaningView } from '$lib/meaningView.svelte';
	import AreaMap, { type MapMark } from './AreaMap.svelte';
	import MeaningChanges from './MeaningChanges.svelte';
	import MeaningTimes from './MeaningTimes.svelte';
	import MeaningWords from './MeaningWords.svelte';
	import WordsCard from './WordsCard.svelte';

	let { data }: { data: PackedMeaning } = $props();

	// a finished page knows nothing of the address behind its question mark
	let mounted = $state(false);
	onMount(() => (mounted = true));
	// the map stays as it is moved, but what was chosen belongs to one meaning
	const view = $derived(new MeaningView(data, () => (mounted ? page.url.searchParams.get('was') : null)));
	const { meaning, living } = $derived(view);
	const { origins, words } = $derived(meaning);
	const { change, changed } = $derived(view);
	const name = $derived(meaningName(meaning.name));
	const count = (n: number, one: string) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;

	let everyOrigin = $state(false);
	let open = $state<{ word: MeaningWord; anchor: HTMLElement } | null>(null);
	$effect.pre(() => {
		void data.id;
		everyOrigin = false;
		open = null;
	});

	type Mark = MapMark & { of: MeaningWord };
	const marks = $derived(
		living
			.filter(({ language }) => language.lat !== null && language.long !== null)
			.map((word): Mark => {
				const { id, long, lat, words, name } = word.language;
				const size = words > 4000 ? 16 : words > 900 ? 15 : 14;
				const now = changed.get(id);
				const open = !now && word.known === 'guessed';
				return { id, long: long!, lat: lat!, words, size, text: now?.word ?? word.word, name, open, of: word, ...view.colours(word) };
			})
	);
	const unknown = $derived(living.filter((word) => word.origin < 0).length);
	const today = $derived(origins.map((origin, i) => ({ origin, i })).filter(({ origin }) => origin.languages));
	/** As many origins are listed at first beside the map, and below it, where a phone has them. */
	const [BESIDE, BELOW] = [16, 8];
	const listed = $derived(everyOrigin || today.length <= BESIDE + 2 ? today : today.filter(({ i }, k) => k < BESIDE || i === view.chosen));
	const below = $derived(everyOrigin || today.length <= BELOW + 2 ? listed : listed.filter(({ i }, k) => k < BELOW || i === view.chosen));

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
				<AreaMap {marks} label="Map of the words for ‘{name}’, coloured by their origin. All of them are listed below." bind:hot={view.hot} onpick={openAt}>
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
					{#each listed as one (one.i)}
						{@const { origin, i } = one}
						<button
							class="row"
							class:beside={!below.includes(one)}
							aria-pressed={view.chosen === i}
							title={origin.gloss || undefined}
							onclick={() => (view.chosen = view.chosen === i ? null : i)}
						>
							<i style:background="var({groupColours(i).fill})"></i>
							<span class="text"><span class="word-text">{origin.word}</span>{#if origin.gloss}<span class="muted">{' '}‘{origin.gloss}’</span>{/if}</span>
							<span class="n">{origin.languages}</span>
						</button>
						{#if view.chosen === i && origin.id}<a class="entry" href="{base}/entries/{origin.id}">Open its entry</a>{/if}
					{/each}
					{#if below.length < today.length}
						<button class="all" class:below={listed.length === today.length} onclick={() => (everyOrigin = true)}
							>and <span class="beside">{today.length - listed.length}</span><span class="below">{today.length - below.length}</span> more</button
						>
					{/if}
					{#if unknown}
						<p class="row unknown"><i></i><span>Not known yet</span><span class="n">{unknown}</span></p>
					{/if}
					{#if view.chosen !== null}<button class="all" onclick={() => (view.chosen = null)}>Show all origins</button>{/if}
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
		<div class="folds">{#key meaning.id}<MeaningTimes times={meaning.times} {origins} />{/key}</div>
	{/if}

	<MeaningWords {view} {name} onopen={(word, anchor) => (open = { word, anchor })} />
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
	/* a phone begins with fewer origins, because there the key stands between the map and the rest */
	.map-key .below {
		display: none;
	}
	@media (max-width: 760px) {
		.map-key .beside {
			display: none;
		}
		.map-key .below {
			display: inline;
		}
	}
</style>
