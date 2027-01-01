<script lang="ts">
	import { base } from '$app/paths';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import BuiltWords from '$lib/components/BuiltWords.svelte';
	import Derivation from '$lib/components/Derivation.svelte';
	import FamilyCard from '$lib/components/FamilyCard.svelte';
	import FamilyMap from '$lib/components/FamilyMap.svelte';
	import FamilyMeanings from '$lib/components/FamilyMeanings.svelte';
	import FamilyWords from '$lib/components/FamilyWords.svelte';
	import FormWord from '$lib/components/FormWord.svelte';
	import QueryError from '$lib/components/QueryError.svelte';
	import Timeline, { type Dated } from '$lib/components/Timeline.svelte';
	import WordHead from '$lib/components/WordHead.svelte';
	import WordNotes from '$lib/components/WordNotes.svelte';
	import WordSources from '$lib/components/WordSources.svelte';
	import { familyFrom, type FamilyWord } from '$lib/family';
	import { FamilyView, type Spot } from '$lib/familyView.svelte';
	import { dated } from '$lib/periods';
	import { striptags } from '$lib/render';
	import { besideMap, remarksOn } from '$lib/scholars';
	import { isEarlier } from '$lib/texts';
	import type { TextDates } from '$lib/types';
	import { wordEntry, wordFamily, type About, type PageEntry, type PageFamily, type PageLanguage } from '$lib/wordPage';

	let { data } = $props();
	const entry = $derived(data.entry);

	const NOTHING: About = { variants: [], ancestry: [], alternates: [], comparisons: [], built: [], changes: [] };
	/** what comes later, where the page is not finished and the database has to answer */
	let answered = $state.raw<About | null>(null);
	const about = $derived(data.about instanceof Promise ? (answered ?? NOTHING) : data.about);
	/** everything that comes from this word */
	let view = $state.raw<FamilyView | null>(null);
	/** or, where nothing does, from the word that it comes from itself */
	let relatives = $state.raw<{ head: PageEntry; view: FamilyView } | null>(null);
	/** the earliest texts that its descendants in the old languages are cited from, by the ids of the words */
	let texts = $state.raw<Map<string, TextDates> | null>(null);
	let failure = $state.raw<unknown>(null);
	let open = $state.raw<{ words: FamilyWord[]; language: PageLanguage; place?: string; anchor: HTMLElement } | null>(null);

	$effect(() => {
		const { entry, family, dates } = data;
		// a stub of the printed addenda leads to the entry that it belongs to
		if (entry.redirect_to) void goto(`${base}/entries/${entry.redirect_to}`, { replaceState: true });
		let current = true;
		const viewOf = (gloss: string, family: PageFamily) => new FamilyView(familyFrom(gloss, family), family.dialects);
		const load = async () => {
			const about = await data.about;
			if (!current || !family) return;
			answered = about;
			const own = viewOf(entry.gloss, await family);
			if (!current) return;
			own.search.word = page.url.searchParams.get('word')?.trim() ?? '';
			view = own;
			const found = await dates;
			if (!current) return;
			texts = found ?? null;
			const origin = about.ancestry[0]?.[0];
			if (own.family.words.length || !origin) return;
			const head = await wordEntry(origin.id);
			if (!head) return;
			const theirs = viewOf('', await wordFamily(head.id));
			const others = theirs.languages.some(({ language }) => language.id !== entry.language_id);
			if (current && others) relatives = { head, view: theirs };
		};
		load().catch((error) => current && (failure = error));
		return () => {
			current = false;
			answered = view = relatives = texts = failure = open = null;
		};
	});

	const word = $derived(striptags(entry.word));
	const meaning = $derived(striptags(entry.gloss) || (/['‘]([^'’]{1,60})['’]/.exec(striptags(entry.etymology ?? ''))?.[1] ?? ''));
	const title = $derived(word || (meaning ? `‘${meaning}’` : 'No headword'));
	const older = $derived(relatives ? striptags(relatives.head.word) : '');

	const showWords = (words: FamilyWord[], language: PageLanguage, anchor: HTMLElement) => (open = { words, language, anchor });
	const showPlace = (spot: Spot, anchor: HTMLElement) =>
		(open = { words: spot.words, language: spot.language, place: spot.name, anchor });

	/** the word itself and its descendants in the old languages, as far as they have a date */
	const written = $derived.by((): Dated[] => {
		if (!view || !texts) return [];
		const own = dated(entry, entry.language?.name ?? '', about.cited);
		const later = view.languages.flatMap(({ language, old, words }): Dated[] => {
			if (!old) return [];
			// of a language the word with the earliest text, or else all of its words
			let [first, text] = [words[0], texts!.get(words[0].lemma.id)?.texts[0]];
			for (const one of words) {
				const its = texts!.get(one.lemma.id)?.texts[0];
				if (its && (!text || isEarlier(its, text))) [first, text] = [one, its];
			}
			const { sense, lemma } = first;
			const time = dated({ language_id: language.id, tags: lemma.tags }, language.name, texts!.get(lemma.id));
			if (!time) return [];
			const spellings = [...new Set(words.map((one) => one.word))].slice(0, 2).join(', ');
			const gloss = sense && sense !== view!.family.oldSense ? sense.name : '';
			const name = time.text && language.id !== entry.language_id ? `${language.name}, ${time.name}` : time.name;
			return [{ ...time, name, word: time.text ? first.word : spellings, gloss, href: `${base}/entries/${lemma.id}` }];
		});
		return own ? [{ ...own, word, own: true }, ...later] : later;
	});
	const mapped = $derived(!failure && (view ? view.spots.length > 0 : !!entry.lang_count));
	const remarks = $derived(remarksOn(entry, about.comparisons));
	const said = $derived(mapped ? besideMap(remarks) : { beside: [], below: remarks });
	const noted = $derived(mapped && remarks.length > 0);
	const today = $derived(view?.languages.filter(({ old }) => !old).length ?? 0);
</script>

<svelte:head>
	<title>{title} [{entry.id}] — Jambu</title>
	<meta
		name="description"
		content="{title}{word && meaning ? ` (${meaning})` : ''} — {entry.language?.name} headword [{entry.id}] in the Jambu etymological dictionary, aligned with its reflexes and sound changes across South Asian languages."
	/>
</svelte:head>

{#snippet notes()}<WordNotes id={entry.id} remarks={said.beside} below={said.below} />{/snippet}

<article>
	<WordHead {entry} {view} {...about} />

	{#if failure}
		<div class="map-below"><QueryError error={failure} /></div>
	{:else if view?.spots.length}
		<FamilyMap {view} head={word} notes={noted ? notes : undefined} onopen={showPlace} />
	{:else if !view && entry.lang_count}
		<!-- the place of the map, while its words are fetched -->
		<div class="map-spread" class:noted aria-busy="true">
			{#if noted}{@render notes()}{/if}
			<div class="map-plate" class:small={entry.lang_count < 5}><p class="muted fetching">Fetching the words…</p></div>
		</div>
	{/if}

	{#if view && written.length > 1}
		<section class="map-below">
			<header>
				<h2>Written down</h2>
				<p class="muted">By the earliest text that a dictionary cites, or else by the usual dates of the language, which are rough.</p>
			</header>
			<Timeline items={written} {today} />
		</section>
	{/if}

	<div class="laws">{#if view}<Derivation word={entry.id} />{/if}</div>

	{#if view?.family.words.length}
		<FamilyMeanings {view} />
		<FamilyWords {view} head={word} onopen={showWords} />
	{:else if relatives}
		<section class="relatives">
			<header>
				<h2>Its family</h2>
				<p class="muted">
					What other languages have made of <a class="eref" data-eref={relatives.head.id} href="{base}/entries/{relatives.head.id}"
						><FormWord word={relatives.head.word} /></a
					>{#if relatives.head.gloss}{' '}‘{striptags(relatives.head.gloss)}’{/if}. Its own page has all its words.
				</p>
			</header>
			{#if relatives.view.spots.length}
				<FamilyMap view={relatives.view} head={older} own={entry.language_id} onopen={showPlace} />
			{/if}
		</section>
	{:else if view}
		<p class="map-below muted">Jambu has no later words that come from it.</p>
	{/if}

	{#if about.built.length}<BuiltWords words={about.built} />{/if}
	{#if said.below.length}<WordNotes id={entry.id} remarks={said.below} beside={said.beside.length} />{/if}
	<WordSources {entry} variants={about.variants} words={view?.family.words ?? []} />
</article>

{#if open}
	{#key open}<FamilyCard {...open} {texts} onclose={() => (open = null)} />{/key}
{/if}

<style>
	article {
		padding-bottom: 4rem;
	}
	.fetching {
		display: grid;
		height: 100%;
		margin: 0;
		place-items: center;
		animation: fetching 0.3s 0.7s both;
	}
	@keyframes fetching {
		from {
			opacity: 0;
		}
	}
	.laws {
		padding-inline: var(--side);
	}
	.laws :global(section) {
		margin-bottom: 0;
	}
	.relatives > header {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.9rem;
		padding: 1.4rem var(--side) 0.6rem;
	}
	.relatives > header > * {
		margin: 0;
	}
</style>
