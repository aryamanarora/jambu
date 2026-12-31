<script lang="ts">
	// The large map of the isoglosses with its key: all languages at once, in colours that are the more
	// alike the closer two of them are; how close all are to one of them; or what became of one sound.
	import { goto } from '$app/navigation';
	import { base } from '$app/paths';
	import { cladeTitle, COLOURS, groupColours } from '$lib/branches';
	import { usual, type Cell } from '$lib/isoglosses';
	import { LOST, ODDS, type IsoglossSearch, type IsoglossView, type Unit } from '$lib/isoglossView.svelte';
	import { stepNames } from '$lib/language';
	import { regionsFor } from '$lib/mapPaint';
	import type { LanguageListRow } from '$lib/types';
	import AreaMap, { type MapMark, type RegionWord } from './AreaMap.svelte';

	let { view, find }: { view: IsoglossView; find: (search: IsoglossSearch) => void } = $props();
	const { units, chosen, feature, groups, model } = $derived(view);
	const own = $derived<Unit | undefined>(units[chosen]);

	const number = (n: number) => n.toLocaleString('en');
	const pageOf = (...ids: string[]) => `${base}/languages/${ids.map(encodeURIComponent).join('/')}`;
	const LONGEST = 21;
	const cut = (name: string) => (name.length > LONGEST ? `${name.slice(0, LONGEST - 1).trimEnd()}…` : name);

	// ---- the map ---------------------------------------------------------------------------

	interface Mark extends MapMark {
		language: LanguageListRow;
		/** the place of its unit, or of what became of the sound in it */
		group: number;
		cell?: Cell;
	}
	const place = $derived(new Map(groups.map(({ outcome }, i) => [outcome, i])));
	const wordOf = (outcome: number) => feature!.outcomes[outcome].word || LOST;
	const became = $derived(view.search.became);

	/** the languages that show the sound, with the group that each belongs to */
	const showing = $derived(
		view.onMap.flatMap((one) => {
			const cell = feature?.cells[one.place];
			return cell ? [{ ...one, cell, group: place.get(cell.to[0][0])! }] : [];
		})
	);
	const regions = $derived(regionsFor(showing, ({ group }) => group));
	/** those with no neighbour that has the same */
	const alone = $derived(new Set(regions.flatMap(({ areas: [first, ...others] }) => (others.length ? [] : [showing[first].id]))));
	const colours = (group: number, has: string[]) => (!became || has.includes(became) ? groupColours(group) : { fill: '--a0', ink: '--muted' });
	const regionWords = $derived(
		regions
			.filter(({ areas }) => areas.length > 1)
			.map(({ value, areas, middle }): RegionWord => {
				const text = wordOf(groups[value].outcome);
				return { at: middle, text, size: Math.min(34, 13 + 4 * Math.sqrt(areas.length)), ink: colours(value, [text]).ink };
			})
	);

	const marks = $derived.by((): Mark[] => {
		if (feature)
			return showing.map(({ id, long, lat, language, cell, group }) => {
				const has = usual(cell).map(wordOf);
				const { fill, ink } = colours(group, has);
				const [, name, , , , words] = language;
				// what a whole region has stands in the middle of it, and here only what else there is
				const more = has.length > 1 || alone.has(id) ? has.slice(0, 2).join(' ~ ') : '';
				const parts = more ? ([`${cut(name)} `, more, ''] as MapMark['parts']) : null;
				const text = more ? `${cut(name)} ${more}` : cut(name);
				return { id, long, lat, language, group, cell, text, parts, words, size: 13, ink: '--muted', accent: ink, fill, quiet: !more };
			});
		return view.languages.flatMap((language): Mark[] => {
			const [id, name, , long, lat, words, time] = language;
			const group = view.unitOf.get(id);
			if (group === undefined || time || long === null || lat === null) return [];
			const mark = { id, long, lat, language, group, words, text: cut(name), size: words > 4000 ? 15 : words > 900 ? 14 : 13 };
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
	/** Where two languages have different things, a dark line runs between them; it is a fine one between two groups. */
	function border(a: Mark, b: Mark) {
		if (a.group === b.group) return null;
		if (feature) return { colour: '--ink', width: 1.6 };
		if (!view.grouped) return null;
		return own && (a.group === chosen || b.group === chosen) ? { colour: '--accent', width: 2.2 } : { colour: '--coast', width: 1 };
	}

	function open({ id, language, group, cell }: Mark) {
		if (cell) return goto(view.wordsWith(id, cell.to[0][0]));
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
	const lines = $derived(feature ? view.lines.find((one) => one.feature === feature)?.lines : null);
	const known = $derived(groups.reduce((sum, { languages }) => sum + languages.length, 0));
	const GROUPS = 14;
</script>

<div class="map-spread">
	<div class="map-plate">
		<AreaMap
			{marks}
			names
			{border}
			regions={regionWords}
			focus={view.family ? marks.map(({ id }) => id) : undefined}
			own={own && !view.grouped && !feature ? own.id : undefined}
			label={feature
				? `Map of what became of ${feature.name} in each language. All of them are listed below.`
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
						{#each cell.to as [outcome, words], i (outcome)}{i ? ', ' : ''}<span class="word-text">{wordOf(outcome)}</span> in {words}{/each}
						of {number(cell.total)} old words
					</div>
					<div class="again">Tap again to see them</div>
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
			<section>
				<h2>What became of <span class="word-text">{feature.name}</span></h2>
				{#each groups.slice(0, GROUPS) as { outcome, languages }, i (outcome)}
					{@const word = wordOf(outcome)}
					<button class="row" aria-pressed={became === word} onclick={() => find({ ...view.search, became: became === word ? '' : word })}>
						<i style:background="var({groupColours(i).fill})"></i>
						<span class="text word-text" style:color="var({groupColours(i).ink})">{word}</span>
						<span class="n">{number(languages.length)}</span>
					</button>
				{/each}
				{#if groups.length > GROUPS}<p class="note">and {groups.length - GROUPS} others</p>{/if}
				<p class="note">
					What is usual in how many of {number(known)} languages. Beside the name of a language: what else is usual there, in a third of the old
					words at the least.
					{#if lines}{Math.round(lines.near)}% of neighbours have the same, but {Math.round(lines.any)}% of any two languages.{/if}
				</p>
			</section>
			{#if feature.examples.length}
				<section>
					<h2>Old words that show it</h2>
					{#each feature.examples as { id, word, gloss } (id)}
						<a class="row old" href="{base}/entries/{id}"
							><span class="text"><span class="word-text">{word}</span>{#if gloss}{' '}<span class="muted">‘{gloss}’</span>{/if}</span></a
						>
					{/each}
				</section>
			{/if}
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
			In percent of the sounds in the old words that live on in both. What nearly all languages have in common counts little.
		{/if}
		{#if !view.grouped && !own}Without a colour: too little is known.{/if}
	</p>
{/snippet}

<style>
	section + section {
		margin-top: 0.7rem;
	}
	h2 a {
		color: inherit;
	}
	h2 .word-text {
		color: var(--ink);
		font-size: 1.12rem;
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
	section .row.old {
		grid-template-columns: minmax(0, 1fr);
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
	.row.hot > .text,
	a.row:hover .text {
		color: var(--accent);
	}
	/* the marks above a letter are higher than the line */
	.row .word-text {
		overflow: visible;
		overflow-x: clip;
		font-size: 1.05rem;
		line-height: 1;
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
