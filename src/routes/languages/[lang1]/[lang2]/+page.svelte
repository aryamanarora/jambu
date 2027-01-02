<script lang="ts">
	// Two languages: which of them their neighbours are closer to, the sound laws that set them apart,
	// what they call the same things, and their words of the same origin. While something is searched,
	// the page shows what was found in the two lists and nothing else.
	import { goto } from '$app/navigation';
	import { base } from '$app/paths';
	import { addressedSearch } from '$lib/addressedSearch.svelte';
	import { cladeTitle, familyOf } from '$lib/branches';
	import FieldSearch, { type Field } from '$lib/components/FieldSearch.svelte';
	import PairLaws from '$lib/components/PairLaws.svelte';
	import PairMap from '$lib/components/PairMap.svelte';
	import PairMeanings from '$lib/components/PairMeanings.svelte';
	import PairWords from '$lib/components/PairWords.svelte';
	import QueryError from '$lib/components/QueryError.svelte';
	import { PairView, RELATIONS, type PairSearch } from '$lib/pairView.svelte';
	import { fieldsQuery } from '$lib/urlParams';

	let { data } = $props();
	const view = $derived(new PairView(data.pair));
	const names = $derived(data.pair.map(([, name]) => name));
	$effect(() => void view.load());

	const { find, snapshot: kept } = addressedSearch(() => view);
	export const snapshot = kept;

	const number = (n: number) => n.toLocaleString('en');
	const pathOf = (...ids: string[]) => `${base}/languages/${ids.map(encodeURIComponent).join('/')}`;

	type Values = PairSearch & { first: string; second: string };
	const everyLanguage = $derived(
		data.languages
			.filter(([, , , , , words]) => words)
			.map(([id, name]) => ({ value: id, text: name }))
			.sort((a, b) => a.text.localeCompare(b.text))
	);
	/** a word that nearly every language has, for the fields that nothing is typed in */
	const example = $derived(view.meant.find(({ name }) => name === 'water') ?? view.meant[0]);
	const fields = $derived<(Field & { key: keyof Values })[]>([
		{ key: 'first', label: 'Language', choices: everyLanguage, always: true },
		{ key: 'second', label: 'Compared with', choices: everyLanguage, always: true },
		{ key: 'word', label: 'Word', hint: example?.words[0].word ?? 'pāni' },
		{ key: 'meaning', label: 'Meaning', hint: example?.name ?? 'water' },
		{ key: 'older', label: 'Old word', hint: (example?.words.find(({ old }) => old)?.old?.word ?? 'pānīya') + ', or a language', more: true },
		{
			key: 'relation',
			label: 'The two words',
			choices: [{ value: '', text: 'Any' }, ...Object.entries(RELATIONS).map(([value, text]) => ({ value, text }))],
			more: true
		}
	]);
	const values = $derived<Values>({ ...view.search, first: view.ids[0], second: view.ids[1] });
	function change({ first, second, ...search }: Values) {
		if (first === view.ids[0] && second === view.ids[1]) return find(search);
		// the language of the other side: the two change places
		const [a, b] = first === second ? [view.ids[1], view.ids[0]] : [first, second];
		void goto(pathOf(a, b) + fieldsQuery(search), { keepFocus: true });
	}

	/** the language that most of the old words are from */
	const old = $derived.by(() => {
		const words = new Map<string, number>();
		for (const { old } of view.shared) words.set(old.language, (words.get(old.language) ?? 0) + 1);
		return [...words].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
	});
	/** ‘Western Hindi and Marathi-Konkani, both Indo-Aryan’ */
	const about = $derived.by(() => {
		const [a, b] = data.pair.map(([, name, clade]) => cladeTitle(clade, name) || name);
		if (a === b) return `both ${a}`;
		const [[one, family], [other, itsFamily]] = [a.split(', '), b.split(', ')];
		return family && family === itsFamily ? `${one} and ${other}, both ${family}` : `${a} and ${b}`;
	});
	const found = $derived(view.words.found.length + view.meanings.found.length);
	/** Languages of two families have only loans in common. */
	const related = $derived(new Set(data.pair.map(([, , clade]) => familyOf(clade))).size === 1);
	/** nor are there laws to be seen on a handful of words */
	const COMPARED = 30;
</script>

<svelte:head>
	<title>{names.join(' and ')} — Jambu</title>
	<meta
		name="description"
		content="{names.join(' and ')} compared: their words of the same origin and for the same meanings, the sound laws that only one of them has, and which of the two other languages are closer to."
	/>
</svelte:head>

{#key view}
	<div class="page-strip">
		<FieldSearch label="Search the words of {names.join(' and ')}" {fields} bind:values={() => values, change} />
	</div>

	<article data-sveltekit-preload-data="tap">
		<div class="map-head">
			<h1>
				<a href={pathOf(view.ids[0])}>{names[0]}</a> and <a href={pathOf(view.ids[1])}>{names[1]}</a>
			</h1>
			<p class="facts">
				{#if view.complete}
					{#if view.shared.length}<a href="#shared">{number(view.shared.length)} {view.shared.length === 1 ? 'word' : 'words'} of the same origin</a
						>{#if view.meant.length}{', '}{/if}{/if}{#if view.meant.length}<a href="#meanings">{number(view.meant.length)} meanings</a>{/if}
				{/if}
			</p>
			<p class="definition">{about[0].toUpperCase() + about.slice(1)}</p>
		</div>

		{#if !view.searching}<PairMap {view} languages={data.languages} />{/if}
		{#if view.failure}
			<section class="map-below"><QueryError error={view.failure} /></section>
		{:else if !view.complete}
			<p class="map-below waiting" aria-busy="true"><span class="muted">Fetching the words…</span></p>
		{:else}
			{#if !view.searching && related && view.shared.length >= COMPARED}<PairLaws {view} />{/if}
			{#if view.meanings.found.length}<PairMeanings {view} />{/if}
			{#if view.words.found.length || (view.searching && !found)}<PairWords {view} {old} />{/if}
		{/if}
	</article>
{/key}

<style>
	article {
		padding-bottom: 4rem;
	}
	h1 a,
	.facts a {
		color: inherit;
		text-decoration: none;
	}
	h1 a:hover,
	.facts a:hover {
		color: var(--accent);
	}
	.waiting {
		min-height: 60dvh;
		margin: 0;
	}
</style>
