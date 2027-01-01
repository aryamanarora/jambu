<script lang="ts">
	// One language: where it stands among its relatives, a line each for where its words come from and who
	// recorded them, and all its words, or what became of the old sounds in them. While something is
	// searched, the page shows the words that were found and nothing else.
	import { addressedSearch } from '$lib/addressedSearch.svelte';
	import { cladeTitle } from '$lib/branches';
	import FieldSearch, { type Field } from '$lib/components/FieldSearch.svelte';
	import LanguageMap from '$lib/components/LanguageMap.svelte';
	import LanguageRecord from '$lib/components/LanguageRecord.svelte';
	import LanguageWords from '$lib/components/LanguageWords.svelte';
	import { kindName, placeOf } from '$lib/language';
	import { LanguageView, type LanguageSearch } from '$lib/languageView.svelte';
	import { periodOf } from '$lib/periods';
	import { referenceLabel } from '$lib/render';
	import { yearsText } from '$lib/texts';

	let { data } = $props();

	const view = $derived(new LanguageView(data));
	const { language, time, kinds, sources, dialects, example } = $derived(data);
	$effect(() => void view.load());

	const { find, snapshot: kept } = addressedSearch(() => view);
	export const snapshot = kept;

	const total = $derived(`${view.total.toLocaleString('en')} ${view.total === 1 ? 'word' : 'words'}`);

	const fields = $derived.by(() => {
		const list: (Field & { key: keyof LanguageSearch })[] = [
			{ key: 'word', label: 'Word', hint: example.word || 'pāni' },
			{ key: 'meaning', label: 'Meaning', hint: example.gloss || 'water' }
		];
		if (view.told)
			list.push(
				{ key: 'older', label: 'Comes from', hint: example.older ? `${example.older}, or a language` : 'Sanskrit', more: true },
				{
					key: 'kind',
					label: 'Kind of origin',
					choices: [{ value: '', text: 'Any' }, ...kinds.map(({ name }) => ({ value: name, text: kindName(name, time) }))],
					more: true
				}
			);
		if (dialects.length)
			list.push({
				key: 'dialect',
				label: 'Dialect or place',
				choices: [
					{ value: '', text: 'Any' },
					...dialects
						.map((dialect) => ({ value: dialect.token, text: [dialect.name, placeOf(dialect)].filter(Boolean).join(', ') }))
						.sort((a, b) => a.text.localeCompare(b.text))
				],
				more: true
			});
		if (sources.length > 1)
			list.push({
				key: 'source',
				label: 'Source',
				choices: [{ value: '', text: 'Any' }, ...sources.map((source) => ({ value: source.id, text: [referenceLabel(source), source.apart].filter(Boolean).join(', ') }))],
				more: true
			});
		return list;
	});

	const about = $derived.by(() => {
		const years = periodOf(language.id);
		const when = years ? `written ${yearsText({ from: years[0], to: years[1], circa: 1 })}` : time === 1 ? 'known from texts' : '';
		return [cladeTitle(language.clade, language.name), time === 2 ? 'reconstructed' : when].filter(Boolean).join(', ');
	});
</script>

<svelte:head>
	<title>{language.name} — Jambu</title>
	<meta
		name="description"
		content="{language.name}{about ? ` (${about})` : ''}: its {total} in Jambu, where they come from, what became of the old sounds in them, and the languages that are closest to it."
	/>
</svelte:head>

{#key view}
	<div class="page-strip">
		<FieldSearch label="Search the words of {language.name}" {fields} bind:values={() => view.search, find} />
	</div>

	<article>
		<div class="map-head">
			<h1>{language.name}</h1>
			{#if !view.searching}<p class="facts">{total}</p>{/if}
			{#if about}<p class="definition">{about[0].toUpperCase() + about.slice(1)}</p>{/if}
		</div>

		{#if !view.searching}
			<LanguageMap {view} />
			<LanguageRecord {view} />
		{/if}
		<LanguageWords {view} />
	</article>
{/key}

<style>
	article {
		padding-bottom: 4rem;
	}
</style>
