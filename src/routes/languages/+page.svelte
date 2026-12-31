<script lang="ts">
	// All languages: a map to pick one from, with the families and their branches beside it, and the
	// list of them all below.
	import { base } from '$app/paths';
	import { goto } from '$app/navigation';
	import { BRANCHES, branchOf, FAMILIES, familyOf, groupColours } from '$lib/branches';
	import type { Bounds } from '$lib/coast';
	import AreaMap, { type MapMark } from '$lib/components/AreaMap.svelte';
	import FieldSearch from '$lib/components/FieldSearch.svelte';
	import Timeline, { type Dated } from '$lib/components/Timeline.svelte';
	import { startsWord } from '$lib/match';
	import { periodOf, SANSKRIT } from '$lib/periods';

	let { data } = $props();

	const REGION: Bounds = [60, 98, 5.4, 40.4]; // up to the northernmost Iranian languages
	const TIMES = ['Living', 'Old, known from texts', 'Reconstructed'];

	const languages = $derived(
		data.languages.map(([id, name, clade, long, lat, words, time, dialects]) => {
			const branch = time ? -1 : branchOf(clade);
			return { id, name, long, lat, words, time, dialects, family: familyOf(clade), branch };
		})
	);
	type Entry = (typeof languages)[number];

	const nothing = { language: '', place: '', branch: '', time: '' };
	let search = $state({ ...nothing });
	let hot = $state<string | null>(null);

	let places = $state.raw<Record<string, string[]> | null>(null);
	let asked = false;
	$effect(() => {
		if (!search.place || asked) return;
		asked = true;
		fetch(`${base}/languages/places.json`)
			.then((response) => response.json())
			.then((loaded) => (places = loaded))
			.catch(() => (asked = false));
	});

	/** ‘f0’ stands for the first family, ‘b0’ for the first branch. */
	const isIn = (language: Entry, group: string) =>
		!group || (group[0] === 'f' ? language.family : language.branch) === Number(group.slice(1));
	const found = $derived.by(() => {
		const [name, place] = [search.language.trim(), search.place.trim()].map((typed) => (typed ? startsWord(typed) : null));
		return languages.filter(
			(language) =>
				isIn(language, search.branch) &&
				(!search.time || language.time === Number(search.time)) &&
				(!name || name(language.name)) &&
				(!place || !places || !!places[language.id]?.some(place))
		);
	});
	const count = (n: number, one: string) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;
	const sum = (list: Entry[], of: 'words' | 'dialects') => list.reduce((total, language) => total + language[of], 0);

	type Mark = MapMark & { of: Entry };
	const living = $derived(languages.filter(({ time }) => !time));
	const marks = $derived.by(() => {
		const fits = new Set(found);
		return living
			.filter(({ long, lat }) => long !== null && lat !== null)
			.map((language): Mark => {
				const { id, name, long, lat, words, family } = language;
				const size = words > 4000 ? 15 : words > 900 ? 14 : 13;
				const look = fits.has(language) ? groupColours(family) : { ink: '--muted', fill: '--a0', quiet: true };
				return { id, long: long!, lat: lat!, words, size, text: name, of: language, ...look };
			});
	});
	const FEW = 12;
	const focus = $derived.by(() => {
		const near = search.branch || (found.length <= FEW && (search.language || search.place));
		const fits = new Set(found);
		return near ? marks.filter(({ of }) => fits.has(of)).map(({ id }) => id) : undefined;
	});

	/** The old languages with their years. Of some there are only a few words, from the remarks of a dictionary. */
	const written = $derived(
		FAMILIES.flatMap((family, i) =>
			found.flatMap(({ id, name, time, words, family: its }): Dated[] => {
				const years = id === 'Sk' ? SANSKRIT : periodOf(id);
				if (its !== i || time !== 1 || !years || words < 15) return [];
				return [{ from: years[0], to: years[1], name, words, group: family.name, href: `${base}/languages/${encodeURIComponent(id)}` }];
			})
		)
	);

	const groups = $derived(
		[
			...BRANCHES.map(({ name }, i) => ({ title: name, list: found.filter(({ branch }) => branch === i) })),
			{ title: 'Old languages', list: found.filter(({ time }) => time === 1) },
			{ title: 'Reconstructed languages', list: found.filter(({ time }) => time === 2) }
		].filter(({ list }) => list.length)
	);

	const open = (language: Entry) => goto(`${base}/languages/${encodeURIComponent(language.id)}`);
	function openFound() {
		const typed = search.language.trim().toLowerCase();
		const best = found.find(({ name }) => name.toLowerCase() === typed) ?? [...found].sort((a, b) => b.words - a.words)[0];
		if (best && found.length < languages.length) open(best);
	}
</script>

<svelte:head>
	<title>Languages — Jambu</title>
	<meta
		name="description"
		content="Map of the {languages.length} languages in Jambu, by family and branch, with the number of words recorded for each."
	/>
</svelte:head>

