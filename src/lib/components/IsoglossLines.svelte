<script lang="ts">
	// Small maps of the sounds or meanings that draw the clearest lines between the languages. With a
	// chosen language they show where others have the same as it.
	import { base } from '$app/paths';
	import { boxAround, type Box } from '$lib/areas';
	import { groupColours } from '$lib/branches';
	import { corners, type Bounds } from '$lib/coast';
	import type { Feature } from '$lib/isoglosses';
	import { LOST, type IsoglossView } from '$lib/isoglossView.svelte';
	import { areasFor } from '$lib/mapPaint';
	import SmallMap from './SmallMap.svelte';

	let { view }: { view: IsoglossView } = $props();

	const HERE: Bounds = [65.8, 97.2, 5.6, 39];
	const MORE = 24;
	const number = (n: number) => n.toLocaleString('en');
	const by = $derived(view.search.by ? 'meanings' : 'sounds');
	const own = $derived(view.grouped ? undefined : view.units[view.chosen]);
	/** They all show the same part of the map, so that they can be compared: as much of it as the languages need. */
	const part = $derived.by((): Box => {
		const [left, top, right, bottom] = corners(HERE);
		const [from, high, to, low] = boxAround(areasFor(view.onMap));
		return [Math.max(left, from - 6), Math.max(top, high - 6), Math.min(right, to + 6), Math.min(bottom, low + 6)];
	});

	const SHOWN = 4;
	function mapOf(feature: Feature) {
		const groups = view.groupsOf(feature);
		const cellOf = (place: number) => feature.cells[place]?.to[0][0];
		const its = own && view.ownPlace >= 0 ? cellOf(view.ownPlace) : undefined;
		const place = new Map(groups.map(({ outcome }, i) => [outcome, i]));
		const fill = (outcome: number) => (its === undefined ? groupColours(place.get(outcome)!).fill : outcome === its ? '--s4' : '--a0');
		return {
			languages: view.onMap.flatMap(({ id, long, lat, place }) => {
				const outcome = cellOf(place);
				return outcome === undefined ? [] : [{ id, long, lat, outcome, fill: fill(outcome) }];
			}),
			legend: groups
				.map(({ outcome, languages }, i) => ({
					word: feature.outcomes[outcome].word || LOST,
					count: languages.length,
					own: outcome === its,
					ink: its === undefined ? groupColours(i).ink : outcome === its ? '--accent' : '--muted'
				}))
				.sort((a, b) => Number(b.own) - Number(a.own))
				.slice(0, SHOWN),
			/** where the outcome of the chosen language ends */
			border(a: { outcome: number }, b: { outcome: number }) {
				if (a.outcome === b.outcome || (its !== undefined && a.outcome !== its && b.outcome !== its)) return null;
				return { colour: '--ink', width: 1.8 };
			}
		};
	}
	const maps = $derived(view.lines.slice(0, view.maps).map(({ feature }) => ({ feature, ...mapOf(feature) })));
	const left = $derived(view.lines.length - maps.length);
	const next = $derived(Math.min(left, MORE));
	const href = ({ id, name }: Feature) => (id ? `${base}/concepts/${id}` : view.link({ sound: name }));
</script>

<section class="map-below" id="lines">
	<header>
		<h2>{own ? `Where ${own.name} goes with others` : 'The clearest lines'}</h2>
		<p class="muted">
			{#if own}
				Purple: the languages that have the same as {own.name}. First the {by} for which these are close together. Choose one for its large map.
			{:else}
				First the {by} for which neighbours mostly have the same, but any two languages often do not, with the number of languages. Choose one for
				its large map.
			{/if}
		</p>
	</header>
	<div class="maps">
		{#each maps as { feature, languages, legend, border } (feature.name)}
			<a href={href(feature)} aria-current={feature === view.feature}>
				<SmallMap {languages} {border} {part} />
				<span class="name" class:word-text={!feature.id}>{feature.name}</span>
				<span class="legend">
					{#each legend as { word, count, ink } (word)}
						<span><span class="word-text" style:color="var({ink})">{word}</span><span class="n">{count}</span></span>{' '}
					{/each}
				</span>
			</a>
		{/each}
	</div>
	{#if left > 0}
		<button class="more" onclick={() => (view.maps += MORE)}>Show {next < left ? `${next} of the other ${number(left)}` : `the other ${number(left)}`}</button>
	{/if}
</section>

<style>
	.maps {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
		gap: 1.3rem 1.4rem;
	}
	.maps > a {
		display: flex;
		flex-direction: column;
		min-width: 0;
		color: var(--ink);
		text-decoration: none;
	}
	.name {
		margin-top: 0.2rem;
		font-size: 1.12rem;
		line-height: 24px;
	}
	.maps > a:hover .name,
	[aria-current='true'] .name {
		color: var(--accent);
	}
	/* one line, of as many as there is room for */
	.legend {
		height: 24px;
		overflow: hidden;
		line-height: 24px;
	}
	.legend > span {
		margin-right: 0.6rem;
		white-space: nowrap;
	}
	.n {
		margin-left: 3px;
		color: var(--muted);
		font-size: 0.86rem;
		font-variant-numeric: lining-nums tabular-nums;
	}
	.more {
		margin-top: 0.9rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		line-height: 32px;
		cursor: pointer;
	}
	@media (max-width: 760px) {
		.maps {
			grid-template-columns: 1fr 1fr;
			gap: 1rem;
		}
	}
</style>
