<script lang="ts">
	import { base } from '$app/paths';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import BuiltWords from '$lib/components/BuiltWords.svelte';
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
	import {
		getAllDialects,
		getAlternates,
		getAncestryChain,
		getCrossFamilyComparisons,
		getDerivedTree,
		getEntryAlignment,
		getEntryVariants,
		getLemma,
		getReflexAlignment,
		type AlignSeg,
		type AlternateEtymon,
		type AncestorRef,
		type DerivedNode
	} from '$lib/query';
	import { striptags } from '$lib/render';
	import type { CrossFamilyComparison, Language, Lemma } from '$lib/types';

	let { data } = $props();
	const entry = $derived(data.entry);

	interface About {
		variants: Lemma[];
		ancestry: AncestorRef[][];
		alternates: AlternateEtymon[];
		comparisons: CrossFamilyComparison[];
		built: DerivedNode[];
		changes: AlignSeg[];
	}
	const NOTHING: About = { variants: [], ancestry: [], alternates: [], comparisons: [], built: [], changes: [] };
	let about = $state.raw(NOTHING);
	/** everything that comes from this word */
	let view = $state.raw<FamilyView | null>(null);
	/** or, where nothing does, from the word that it comes from itself */
	let relatives = $state.raw<{ head: Lemma; view: FamilyView } | null>(null);
	let failure = $state.raw<unknown>(null);
	let open = $state.raw<{ words: FamilyWord[]; language: Language; place?: string; anchor: HTMLElement } | null>(null);

	$effect(() => {
		const { id, gloss, redirect_to } = entry;
		// a stub of the printed addenda leads to the entry that it belongs to
		if (redirect_to) void goto(`${base}/entries/${redirect_to}`, { replaceState: true });
		let current = true;
		const family = async (of: string, gloss: string) => {
			const [alignment, dialects] = await Promise.all([getEntryAlignment(of), getAllDialects()]);
			return new FamilyView(familyFrom(gloss, alignment), dialects);
		};
		const load = async () => {
			const words = family(id, gloss);
			const [variants, ancestry, alternates, comparisons, built, changes] = await Promise.all([
				getEntryVariants(id),
				getAncestryChain(id),
				getAlternates(id),
				getCrossFamilyComparisons(id),
				getDerivedTree(id),
				getReflexAlignment(id)
			]);
			if (!current) return;
			about = { variants, ancestry, alternates, comparisons, built, changes };
			const own = await words;
			if (!current) return;
			own.search.word = page.url.searchParams.get('word')?.trim() ?? '';
			view = own;
			const origin = ancestry[0]?.[0];
			if (own.family.words.length || !origin) return;
			const [head, theirs] = await Promise.all([getLemma(origin.id), family(origin.id, '')]);
			const others = theirs.languages.some(({ language }) => language.id !== entry.language_id);
			if (current && head && others) relatives = { head, view: theirs };
		};
		load().catch((error) => current && (failure = error));
		return () => {
			current = false;
			about = NOTHING;
			view = relatives = failure = open = null;
		};
	});

	const word = $derived(striptags(entry.word));
	const meaning = $derived(striptags(entry.gloss) || (/['‘]([^'’]{1,60})['’]/.exec(striptags(entry.etymology ?? ''))?.[1] ?? ''));
	const title = $derived(word || (meaning ? `‘${meaning}’` : 'No headword'));
	const older = $derived(relatives ? striptags(relatives.head.word) : '');

	const showWords = (words: FamilyWord[], language: Language, anchor: HTMLElement) => (open = { words, language, anchor });
	const showPlace = (spot: Spot, anchor: HTMLElement) =>
		(open = { words: spot.words, language: spot.language, place: spot.name, anchor });

	/** the word itself and its descendants in the old languages, as far as they have a date */
	const written = $derived.by((): Dated[] => {
		if (!view) return [];
		const own = dated(entry, entry.language?.name ?? '');
		const later = view.languages.flatMap(({ language, old, words }): Dated[] => {
			const time = old ? dated(words[0].lemma, language.name) : null;
			if (!time) return [];
			const { sense, lemma } = words[0];
			const spellings = [...new Set(words.map((one) => one.word))].slice(0, 2).join(', ');
			const gloss = sense && sense !== view!.family.oldSense ? sense.name : '';
			return [{ ...time, word: spellings, gloss, href: `${base}/entries/${lemma.id}` }];
		});
		return own ? [{ ...own, word, own: true }, ...later] : later;
	});
	const today = $derived(view?.languages.filter(({ old }) => !old).length ?? 0);
</script>

<svelte:head>
	<title>{title} [{entry.id}] — Jambu</title>
	<meta
		name="description"
		content="{title}{word && meaning ? ` (${meaning})` : ''} — {entry.language?.name} headword [{entry.id}] in the Jambu etymological dictionary, aligned with its reflexes and sound changes across South Asian languages."
	/>
</svelte:head>

<article>
	<WordHead {entry} {view} {...about} />

	{#if failure}
		<div class="map-below"><QueryError error={failure} /></div>
	{:else if view?.spots.length}
		<FamilyMap {view} head={word} onopen={showPlace} />
	{:else if !view && entry.lang_count}
		<!-- the place of the map, while its words are fetched -->
		<div class="map-spread" aria-busy="true"><div class="map-plate" class:small={entry.lang_count < 5}></div></div>
	{/if}

	{#if view && written.length > 1}
		<section class="map-below">
			<header>
				<h2>Written down</h2>
				<p class="muted">The usual dates of the old texts and languages, which are rough.</p>
			</header>
			<Timeline items={written} {today} />
		</section>
	{/if}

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

	{#if about.built.length || data.graph.derived.length}
		<BuiltWords words={about.built.length ? about.built : data.graph.derived.map((one) => ({ ...one, children: [] }))} />
	{/if}
	<WordNotes {entry} comparisons={about.comparisons} />
	<WordSources {entry} variants={about.variants} words={view?.family.words ?? []} />
</article>

{#if open}
	{#key open}<FamilyCard {...open} onclose={() => (open = null)} />{/key}
{/if}

<style>
	article {
		padding-bottom: 4rem;
	}
	.map-plate.small {
		height: clamp(300px, 46dvh, 460px);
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