{#snippet row(group: string, name: string, fill?: string)}
	<button
		class="row"
		class:sub={!fill}
		aria-pressed={search.branch === group}
		onclick={() => (search.branch = search.branch === group ? '' : group)}
	>
		<i style:background={fill && `var(${fill})`}></i>
		<span class="text">{name}</span>
		<span class="n">{living.filter((language) => isIn(language, group)).length}</span>
	</button>
{/snippet}

<div class="page-strip">
	<FieldSearch
		label="Search the languages"
		bind:values={search}
		onsubmit={openFound}
		fields={[
			{ key: 'language', label: 'Language', hint: 'Marathi' },
			{ key: 'place', label: 'Dialect or place', hint: 'Chitral' },
			{
				key: 'branch',
				label: 'Family or branch',
				choices: [
					{ value: '', text: 'Any' },
					...FAMILIES.flatMap((family, i) => [
						{ value: `f${i}`, text: family.name },
						...(family.branches.length > 1
							? family.branches.map((branch) => ({ value: `b${BRANCHES.indexOf(branch)}`, text: `\u2003${branch.name}` }))
							: [])
					])
				],
				more: true
			},
			{
				key: 'time',
				label: 'Time',
				choices: [{ value: '', text: 'Living and old' }, ...TIMES.map((text, i) => ({ value: String(i), text }))],
				more: true
			}
		]}
	/>
</div>

<article>
	<div class="map-head">
		<h1>Languages</h1>
		<p class="facts">
			{#if found.length < languages.length}
				{found.length.toLocaleString('en')} of {count(languages.length, 'language')}, {count(sum(found, 'words'), 'word')}
			{:else}
				{count(languages.length, 'language')}, {count(sum(languages, 'dialects'), 'dialect')}
			{/if}
		</p>
	</div>

	<div class="map-spread">
		<div class="map-plate">
			<AreaMap
				{marks}
				names
				region={REGION}
				{focus}
				label="Map of the living languages, coloured by their family. All of them are listed below."
				bind:hot
				onpick={(mark) => open(mark.of)}
			>
				{#snippet tip({ of: language })}
					{@const branch = BRANCHES[language.branch].name}
					<div>{language.name}{#if branch !== language.name}, <span class="muted">{branch}</span>{/if}</div>
					<div class="muted">
						{count(language.words, 'word')}{language.dialects ? `, ${count(language.dialects, 'dialect')}` : ''}
					</div>
					<div class="again">Tap again to open it</div>
				{/snippet}
			</AreaMap>
		</div>

		<div class="map-key">
			<h2>Living languages</h2>
			{#each FAMILIES as family, i (family.name)}
				{@render row(`f${i}`, family.name, groupColours(i).fill)}
				{#if family.branches.length > 1}
					{#each family.branches as branch (branch.name)}{@render row(`b${BRANCHES.indexOf(branch)}`, branch.name)}{/each}
				{/if}
			{/each}
			{#if search.branch}<button class="all" onclick={() => (search.branch = '')}>Show all languages</button>{/if}
			<p class="note">
				Choose a language on the map to open it, or compare two, such as
				<a href="{base}/languages/H/M">Hindi-Urdu and Marathi</a>. Each has the land nearest to the place where it was recorded, so an
				area is not a border.
			</p>
		</div>
	</div>

	{#if written.length}
		<section class="map-below">
			<header>
				<h2>Old languages</h2>
				<p class="muted">With the years in which each was written, which are rough, and the number of its words.</p>
			</header>
			<Timeline items={written} />
		</section>
	{/if}

	<section class="map-below">
		<header>
			<h2>Every language</h2>
			<p class="muted">With the number of words recorded.</p>
		</header>
		<div class="index-columns names">
			{#each groups as { title, list } (title)}
				<div>
					<h3>{title} <span class="n">{list.length}</span></h3>
					{#each list as { id, name, words } (id)}
						<a
							class="line"
							class:hot={hot === id}
							href="{base}/languages/{encodeURIComponent(id)}"
							onpointerenter={() => (hot = id)}
							onpointerleave={() => (hot = null)}><span>{name}</span><span class="n">{words.toLocaleString('en')}</span></a
						>
					{/each}
				</div>
			{/each}
		</div>
		{#if !groups.length}<p class="muted">No such language.</p>{/if}
	</section>
</article>

<style>
	article {
		padding-bottom: 4rem;
	}
	.row.sub {
		color: var(--muted);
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
	.line {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 14px;
		break-inside: avoid;
		color: var(--ink);
		line-height: 23px;
	}
	/* each group has its own columns, so that nobody has to read down the whole page and up again */
	.names {
		columns: auto;
	}
	.names > div {
		columns: 180px auto;
		column-gap: 36px;
	}
	.names .line {
		grid-template-columns: minmax(0, 1fr) auto;
	}
	h3 {
		column-span: all;
	}
	.line:hover,
	.line:hover .n,
	.line.hot,
	.line.hot .n {
		color: var(--accent);
	}
	@media (max-width: 760px) {
		.names > div {
			columns: 2;
			column-gap: 24px;
		}
		.names .line {
			gap: 8px;
			padding: 5px 0;
			line-height: 21px;
		}
	}
</style>
