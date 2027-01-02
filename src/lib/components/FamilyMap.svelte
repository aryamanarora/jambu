<script lang="ts">
	// The map on the page of a word: what each language has made of it, in the colour of its meaning
	// or of what the sound laws say about it.
	import { base } from '$app/paths';
	import { COLOURS, groupColours } from '$lib/branches';
	import type { FamilyView, Spot, Value } from '$lib/familyView.svelte';
	import AreaMap, { type MapMark } from './AreaMap.svelte';

	let {
		view,
		head,
		own,
		onopen
	}: {
		view: FamilyView;
		/** the word that all these come from */
		head: string;
		/** the language of the word that the page is about, if that is one of them */
		own?: string;
		/** asks for all the words of a place, beside this element */
		onopen: (spot: Spot, anchor: HTMLElement) => void;
	} = $props();

	type Mark = MapMark & { spot: Spot };
	const marks = $derived(
		view.spots.map((spot): Mark => {
			const { id, long, lat, words, language } = spot;
			const word = view.shown(words);
			const many = language.lemma_count;
			const size = many > 4000 ? 16 : many > 900 ? 15 : 14;
			return { id, long, lat, words: many, size, text: word.word, name: spot.name, ...view.colours(word), spot };
		})
	);
	const SHOWN = 14;
	let all = $state(false);
	/** those with a colour of their own, and as many others as more than one language has */
	const listed = $derived.by(() => {
		const { groups } = view;
		const some = groups.filter(([value, n], i) => i < COLOURS || (n > 1 && i < SHOWN) || value === view.chosen);
		return all || groups.length < some.length + 2 ? groups : some;
	});
	const dialects = $derived(view.dialectCount);
	const SAYS = $derived({
		regular: 'as the laws give it',
		other: `as they give it from ${view.laws?.lab?.other}`,
		known: 'an exception with a reason',
		open: 'unexplained',
		changed: 'the law changed it',
		against: 'it does not follow the law'
	});
	/** the laws that were at work in the most languages, and the others when somebody asks */
	const MOST = 10;
	let every = $state(false);
	const steps = $derived.by(() => {
		const { steps, law } = view;
		if (every || steps.length <= MOST + 2) return steps;
		const least = steps.map(({ n }) => n).sort((a, b) => b - a)[MOST - 1];
		return steps.filter((step) => step.n > least || step.law.id === law || (step.n === least && least > 1));
	});
	/** the card of a law */
	let reading = $state.raw<(typeof view.steps)[number] | null>(null);

	let spot = $state<HTMLElement>();
	function openAt(mark: Mark, x: number, y: number) {
		if (!spot) return;
		spot.style.translate = `${x}px ${y}px`;
		onopen(mark.spot, spot);
	}
	const key = (value: Value) => (typeof value === 'string' ? `=${value}` : value.name);
</script>

<div class="map-spread">
	<div class="map-plate" class:small={marks.length < 5}>
		<AreaMap
			{marks}
			{own}
			focus={marks.map((mark) => mark.id)}
			label="Map of the words that come from {head}. All of them are listed below."
			bind:hot={view.hot}
			onpick={openAt}
		>
			{#snippet tip({ spot })}
				<div>
					{spot.name}{#if spot.id !== spot.language.id}<span class="muted">, {spot.language.name}</span>{/if}
				</div>
				{#each spot.words.slice(0, 6) as word (word.lemma.id)}
					<div><span class="word-text">{word.word}</span>{#if word.gloss}<span class="muted">{' '}‘{word.gloss.length > 70 ? `${word.gloss.slice(0, 70).trimEnd()}…` : word.gloss}’</span>{/if}</div>
				{/each}
				{#if spot.words.length > 6}<div class="muted">and {spot.words.length - 6} more</div>{/if}
				<div class="again">Tap again for their sources</div>
			{/snippet}
		</AreaMap>
		<span class="spot" bind:this={spot}></span>
	</div>

	<div class="map-key">
		{#if view.lawful}
			<p class="choice" role="group" aria-label="What the colours stand for">
				<button aria-pressed={view.by === 'meaning'} onclick={() => view.colourBy('meaning')}>Meaning today</button>
				<button aria-pressed={view.by === 'laws'} onclick={() => view.colourBy('laws')}>Sound laws</button>
			</p>
		{:else}
			<h2>Meaning today</h2>
		{/if}
		{#each listed as [value, n] (key(value))}
			{@const place = view.placeOf(value)}
			<button class="row" aria-pressed={view.chosen === value} onclick={() => view.pick(value)}>
				<i style:background="var({groupColours(view.chosen === value && place >= COLOURS ? 0 : place).fill})"></i>
				<span class="text" title={typeof value === 'string' ? undefined : value.name}>{typeof value === 'string' ? SAYS[value] : value.name}</span>
				<span class="n">{n}</span>
			</button>
			{#if view.chosen === value && typeof value !== 'string' && value.concept !== null}
				<a class="entry" href="{base}/concepts/{value.concept}">Other words for it</a>
			{/if}
		{/each}
		{#if listed.length < view.groups.length}
			<button class="all" onclick={() => (all = true)}>and {view.groups.length - listed.length} more</button>
		{/if}
		{#if view.chosen !== null}<button class="all" onclick={() => (view.chosen = null)}>Show all</button>{/if}
		{#if view.by === 'laws'}
			{#if !view.laws}<p class="note">Running the sound laws…</p>{/if}
			{#if view.steps.length}
				<h2 class="laws">The laws, and where each was at work</h2>
				{#each steps as step (step.law.id)}
					{@const { law, n } = step}
					<button class="row law" aria-pressed={view.law === law.id} title={law.name} onclick={() => view.pickLaw(law.id)}>
						<span class="text">{law.name}</span>
						<span class="n">{n}</span>
					</button>
					{#if view.law === law.id}
						<button class="all" onclick={() => (reading = step)}>Read or change it</button>
					{/if}
				{/each}
				{#if steps.length < view.steps.length}<button class="all" onclick={() => (every = true)}>{view.steps.length - steps.length} more laws</button>{/if}
			{/if}
		{/if}
		{#if dialects}
			<p class="note">
				<button class="all" aria-pressed={view.withDialects} onclick={() => (view.withDialects = !view.withDialects)}
					>{view.withDialects ? 'Without the dialects' : dialects === 1 ? 'Show its dialect too' : `Show ${dialects} dialects too`}</button
				>
			</p>
		{/if}
	</div>
</div>

{#if reading && view.laws}
	{@const { LawCard } = view.laws}
	{#key reading}<LawCard part={reading.part} law={reading.law} onclose={() => (reading = null)} />{/key}
{/if}

<style>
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
	.again {
		display: none;
		color: var(--accent);
	}
	@media (hover: none) {
		.again {
			display: block;
		}
	}
	.laws {
		margin-top: 0.6rem;
	}
	.map-key .law {
		grid-template-columns: minmax(0, 1fr) auto;
	}
	.law + .all {
		display: block;
		padding-left: 1rem;
	}
	.note .all {
		line-height: inherit;
	}
</style>
