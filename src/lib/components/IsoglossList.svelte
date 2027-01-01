<script lang="ts">
	// All languages with what the map shows of them, in words and numbers.
	import { base } from '$app/paths';
	import { BRANCHES, branchOf } from '$lib/branches';
	import type { Cell } from '$lib/isoglosses';
	import { LOST, ODDS, type IsoglossSearch, type IsoglossView, type Unit } from '$lib/isoglossView.svelte';
	import { stepNames } from '$lib/language';
	import type { LanguageListRow } from '$lib/types';

	let { view, find }: { view: IsoglossView; find: (search: IsoglossSearch) => void } = $props();
	const { units, chosen, feature, model } = $derived(view);
	const own = $derived<Unit | undefined>(units[chosen]);

	const number = (n: number) => n.toLocaleString('en');
	const pageOf = (...ids: string[]) => `${base}/languages/${ids.map(encodeURIComponent).join('/')}`;

	/** the languages by what became of the sound in them, and the old ones, which are not on the map */
	const byOutcome = $derived.by(() => {
		if (!feature) return [];
		type One = { id: string; name: string; cell: Cell };
		const one = ({ id, language, place }: (typeof view.compared)[number]): One => ({ id, name: language[1], cell: feature.cells[place]! });
		const at = new Map(view.compared.map((language) => [language.place, language]));
		const old = view.compared.filter(({ language, place }) => language[6] && feature.cells[place]).map(one);
		return [
			...view.groups.map(({ outcome, languages }) => ({
				word: feature.outcomes[outcome].word || LOST,
				name: '',
				languages: languages.map((place) => one(at.get(place)!)).sort((a, b) => a.name.localeCompare(b.name))
			})),
			...(old.length ? [{ word: '', name: 'Old languages', languages: old }] : [])
		];
	});

	/** the languages from the closest on, in the steps of the map's shades */
	const bySteps = $derived.by(() => {
		if (!own || view.grouped) return [];
		const cuts = model ? [...ODDS.map((odds) => 1 / odds).reverse(), ...ODDS].map(Math.log) : view.cuts;
		const names = model
			? ['×4 and more', '×2 to ×4', '×1.25 to ×2', 'As likely as anywhere', '×0.8 to ×0.5', '×0.5 to ×0.25', '×0.25 and less']
			: stepNames(cuts, '%').reverse();
		const step = (value: number) => cuts.length - cuts.filter((cut) => value >= cut).length;
		return names.map((name, i) => ({ name, languages: view.ranked.filter(({ value }) => step(value) === i) })).filter(({ languages }) => languages.length);
	});

	/** the languages by their branches */
	const byBranch = $derived.by(() => {
		if (own || view.grouped) return [];
		const branches = new Map<number, { unit: Unit; i: number }[]>();
		units.forEach((unit, i) => {
			const branch = unit.old ? BRANCHES.length : branchOf(unit.clade);
			(branches.get(branch) ?? branches.set(branch, []).get(branch)!).push({ unit, i });
		});
		return [...branches].sort(([a], [b]) => a - b).map(([branch, languages]) => ({
			name: BRANCHES[branch]?.name ?? 'Old languages',
			languages: languages.sort((a, b) => a.unit.name.localeCompare(b.unit.name))
		})); // prettier-ignore
	});
	const spoken = ({ languages }: Unit): LanguageListRow[] => [...languages].sort((a, b) => b[5] - a[5]);
</script>

