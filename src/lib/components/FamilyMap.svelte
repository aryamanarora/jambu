<script lang="ts">
	// The map on the page of a word: what each language has made of it, in the colour of its meaning
	// or of what became of one of its sounds.
	import { base } from '$app/paths';
	import { COLOURS, groupColours } from '$lib/branches';
	import { around } from '$lib/family';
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
			const { ink, fill, quiet } = view.colours(word);
			const many = language.lemma_count;
			const size = many > 4000 ? 16 : many > 900 ? 15 : 14;
			const mark = { id, long, lat, words: many, size, text: word.word, name: spot.name, fill, quiet, spot };
			if (view.by === 'meaning' || quiet) return { ...mark, ink };
			return { ...mark, ink: '--ink', parts: around(word, view.sound), accent: ink };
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
	const seg = $derived(view.family.sounds.find(({ idx }) => idx === view.sound)?.seg ?? '');

	let spot = $state<HTMLElement>();
	function openAt(mark: Mark, x: number, y: number) {
		if (!spot) return;
		spot.style.translate = `${x}px ${y}px`;
		onopen(mark.spot, spot);
	}
	const key = (value: Value) => (typeof value === 'string' ? `=${value}` : value.name);
</script>

{#snippet sound(value: string)}
	{#if value}<span class="word-text">{value}</span>{:else}<em>lost</em>{/if}
{/snippet}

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
		{#if view.aligned}
			<p class="choice" role="group" aria-label="What the colours stand for">
				<button aria-pressed={view.by === 'meaning'} onclick={() => view.colourBy('meaning')}>Meaning</button>
				<button aria-pressed={view.by === 'sound'} onclick={() => view.colourBy('sound')}>Sound</button>
			</p>
		{/if}
		{#if view.by === 'meaning'}
			<h2>What it means today</h2>
		{:else}
			<h2>What became of the sound <span class="word-text">{seg}</span></h2>
			<p class="sounds" role="group" aria-label="The sounds of {head}">
				{#each view.family.sounds as { idx, seg } (idx)}
					<button class="word-text" aria-pressed={idx === view.sound} onclick={() => view.press(idx)}>{seg}</button>
				{/each}
			</p>
		{/if}
		{#each listed as [value, n] (key(value))}
			{@const place = view.placeOf(value)}
			<button class="row" aria-pressed={view.chosen === value} onclick={() => view.pick(value)}>
				<i style:background="var({groupColours(view.chosen === value && place >= COLOURS ? 0 : place).fill})"></i>
				<span class="text" title={typeof value === 'string' ? undefined : value.name}
					>{#if typeof value === 'string'}{@render sound(value)}{:else}{value.name}{/if}</span
				>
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
		<p class="note">
			Counted in languages of today. Choose a language for all its words and their sources.
			{#if dialects}
				<button class="all" aria-pressed={view.withDialects} onclick={() => (view.withDialects = !view.withDialects)}
					>{view.withDialects ? 'Without the dialects' : dialects === 1 ? 'Show its dialect too' : `Show ${dialects} dialects too`}</button
				>
			{/if}
		</p>
	</div>
</div>

<style>
	.map-plate.small {
		height: clamp(300px, 46dvh, 460px);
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
	.again {
		display: none;
		color: var(--accent);
	}
	@media (hover: none) {
		.again {
			display: block;
		}
	}
	.choice,
	.sounds {
		margin: 0;
	}
	.choice button,
	.sounds button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--muted);
		font: inherit;
		line-height: 26px;
		cursor: pointer;
	}
	.choice button {
		margin-right: 0.9rem;
	}
	.sounds button {
		min-width: 1.4em;
		padding: 0 0.28em;
		color: var(--ink);
		font-family: var(--font-serif);
		font-size: 1.1rem;
	}
	.sounds {
		margin-left: -0.3em;
	}
	.choice button:hover,
	.sounds button:hover,
	.choice button[aria-pressed='true'],
	.sounds button[aria-pressed='true'] {
		color: var(--accent);
	}
	.note .all {
		line-height: inherit;
	}
	@media (max-width: 760px) {
		.choice button,
		.sounds button {
			line-height: 36px;
		}
		.sounds button {
			min-width: 2.1em;
		}
	}
</style>
