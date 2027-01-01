<script lang="ts">
	// The large map of the isoglosses with its key: all languages at once, in colours that are the more
	// alike the closer two of them are; how close all are to one of them; or which of them have a sound law.
	import { goto } from '$app/navigation';
	import { base } from '$app/paths';
	import { cladeTitle } from '$lib/branches';
	import type { Cell } from '$lib/isoglosses';
	import { ODDS, type IsoglossSearch, type IsoglossView, type Unit } from '$lib/isoglossView.svelte';
	import { stepNames } from '$lib/language';
	import type { LanguageListRow } from '$lib/types';
	import AreaMap, { type MapMark } from './AreaMap.svelte';
	import IsoglossLaw from './IsoglossLaw.svelte';

	let { view, find }: { view: IsoglossView; find: (search: IsoglossSearch) => void } = $props();
	const { units, chosen, feature, model } = $derived(view);
	const own = $derived<Unit | undefined>(units[chosen]);

	const number = (n: number) => n.toLocaleString('en');
	const pageOf = (...ids: string[]) => `${base}/languages/${ids.map(encodeURIComponent).join('/')}`;
	const LONGEST = 21;
	const cut = (name: string) => (name.length > LONGEST ? `${name.slice(0, LONGEST - 1).trimEnd()}…` : name);

	// ---- the map ---------------------------------------------------------------------------

	interface Mark extends MapMark {
		language: LanguageListRow;
		/** the place of its unit, or of the law in it */
		group: number;
		cell?: Cell;
	}
	const sizeOf = (words: number) => (words > 4000 ? 15 : words > 900 ? 14 : 13);
	const marks = $derived.by((): Mark[] => {
		if (feature) {
			const coloursOf = view.coloursOf(feature);
			return view.onMap.map(({ id, language, long, lat, place }): Mark => {
				const [, name, , , , words] = language, cell = feature.cells[place]!, has = !!feature.outcomes[cell.outcome].id;
				const { fill, ink } = coloursOf(cell.outcome);
				const parts = has ? ([`${cut(name)} `, number(cell.words), ''] as MapMark['parts']) : null;
				return { id, language, long, lat, group: cell.outcome, cell, words, text: parts ? parts.join('') : cut(name), parts, accent: ink, size: sizeOf(words), ink: has ? '--ink' : '--muted', fill, quiet: !has };
			});
		}
		return view.languages.flatMap((language): Mark[] => {
			const [id, name, , long, lat, words, time] = language;
			const group = view.unitOf.get(id);
			if (group === undefined || time || long === null || lat === null) return [];
			const mark = { id, long, lat, language, group, words, text: cut(name), size: sizeOf(words) };
			if (!own) return [{ ...mark, ink: view.colours[group] ? '--ink' : '--muted', fill: view.colours[group] ?? undefined, quiet: !view.colours[group] }];
			if (group === chosen) return [{ ...mark, size: view.grouped ? mark.size : 18, ink: '--accent', fill: '--s4' }];
			const value = view.values[group];
			if (Number.isNaN(value)) return [{ ...mark, ink: '--muted', quiet: true }];
			const fill = view.shade(value);
			const near = !['--s1', '--a0'].includes(fill);
			const text = model || view.grouped ? mark.text : `${mark.text} ${value}`;
			const parts = text === mark.text ? null : ([`${mark.text} `, `${value}`, ''] as MapMark['parts']);
			return [{ ...mark, text, parts, accent: near ? '--ink' : '--muted', ink: near ? '--ink' : '--muted', fill, quiet: !near }];
		});
	});
	/** Where a law ends, a dark line runs between two languages; it is a fine one between two groups. */
	function border(a: Mark, b: Mark) {
		if (a.group === b.group) return null;
		if (feature) return { colour: '--ink', width: 1.6 };
		if (!view.grouped) return null;
		return own && (a.group === chosen || b.group === chosen) ? { colour: '--accent', width: 2.2 } : { colour: '--coast', width: 1 };
	}

	function open({ id, language, group, cell }: Mark) {
		if (cell) return goto(pageOf(id));
		const unit = view.grouped ? language[2] : id;
		find({ ...view.search, language: group === chosen ? '' : unit });
	}

	// ---- the key ---------------------------------------------------------------------------

	const ROWS = 20;
	const living = $derived(units.map((unit, i) => ({ unit, i })).filter(({ unit, i }) => !unit.old && view.colours[i]));
	/** the largest languages or groups; all of them stand below the map */
	const listed = $derived.by(() => {
		const largest = [...living].sort((a, b) => b.unit.words - a.unit.words).slice(0, ROWS);
		return living.filter((one) => largest.includes(one));
	});
	const closest = $derived(view.ranked.filter(({ unit }) => !unit.old).slice(0, ROWS));
	const legend = $derived(stepNames(view.cuts, '%'));
</script>