<section class="map-below" id="languages">
	<header>
		<h2>{view.grouped && !feature ? 'Every group and its languages' : 'Every language'}</h2>
		<p class="muted">
			{#if feature}What became of <span class="word-text">{feature.name}</span> in how many old words. A language leads to these words.
			{:else if view.grouped}
				The languages with the most words first.
				{#if own}Beside a group: {model ? 'how many times higher the odds of an old word are, and the coupling J' : `how close it is to ${own.name}`}.{/if}
			{:else if own && model}How many times higher the odds are that an old word lives on in {own.name} if it lives on there too, and the coupling J.
			{:else if own}How close it is to {own.name}, and how many {view.search.by ? 'meanings' : 'old words'} this is counted by. It leads to a comparison of the two.
			{:else if model}The one that it is coupled with most, and how strongly. Choose one for how close all the others are to it.
			{:else}The one that is closest to it, which leads to a comparison of the two. Choose one for how close all the others are to it.{/if}
		</p>
	</header>
	<div class="index-columns">
		{#if feature}
			{#each byOutcome as { word, name, languages } (word + name)}
				<div>
					<h3>{#if word}<span class="word-text">{word}</span>{' '}<span class="n">{number(languages.length)}</span>{:else}{name}{/if}</h3>
					{#each languages as { id, name, cell } (id)}
						<div class="line outcomes">
							<a href={view.wordsWith(id, cell.to[0][0])}>{name}</a>
							<span
								>{#each cell.to as [outcome, words], i (outcome)}{i ? ', ' : ''}<span class="word-text">{feature.outcomes[outcome].word || LOST}</span
									>{' '}<span class="n">{number(words)}</span>{/each}</span
							>
						</div>
					{/each}
				</div>
			{/each}
		{:else if view.grouped}
			{#each units as unit, i (unit.id)}
				<div class="group">
					<h3>
						{#if view.colours[i] && !own}<i style:background={view.colours[i]}></i>{/if}{unit.name}
						{#if i === chosen}{:else if own}<span class="n">{model ? `${view.odds(view.values[i])}, ${view.coupling(view.values[i])}` : view.close(view.values[i])}</span>
						{:else if view.closest[i]}<span class="muted">closest: {view.closest[i].unit.name} <span class="n">{view.close(view.closest[i].value)}</span></span>{/if}
					</h3>
					<p>{#each spoken(unit) as [id, name], k (id)}{k ? ', ' : ''}<a href={pageOf(id)}>{name}</a>{/each}</p>
				</div>
			{/each}
		{:else if own}
			{#each bySteps as { name, languages } (name)}
				<div>
					<h3>{name}</h3>
					{#each languages as { unit, value, i } (unit.id)}
						<div class="line close">
							<a href={pageOf(own.id, unit.id)}>{unit.name}{#if unit.old}<span class="muted">, old</span>{/if}</a>
							<span class="n">{model ? view.odds(value) : `${value}%`}</span>
							<span class="n">{model ? view.coupling(value) : number(view.common(chosen, i))}</span>
						</div>
					{/each}
				</div>
			{/each}
		{:else}
			{#each byBranch as { name, languages } (name)}
				<div>
					<h3>{name}</h3>
					{#each languages as { unit, i } (unit.id)}
						{@const nearest = view.closest[i]}
						<div class="line nearest">
							<i style:background={view.colours[i]}></i>
							<button onclick={() => find({ ...view.search, language: unit.id })}>{unit.name}</button>
							{#if nearest}
								<a href={pageOf(unit.id, nearest.unit.id)}>{nearest.unit.name}</a>
								<span class="n">{view.close(nearest.value)}</span>
							{/if}
						</div>
					{/each}
				</div>
			{/each}
		{/if}
	</div>
</section>

<style>
	header p {
		flex-basis: 100%;
	}
	h3 .word-text {
		color: var(--ink);
		font-size: 1.2rem;
	}
	h3 .n,
	h3 .muted {
		margin-left: 0.3rem;
	}
	.index-columns {
		margin-top: 0.4rem;
	}
	.index-columns .outcomes {
		grid-template-columns: 124px minmax(0, 1fr);
	}
	.index-columns .close {
		grid-template-columns: minmax(0, 1fr) 3rem 3.4rem;
		gap: 0 0.5rem;
	}
	.index-columns .close > a {
		color: var(--ink);
	}
	.index-columns .close > a:hover {
		color: var(--accent);
	}
	.close .n {
		text-align: right;
	}
	.index-columns .nearest {
		grid-template-columns: 13px minmax(0, 1fr) minmax(0, 1fr) auto;
		gap: 0 8px;
	}
	/* a long name takes two lines */
	.nearest > button,
	.nearest > a {
		padding: 2px 0;
		line-height: 19px;
	}
	.nearest button:hover {
		color: var(--accent);
	}
	i {
		display: inline-block;
		width: 13px;
		height: 13px;
		border-radius: 2px;
	}
	.nearest i {
		margin-top: 5px;
	}
	h3 i {
		margin-right: 7px;
		transform: translateY(1.5px);
	}
	.group {
		break-inside: avoid;
	}
	.group p {
		margin: 0;
		line-height: 23px;
	}
	.group p a {
		color: var(--ink);
	}
	.group p a:hover {
		color: var(--accent);
	}
</style>
