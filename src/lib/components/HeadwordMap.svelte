<script lang="ts">
	// Beside the list of headwords: the languages in which the word lives on that is pointed at, or how
	// many of the listed words live on in each language. Below the map, the texts and languages that the
	// listed words are from.
	import { BRANCHES, branchOf } from '$lib/branches';
	import { EARLIEST } from '$lib/headwords';
	import type { HeadwordSearch, HeadwordView } from '$lib/headwordView.svelte';
	import { shadesOf } from '$lib/language';
	import type { LanguageListRow } from '$lib/types';
	import AreaMap, { type Bounds, type MapMark } from './AreaMap.svelte';

	let { view, onfind }: { view: HeadwordView; onfind: (search: HeadwordSearch) => void } = $props();

	const REGION: Bounds = [60, 98, 5.4, 40.4]; // up to the northernmost Iranian languages
	const number = (n: number) => n.toLocaleString('en');
	const words = (n: number) => `${number(n)} ${n === 1 ? 'word' : 'words'}`;
	let hot = $state<string | null>(null);

	interface Mark extends MapMark {
		of: LanguageListRow;
		value: number;
	}
	const places = $derived(
		(view.all?.below ?? []).flatMap((id) => {
			const of = view.languages.get(id)!;
			const [, , , long, lat, , time] = of;
			return time || long === null || lat === null ? [] : [{ id, long, lat, of }];
		})
	);
	const pointed = $derived(view.pointed);
	const cuts = $derived(pointed ? [] : shadesOf(places.map(({ id }) => view.living.get(id) ?? 0)));
	const shade = (i: number) => `--s${4 - cuts.length + i}`;
	const LONGEST = 21;
	const cut = (name: string) => (name.length > LONGEST ? `${name.slice(0, LONGEST - 1).trimEnd()}…` : name);
	const marks = $derived(
		places.map((place): Mark => {
			const [, name, , , , recorded] = place.of;
			const value = view.living.get(place.id) ?? 0;
			const size = recorded > 4000 ? 15 : recorded > 900 ? 14 : 13;
			if (!value) return { ...place, value, words: recorded, size, text: '', ink: '--a0', quiet: true };
			if (pointed) return { ...place, value, words: recorded, size, text: cut(name), ink: '--ink', fill: '--s3' };
			const step = cuts.filter((from) => value >= from).length;
			const near = step >= Math.min(2, cuts.length);
			return {
				...place,
				value,
				words: recorded,
				size,
				text: `${cut(name)} ${number(value)}`,
				parts: [`${cut(name)} `, number(value), ''],
				accent: near ? '--ink' : '--muted',
				ink: near ? '--ink' : '--muted',
				fill: shade(step),
				quiet: !near
			};
		})
	);
	const legend = $derived(
		cuts.length
			? [`under ${number(cuts[0])}`, ...cuts.map((from, i) => (cuts[i + 1] ? `${number(from)}–${number(cuts[i + 1] - 1)}` : `${number(from)} and more`))]
			: []
	);

	const SHOWN = 7;
	const languages = $derived(
		view.page.languages
			.map(({ id, name }, i) => ({ id, name, n: view.counts.languages[i] }))
			.filter(({ id, n }) => n || id === view.search.language)
			.sort((a, b) => b.n - a.n)
	);
	const choose = (key: 'language' | 'earliest', value: string) =>
		onfind({ ...view.search, [key]: view.search[key] === value ? '' : value });
</script>

<p class="shown" aria-live="off">
	{#if pointed}
		<span class="word-text">{pointed.word || '…'}</span>
		{#if pointed.gloss}‘{pointed.gloss}’{/if}
		<span class="muted">{pointed.count ? `lives on in ${pointed.count === 1 ? 'one language' : `${pointed.count} languages`}` : 'lives on nowhere'}</span>
	{:else}
		<span class="muted">How many of the {view.searching || view.letter ? 'listed' : 'old'} words live on in each language</span>
	{/if}
</p>
<div class="plate">
	<AreaMap
		{marks}
		names
		region={REGION}
		label="Map of the languages in which the listed words live on."
		bind:hot
		onpick={({ of: [, name] }) => onfind({ ...view.search, in: view.search.in === name ? '' : name })}
	>
		{#snippet tip({ of: [, name, clade], value })}
			{@const branch = BRANCHES[branchOf(clade)]?.name}
			<div>{name}{#if branch && branch !== name}<span class="muted">, {branch}</span>{/if}</div>
			{#if !pointed}<div class="muted">{value ? `${words(value)} of the list` : 'None of the list'}</div>{/if}
			<div class="again">Tap again to list what lives on in it</div>
		{/snippet}
	</AreaMap>
</div>
<ul class="legend" aria-hidden="true">
	{#each legend as text, i (text)}<li><i style:background="var({shade(i)})"></i>{text}</li>{/each}
</ul>
<div class="map-key">
	<section>
		<h2>Earliest text</h2>
		{#each EARLIEST as text, i (text)}
			<button class="row" aria-pressed={view.search.earliest === text} onclick={() => choose('earliest', text)}
				><span class="text">{text}</span><span class="n">{number(view.counts.earliest[i])}</span></button
			>
		{/each}
	</section>
	<section>
		<h2>Language</h2>
		{#each languages.slice(0, languages.length > SHOWN ? SHOWN - 1 : SHOWN) as { id, name, n } (id)}
			<button class="row" aria-pressed={view.search.language === id} onclick={() => choose('language', id)}
				><span class="text">{name}</span><span class="n">{number(n)}</span></button
			>
		{/each}
		{#if languages.length > SHOWN}<p class="muted">and {languages.length - SHOWN + 1} others</p>{/if}
	</section>
</div>

<style>
	p {
		margin: 0;
	}
	.shown {
		overflow: hidden;
		line-height: 28px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.shown .word-text {
		font-size: 1.12rem;
	}
	.plate {
		position: relative;
		flex: 1;
		min-height: 300px;
	}
	.legend {
		display: flex;
		gap: 0 1.2rem;
		height: 26px;
		margin: 0;
		padding: 0;
		overflow: hidden;
		color: var(--muted);
		font-size: 0.9rem;
		line-height: 26px;
		list-style: none;
	}
	.legend i {
		display: inline-block;
		width: 13px;
		height: 13px;
		margin-right: 5px;
		border-radius: 2px;
		transform: translateY(1.5px);
	}
	.map-key {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0 2rem;
		padding: 0.4rem 0 0.8rem;
	}
	.map-key .row {
		grid-template-columns: minmax(0, 1fr) auto;
	}
	.map-key button.row:hover .text {
		color: var(--accent);
	}
	.map-key p {
		line-height: 23px;
	}
	@media (max-width: 960px) {
		.shown {
			white-space: normal;
		}
		.plate {
			flex: none;
			height: min(120vw, 70dvh);
		}
		.map-key {
			padding-inline: 0;
			columns: auto;
		}
	}
</style>
