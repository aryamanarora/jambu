<script lang="ts">
	// The map on the page of two languages: the land of every other language in the colour of the one that
	// it is closer to. Beside it, how much the two have in common.
	import { goto } from '$app/navigation';
	import { base } from '$app/paths';
	import { cladeTitle } from '$lib/branches';
	import { EVERYDAY, lean, SOME, STEPS, type Two } from '$lib/pair';
	import type { PairView } from '$lib/pairView.svelte';
	import type { LanguageListRow } from '$lib/types';
	import AreaMap, { type MapMark } from './AreaMap.svelte';

	let { view, languages }: { view: PairView; languages: LanguageListRow[] } = $props();
	const { ids, close, others, shared, meant } = $derived(view);
	const names = $derived(view.languages.map(([, name]) => name));

	const number = (n: number) => n.toLocaleString('en');
	const pageOf = (id: string) => `${base}/languages/${encodeURIComponent(id)}`;
	const LONGEST = 21;
	const cut = (name: string) => (name.length > LONGEST ? `${name.slice(0, LONGEST - 1).trimEnd()}…` : name);

	/** from the land that is much closer to the first language to that much closer to the second */
	const SHADES = ['--s4', '--s3', '--s2', '--a0', '--o2', '--o3', '--o4'];
	const INKS = ['--accent', '--t3'];
	const shade = (values: Two<number>) => SHADES[lean(values) + STEPS.length];

	interface Mark extends MapMark {
		of: LanguageListRow;
		values?: Two<number>;
	}
	const compared = $derived(others.size > 0);
	const marks = $derived(
		languages.flatMap((of): Mark[] => {
			const [id, name, , long, lat, words, time] = of;
			if (long === null || lat === null) return [];
			const side = ids.indexOf(id);
			const mark = { id, long, lat, words, of, text: cut(name), size: words > 4000 ? 15 : words > 900 ? 14 : 13 };
			// nobody knows where a reconstructed language was spoken
			if (side >= 0) return time === 2 ? [] : [{ ...mark, size: 18, ink: INKS[side], fill: side ? '--o4' : '--s4' }];
			const values = others.get(id);
			if (time || (compared && !values)) return [];
			if (!values) return [{ ...mark, ink: '--muted', quiet: true, aside: true }];
			const leans = lean(values) !== 0;
			return [{ ...mark, values, ink: leans ? '--ink' : '--muted', fill: shade(values), quiet: !leans }];
		})
	);
	const placed = $derived(marks.filter(({ id }) => ids.includes(id)).map(({ id }) => id));

	const NEAREST = 6;
	/** those that are clearly closer to one of the two, the closest first */
	const nearest = $derived(
		[0, 1].map((side) =>
			languages
				.flatMap((of) => {
					const values = others.get(of[0]);
					return values && !of[6] && lean(values) * (side ? 1 : -1) > 0 ? [{ id: of[0], name: of[1], values }] : [];
				})
				.sort((a, b) => b.values[side] - a.values[side] || a.values[1 - side] - b.values[1 - side])
				.slice(0, NEAREST)
		)
	);
	const taken = $derived([0, 1].map((giver) => shared.filter((one) => one.taken && one.own === giver).length));
	const differing = $derived(shared.filter(({ differs }) => differs).length);
	const alike = $derived(meant.filter(({ same }) => same));
	const guessed = $derived(alike.filter(({ guessed }) => guessed).length);
</script>

