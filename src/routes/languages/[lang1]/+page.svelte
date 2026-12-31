<script lang="ts">
	// One language: where it stands among its relatives, what its words come from, what became of the old
	// sounds in it, all its words, and who recorded them. While something is searched, the page shows
	// the words that were found and nothing else.
	import { addressedSearch } from '$lib/addressedSearch.svelte';
	import { cladeTitle } from '$lib/branches';
	import FieldSearch, { type Field } from '$lib/components/FieldSearch.svelte';
	import LanguageMap from '$lib/components/LanguageMap.svelte';
	import LanguageRecord from '$lib/components/LanguageRecord.svelte';
	import LanguageSounds from '$lib/components/LanguageSounds.svelte';
	import LanguageWords from '$lib/components/LanguageWords.svelte';
	import { kindName, placeOf } from '$lib/language';
	import { LanguageView, type LanguageSearch } from '$lib/languageView.svelte';
	import { periodOf } from '$lib/periods';
	import { yearsText } from '$lib/texts';

	let { data } = $props();

	const view = $derived(new LanguageView(data));
	const { language, time, kinds, sources, dialects, texts, example, old } = $derived(data);
	$effect(() => void view.load());

	const { find, snapshot: kept } = addressedSearch(() => view);
	export const snapshot = kept;

	const number = (n: number) => n.toLocaleString('en');
	const count = (n: number, one: string) => `${number(n)} ${one}${n === 1 ? '' : 's'}`;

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
				choices: [{ value: '', text: 'Any' }, ...sources.map(({ id, short }) => ({ value: id, text: short || id }))],
				more: true
			});
		return list;
	});

	const about = $derived.by(() => {
		const years = periodOf(language.id);
		const when = years ? `written ${yearsText({ from: years[0], to: years[1], circa: 1 })}` : time === 1 ? 'known from texts' : '';
		return [cladeTitle(language.clade, language.name), time === 2 ? 'reconstructed' : when].filter(Boolean).join(', ');
	});
	const facts = $derived(
		[
			{ to: 'lexicon', text: count(view.total, 'word') },
			{ to: 'dialects', text: dialects.length ? count(dialects.length, 'dialect') : '' },
			{ to: 'texts', text: texts.length ? count(texts.length, 'text') : '' },
			{ to: 'sources', text: sources.length ? count(sources.length, 'source') : '' }
		].filter(({ text }) => text)
	);
</script>

<svelte:head>
	<title>{language.name} — Jambu</title>
	<meta
		name="description"
		content="{language.name}{about ? ` (${about})` : ''}: its {count(view.total, 'word')} in Jambu, where they come from, what became of the old sounds in them, and the languages that are closest to it."
	/>
</svelte:head>

{#key view}
	<div class="page-strip">
		<FieldSearch label="Search the words of {language.name}" {fields} bind:values={() => view.search, find} />
	</div>

	<article>
		<div class="map-head">
			<h1>{language.name}</h1>
			<p class="facts">
				{#each facts as { to, text }, i (to)}{i ? ', ' : ''}{#if view.searching}{text}{:else}<a href="#{to}">{text}</a>{/if}{/each}
			</p>
			{#if about}<p class="definition">{about[0].toUpperCase() + about.slice(1)}</p>{/if}
		</div>

		{#if !view.searching}
			<LanguageMap {view} />
			{#if old && !view.failure}<LanguageSounds {view} {old} />{/if}
		{/if}
		<LanguageWords {view} />
		{#if !view.searching}<LanguageRecord {view} />{/if}
	</article>
{/key}

<style>
	article {
		padding-bottom: 4rem;
	}
	.facts a {
		color: inherit;
	}
	.facts a:hover {
		color: var(--accent);
	}
</style>
