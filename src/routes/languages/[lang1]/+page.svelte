<script lang="ts">
	// One language: where it stands among its relatives, what its words come from, what became of the old
	// sounds in it, all its words, and who recorded them. While something is searched, the page shows
	// the words that were found and nothing else.
	import { tick, untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { cladeTitle } from '$lib/branches';
	import FieldSearch, { type Field } from '$lib/components/FieldSearch.svelte';
	import LanguageMap from '$lib/components/LanguageMap.svelte';
	import LanguageRecord from '$lib/components/LanguageRecord.svelte';
	import LanguageSounds from '$lib/components/LanguageSounds.svelte';
	import LanguageWords from '$lib/components/LanguageWords.svelte';
	import { kindName, placeOf } from '$lib/language';
	import { LanguageView, type LanguageSearch, type Place } from '$lib/languageView.svelte';
	import { periodOf } from '$lib/periods';
	import { yearsText } from '$lib/texts';

	let { data } = $props();

	const view = $derived(new LanguageView(data));
	const { language, time, kinds, sources, dialects, texts, example, old } = $derived(data);
	$effect(() => void view.load());

	// ---- the search, which is part of the address: a link to it can be sent -----------------

	/** The whole page as it was when a search began, until the history has it. */
	let left: Place | null = null;
	/** where it goes on when the search is over */
	let began = 0;
	let written = '';
	let wait: ReturnType<typeof setTimeout> | undefined;

	function find(search: LanguageSearch) {
		const before = view.searching;
		if (!before) [left, began] = [view.place(), scrollY];
		view.ask(search, view.change);
		if (view.searching !== before) scroll(before ? began : 0);
		clearTimeout(wait);
		wait = setTimeout(write, 250);
	}
	/** The first step of a search is one in the history too: going back shows the whole page again. */
	function write() {
		const address = view.link(view.search, view.change);
		written = new URL(address, location.href).search;
		if (written !== page.url.search) void goto(address, { keepFocus: true, noScroll: true, replaceState: !left });
	}
	afterNavigate(({ type, to }) => {
		left = null;
		// typing goes ahead of the address
		if (type === 'goto' && to?.url.search === written) return;
		clearTimeout(wait);
		view.read(page.url.searchParams);
	});

	/** The words may still be on their way, and without them the page is too short. */
	let awaited = $state(0);
	const scroll = (y: number) => tick().then(() => scrollTo(0, y));
	$effect(() => {
		if (view.lexicon && awaited) scroll(untrack(() => awaited)).then(() => (awaited = 0));
	});
	export const snapshot = {
		capture: (): Place => left ?? view.place(),
		restore(place: Place) {
			view.back(place);
			if (view.lexicon) scroll(place.y);
			else awaited = place.y;
		}
	};

	// ---- its fields and the head of the page ----------------------------------------------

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
