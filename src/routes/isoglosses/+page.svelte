<script lang="ts">
	// The lines between languages: how alike all of them are, by their sound laws, by the origins of their
	// everyday words or by the old words that live on in them. Then the laws and meanings that draw the
	// clearest lines, each on a small map, a table of all laws, and all languages as a list.
	import { addressedSearch } from '$lib/addressedSearch.svelte';
	import FieldSearch, { type Field } from '$lib/components/FieldSearch.svelte';
	import IsoglossLaws from '$lib/components/IsoglossLaws.svelte';
	import IsoglossLines from '$lib/components/IsoglossLines.svelte';
	import IsoglossList from '$lib/components/IsoglossList.svelte';
	import IsoglossMap from '$lib/components/IsoglossMap.svelte';
	import QueryError from '$lib/components/QueryError.svelte';
	import { OLD_LANGUAGES } from '$lib/isoglosses';
	import { IsoglossView, LAW_FAMILIES, WAYS, type IsoglossSearch } from '$lib/isoglossView.svelte';

	const view = new IsoglossView();
	$effect(() => void view.load());
	const { find, snapshot: kept } = addressedSearch(() => view);
	export const snapshot = kept;

	const number = (n: number) => n.toLocaleString('en');
	const { by } = $derived(view.search);
	const own = $derived(view.units[view.chosen]?.name);

	const families = $derived.by(() => {
		if (by === 'words') return [{ value: '', text: 'All families' }, ...['Indo-Aryan', 'Dravidian', 'Munda'].map((value) => ({ value, text: value === 'Munda' ? 'Munda and Nihali' : value }))];
		const names = by === 'old' ? OLD_LANGUAGES.map(({ family }) => family) : LAW_FAMILIES;
		return names.map((family) => ({ value: family === 'Indo-Aryan' ? '' : family, text: family }));
	});
	const languages = $derived(
		view.units.map(({ id, name }) => ({ value: id, text: name })).sort((a, b) => (view.grouped ? 0 : a.text.localeCompare(b.text)))
	);
	/** those that set languages of today apart, and the chosen one, by their times */
	const laws = $derived.by(() => {
		const offered = new Set(view.lines.map(({ feature }) => feature));
		if (view.feature) offered.add(view.feature);
		return view.stages.flatMap(({ name, features }) => features.filter((feature) => offered.has(feature)).map((feature) => ({ value: feature.id, text: feature.name, group: name })));
	});
	const fields = $derived<(Field & { key: keyof IsoglossSearch })[]>([
		{ key: 'by', label: 'Compared by', choices: Object.entries(WAYS).map(([value, text]) => ({ value, text })), always: true },
		{ key: 'in', label: 'Languages', choices: families, always: true },
		{ key: 'language', label: 'Closest to', choices: [{ value: '', text: view.grouped ? 'Choose a group' : 'Choose a language' }, ...languages] },
		...(by === '' ? [{ key: 'law' as const, label: 'Sound law', choices: [{ value: '', text: 'Choose a law' }, ...laws] }] : []),
		...(view.hasGroups
			? [
					{
						key: 'areas' as const,
						label: 'A colour for',
						choices: by === 'old' ? [{ value: '', text: 'Each group' }, { value: 'languages', text: 'Each language' }] : [{ value: '', text: 'Each language' }, { value: 'groups', text: 'Each group' }],
						more: true,
						always: true
					}
				]
			: []),
		...(by === 'old'
			? [
					{ key: 'old' as const, label: 'Old languages', choices: [{ value: '', text: 'With them' }, { value: 'without', text: 'Without them' }], more: true, always: true },
					...(view.grouped
						? []
						: [
								{
									key: 'least' as const,
									label: 'With at least',
									choices: [50, 100, 150, 300, 500, 1000].map((least) => ({ value: least === view.usualLeast ? '' : String(least), text: `${number(least)} old words` })),
									more: true,
									always: true
								}
							])
				]
			: [])
	]); // prettier-ignore

	const living = $derived(view.units.filter(({ old }) => !old).length);
	const count = (n: number, one: string) => `${number(n)} ${one}${n === 1 ? '' : 's'}`;
</script>

<svelte:head>
	<title>Isoglosses — Jambu</title>
	<meta
		name="description"
		content="The lines between the languages of South Asia, on maps: which sound laws each of them has, which old words their everyday words come from, and which languages are closest to each other."
	/>
</svelte:head>

<div class="page-strip">
	<FieldSearch label="Choose what the map shows" {fields} bind:values={() => ({ ...view.search, language: own ? view.search.language : '', law: view.feature?.id ?? '' }), find} />
</div>

<article data-sveltekit-preload-data="tap">
	<div class="map-head">
		<h1>Isoglosses</h1>
		<p class="facts">
			{#if view.complete && view.units.length}
				{count(living, view.grouped ? 'group' : 'language')},
				{#if by === 'old'}{count(view.oldWords, 'old word')}{:else}{count(view.features.length, by ? 'meaning' : 'sound change')}{/if}
			{/if}
		</p>
		<p class="definition">
			{#if view.feature}
				In colour: the languages that have this sound law.
			{:else if own}
				{#if by === 'old'}The stronger the purple, the more often an old word that lives on in {own} lives on there too.
				{:else if by}The darker the land, the more everyday words come from the same old ones as in {own}.
				{:else}The darker the land, the more sound changes the language shares with {own}.{/if}
			{:else if by === 'old'}
				The closer two colours, the more often the same {view.old.name} words live on in both.
			{:else if by}
				The closer two colours, the more everyday words both have from the same old ones.
			{:else}
				The closer two colours, the more sound changes the two languages share.
			{/if}
		</p>
	</div>

	<IsoglossMap {view} {find} />
	{#if view.failure}
		<section class="map-below"><QueryError error={view.failure} /></section>
	{:else if !view.complete}
		<p class="map-below waiting" aria-busy="true"><span class="muted">Fetching the comparison…</span></p>
	{:else}
		{#if view.lines.length}<IsoglossLines {view} />{/if}
		{#if !by}<IsoglossLaws {view} />{/if}
		<IsoglossList {view} {find} />
	{/if}
</article>

<style>
	article {
		padding-bottom: 4rem;
	}
	.waiting {
		min-height: 60dvh;
		margin: 0;
	}
</style>