<div class="map-spread">
	<div class="map-plate">
		<AreaMap
			{marks}
			names
			{border}
			focus={view.family ? marks.map(({ id }) => id) : undefined}
			own={own && !view.grouped && !feature ? own.id : undefined}
			label={feature
				? `Map of the languages that have the sound law “${feature.name}”. All of them are listed below.`
				: own
					? `Map of how close each language is to ${own.name}. The closest are listed beside it.`
					: 'Map of the languages in colours that are the more alike the closer two of them are. All of them are listed below.'}
			bind:hot={view.hot}
			onpick={open}
		>
			{#snippet tip({ id, language: [, name, clade], group, cell })}
				{@const title = cladeTitle(clade, name)}
				{@const nearest = view.closest[group]}
				<div>{name}{#if title}<span class="muted">, {title}</span>{/if}</div>
				{#if cell}
					<div class="muted">
						{#if feature!.outcomes[cell.outcome].id}{feature!.outcomes[cell.outcome].word}: seen on {number(cell.words)} {cell.words === 1 ? 'word' : 'words'}{:else}does not have it{/if}
					</div>
					<div class="again">Tap again for its page</div>
				{:else if own && group !== chosen}
					<div class="muted">
						{#if model}{view.odds(view.values[group])} the odds of an old word{:else if Number.isNaN(view.values[group])}Too little is known of both{:else}{view.values[group]}% like {own.name}{/if}
					</div>
					<div class="again">Tap again to choose it</div>
				{:else if nearest && group !== chosen}
					<div class="muted">{view.grouped ? 'closest group' : 'closest'}: {nearest.unit.name}, {view.close(nearest.value)}</div>
					<div class="again">Tap again to choose it</div>
				{/if}
			{/snippet}
		</AreaMap>
	</div>

	<div class="map-key">
		{#if feature}
			<IsoglossLaw {view} {feature} />
		{:else if own}
			<section>
				<h2>Closest to {#if view.grouped}{own.name}{:else}<a href={pageOf(own.id)}>{own.name}</a>{/if}</h2>
				{#each closest as { unit, value } (unit.id)}
					<!-- svelte-ignore a11y_no_static_element_interactions (it only shows the same language on the map) -->
					<div
						class="row"
						class:odds={model}
						class:hot={!view.grouped && view.hot === unit.id}
						onpointerenter={() => (view.hot = view.grouped ? null : unit.id)}
						onpointerleave={() => (view.hot = null)}
					>
						<i style:background="var({view.shade(value)})"></i>
						{#if view.grouped || model}
							<button class="text" onclick={() => find({ ...view.search, language: unit.id })}
								>{unit.name}{#if unit.old}<span class="muted">, old</span>{/if}</button
							>
						{:else}
							<a class="text" href={pageOf(own.id, unit.id)}>{unit.name}</a>
						{/if}
						{#if model}<span class="n">{view.odds(value)}</span><span class="n">{view.coupling(value)}</span>{:else}<span class="n">{value}%</span>{/if}
					</div>
				{/each}
				{#if model}
					<p class="note">
						How much higher the odds of an old word are here if it lives on there, all others being equal, and their logarithm, the coupling J.
						Grey: under ×{ODDS[0]}; orange: lower odds.
					</p>
				{/if}
			</section>
			{#if !model}
				<ul aria-hidden="true">
					{#each legend as text, i (text)}<li><i style:background="var(--s{4 - view.cuts.length + i})"></i>{text}</li>{/each}
				</ul>
				{@render measure()}
			{/if}
		{:else if units.length}
			<section>
				<h2>{listed.length < living.length ? 'Large ' : 'The '}{view.grouped ? 'groups' : 'languages'} and their closest</h2>
				{#each listed as { unit, i } (unit.id)}
					{@const nearest = view.closest[i]}
					<div class="row near">
						<i style:background={view.colours[i]}></i>
						<button class="text" onclick={() => find({ ...view.search, language: unit.id })}>{unit.name}</button>
						{#if nearest}
							{#if view.grouped || model}
								<span class="text muted">{nearest.unit.name}</span>
							{:else}
								<a class="text muted" href={pageOf(unit.id, nearest.unit.id)}>{nearest.unit.name}</a>
							{/if}
							<span class="n">{view.close(nearest.value)}</span>
						{/if}
					</div>
				{/each}
			</section>
			{@render measure()}
		{/if}
	</div>
</div>

{#snippet measure()}
	<p class="note">
		{#if model}
			How closely the two are coupled, all others being equal: the partial correlation of the old words that live on in them, at most 1.
		{:else if view.search.by}
			In percent of the {number(view.features.length)} meanings for which the origin of the usual word is known in both.
		{:else}
			In percent of the sound changes that at least one of the two has. A change counts as the same if only its conditions differ.
		{/if}
		{#if !view.grouped && !own}Without a colour: too little is known.{/if}
	</p>
{/snippet}

<style>
	h2 a {
		color: inherit;
	}
	section .row {
		text-decoration: none;
	}
	section .row.near {
		grid-template-columns: 13px minmax(0, 1fr) minmax(0, 1fr) auto;
	}
	/* a long name takes two lines */
	section .row.near .text {
		padding: 2px 0;
		line-height: 19px;
		white-space: normal;
	}
	section .row.odds {
		grid-template-columns: 13px minmax(0, 1fr) auto 3.2rem;
	}
	.row > button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		line-height: inherit;
		text-align: left;
		cursor: pointer;
	}
	.row > a {
		color: var(--ink);
	}
	.row > a.muted {
		color: var(--muted);
	}
	.row > button:hover,
	.row > a:hover,
	.row.hot > .text {
		color: var(--accent);
	}
	.n {
		text-align: right;
	}
	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1rem;
		margin: 0.6rem 0 0;
		padding: 0;
		color: var(--muted);
		font-size: 0.9rem;
		line-height: 22px;
		list-style: none;
	}
	li i {
		display: inline-block;
		width: 13px;
		height: 13px;
		margin-right: 5px;
		border-radius: 2px;
		transform: translateY(1.5px);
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
	@media (max-width: 960px) {
		section {
			break-inside: avoid;
		}
	}
</style>