<div class="map-spread">
	{#if placed.length}
		<div class="map-plate">
			<AreaMap
				{marks}
				names
				own={ids}
				focus={compared ? undefined : placed}
				label="Map of the languages that are closer to {names[0]} and of those that are closer to {names[1]}. The closest are listed beside it."
				bind:hot={view.hot}
				onpick={({ id }) => goto(pageOf(id))}
			>
				{#snippet tip({ of: [id, name, clade], values })}
					{@const title = cladeTitle(clade, name)}
					<div>{name}{#if title}<span class="muted">, {title}</span>{/if}</div>
					{#if values}
						<div class="muted">{values[0]}% of its everyday words are from the same old words as in {names[0]}, {values[1]}% as in {names[1]}</div>
					{:else if ids.includes(id) && close}
						<div class="muted">{close.percent}% of the everyday words of the two are from the same old words</div>
					{/if}
					<div class="again">Tap again to open it</div>
				{/snippet}
			</AreaMap>
		</div>
	{/if}

	<div class="map-key" class:alone={!placed.length}>
		<section>
			<h2>What they have in common</h2>
			{#if close}
				<p class="row" title="Of the {close.both} commonest meanings that both have a word of known origin for">
					<span class="text">Everyday words in common</span><span class="n">{close.percent}%</span>
				</p>
			{/if}
			{#if alike.length}
				<a class="row" href={view.link({ relation: 'same' })}>
					<span class="text">Meanings with the same old word</span><span class="n">{number(alike.length)}</span>
				</a>
				{#if guessed}
					<p class="row"><span class="text part">of these, guessed from the spelling</span><span class="n">{number(guessed)}</span></p>
				{/if}
			{/if}
			{#if shared.length}
				<a class="row" href="#shared"><span class="text">Words of the same origin</span><span class="n">{number(shared.length)}</span></a>
				{#if differing}
					<a class="row" href={view.link({ relation: 'differs' })}>
						<span class="text part">of these, with another meaning</span><span class="n">{number(differing)}</span>
					</a>
				{/if}
				{#each taken as count, giver}
					{#if count}
						<a class="row" href={view.link({ relation: 'taken' })}>
							<span class="text">{names[1 - giver]} loans from {names[giver]}</span><span class="n">{number(count)}</span>
						</a>
					{/if}
				{/each}
			{:else if view.complete}
				<p class="note">No words of the same origin are known yet.</p>
			{/if}
		</section>

		{#if compared}
			{#each nearest as list, side}
				{#if list.length}
					<section>
						<h2>Closer to {names[side]}</h2>
						{#each list as { id, name, values } (id)}
							<!-- svelte-ignore a11y_no_static_element_interactions (it only shows the same language on the map) -->
							<div class="row near" class:hot={view.hot === id} onpointerenter={() => (view.hot = id)} onpointerleave={() => (view.hot = null)}>
								<i style:background="var({shade(values)})"></i>
								<a class="text" href={pageOf(id)}>{name}</a>
								<span class="n"><b class:first={!side}>{values[0]}</b> : <b class:first={side}>{values[1]}</b></span>
							</div>
						{/each}
					</section>
				{/if}
			{/each}
			<section>
				<div class="scale" aria-hidden="true">
					{#each SHADES as colour (colour)}<i style:background="var({colour})"></i>{/each}
				</div>
				<div class="ends"><span>{names[0]}</span><span>{names[1]}</span></div>
				<p class="note">
					Of the {EVERYDAY} commonest meanings, the percentage with a word from the same old one as in {names[0]} : as in {names[1]}. The
					colours are stronger from {STEPS[1]} and {STEPS[2]} points of difference on; grey: under {STEPS[0]}, or both under {SOME}%. Some
					origins are guessed from the spelling.
				</p>
			</section>
		{:else if view.everyday}
			<p class="note">Too few of their everyday words have a known origin to say which of the two other languages are closer to.</p>
		{/if}
	</div>
</div>

<style>
	section + section {
		margin-top: 0.7rem;
	}
	.alone {
		max-width: 26rem;
		padding-left: var(--side);
	}
	section .row {
		grid-template-columns: minmax(0, 1fr) auto;
		text-decoration: none;
	}
	section .row.near {
		grid-template-columns: 13px minmax(0, 1fr) auto;
	}
	a.row:hover .text,
	.near .text:hover,
	.near.hot .text {
		color: var(--accent);
	}
	.near .text {
		color: var(--ink);
	}
	.part {
		padding-left: 1rem;
	}
	.n {
		text-align: right;
	}
	b {
		font-weight: 400;
	}
	b.first {
		color: var(--ink);
	}
	.scale {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 2px;
		margin-top: 0.3rem;
	}
	.scale i {
		height: 13px;
	}
	.ends {
		display: flex;
		justify-content: space-between;
		color: var(--muted);
		font-size: 0.9rem;
		line-height: 22px;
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
