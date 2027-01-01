<script lang="ts">
	// A map with a number for each language: the higher it is, the darker the land around the language.
	import { BRANCHES, branchOf } from '$lib/branches';
	import { roundSteps, stepNames } from '$lib/language';
	import type { Bounds } from '$lib/coast';
	import type { LanguageListRow } from '$lib/types';
	import AreaMap, { type MapMark } from './AreaMap.svelte';

	let {
		languages,
		counts,
		plain = false,
		unit = '',
		focus,
		own = focus?.length === 1 ? focus[0] : undefined,
		label,
		says,
		again,
		onpick
	}: {
		/** Of these the living ones with a place are on the map. If most of what is counted is from
		 *  languages that nobody speaks today, the map has all that are counted, but no areas: how far an
		 *  old language reached is not known here. */
		languages: LanguageListRow[];
		/** by the ids of the languages */
		counts: Map<string, number>;
		/** shows only which languages have a number at all */
		plain?: boolean;
		/** what stands after the numbers of the legend */
		unit?: string;
		/** Moves in on these languages, and names their neighbours. */
		focus?: string[];
		/** has a line around its area */
		own?: string;
		/** what the map shows, for those who do not see it */
		label: string;
		/** what is said of a language with this number, if anything */
		says: (n: number, id: string) => string;
		/** what a click or a second tap on a language does */
		again: string;
		onpick: (language: LanguageListRow) => void;
	} = $props();

	interface Mark extends MapMark {
		of: LanguageListRow;
		value: number;
	}
	const REGION: Bounds = [60, 98, 5.4, 40.4]; // up to the northernmost Iranian languages
	const LONGEST = 21;
	const number = (n: number) => n.toLocaleString('en');
	const cut = (name: string) => (name.length > LONGEST ? `${name.slice(0, LONGEST - 1).trimEnd()}…` : name);
	let hot = $state<string | null>(null);

	const LIVING = 0;
	const OLD = 1; // and not reconstructed
	const old = $derived.by(() => {
		const sums = [0, 0, 0];
		for (const [id, , , long, , , time] of languages) if (long !== null) sums[time] += counts.get(id) ?? 0;
		return sums[OLD] > sums[LIVING];
	});
	const places = $derived(
		languages.flatMap((of) => {
			const [id, , , long, lat, , time] = of;
			const shown = old ? time !== 2 && counts.has(id) : time === LIVING;
			return !shown || long === null || lat === null ? [] : [{ id, long, lat, of, open: time === OLD }];
		})
	);
	const [west, east, south, north] = REGION;
	const inSight = $derived(places.filter(({ id, long, lat }) => counts.has(id) && long > west && long < east && lat > south && lat < north));
	const cuts = $derived(plain ? [] : roundSteps(inSight.map(({ id }) => counts.get(id)!)));
	const shade = (i: number) => `--s${4 - cuts.length + i}`;
	const marks = $derived(
		places.map((place): Mark => {
			const [, name, , , , words] = place.of;
			const value = counts.get(place.id) ?? 0;
			const mark = { ...place, value, words, size: words > 4000 ? 15 : words > 900 ? 14 : 13 };
			if (!value) return { ...mark, text: cut(name), ink: '--muted', quiet: true, aside: true };
			if (plain) return { ...mark, text: cut(name), ink: '--ink', fill: old ? undefined : '--s3' };
			const step = cuts.filter((from) => value >= from).length;
			const near = step >= Math.min(2, cuts.length);
			return {
				...mark,
				text: `${cut(name)} ${number(value)}`,
				parts: [`${cut(name)} `, number(value), ''],
				accent: near ? '--ink' : '--muted',
				ink: near ? '--ink' : '--muted',
				fill: old ? undefined : shade(step),
				quiet: !near
			};
		})
	);
	const legend = $derived(old ? [] : stepNames(cuts, unit));
</script>

<div class="plate">
	<AreaMap {marks} names region={REGION} {focus} {own} {label} bind:hot onpick={({ of }) => onpick(of)}>
		{#snippet tip({ of: [id, name, clade], value })}
			{@const said = says(value, id)}
			{@const branch = BRANCHES[branchOf(clade)]?.name}
			<div>{name}{#if branch && branch !== name}<span class="muted">, {branch}</span>{/if}</div>
			{#if said}<div class="muted">{said}</div>{/if}
			<div class="again">{again}</div>
		{/snippet}
	</AreaMap>
</div>
<ul aria-hidden="true">
	{#each legend as text, i (text)}<li><i style:background="var({shade(i)})"></i>{text}</li>{/each}
</ul>

<style>
	.plate {
		position: relative;
		flex: 1;
		min-height: 300px;
	}
	ul {
		display: flex;
		flex: none;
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
	i {
		display: inline-block;
		width: 13px;
		height: 13px;
		margin-right: 5px;
		border-radius: 2px;
		transform: translateY(1.5px);
	}
	@media (max-width: 960px) {
		.plate {
			flex: none;
			height: min(120vw, 70dvh);
		}
	}
</style>
