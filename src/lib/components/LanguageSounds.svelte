<script lang="ts">
	// What became of the sounds of the old language in this one, laid out as in a grammar. Every change
	// leads to the words that show it.
	import { base } from '$app/paths';
	import { mainOutcomes, placedName, type LanguagePage, type LexiconWord, type Outcome, type Sound } from '$lib/language';
	import type { LanguageView } from '$lib/languageView.svelte';
	import Card from './Card.svelte';
	import SoundGrid from './SoundGrid.svelte';

	let { view, old }: { view: LanguageView; old: NonNullable<LanguagePage['old']> } = $props();

	const sounds = $derived(
		view.sounds
			.map(({ name, places }) => ({ name, places: places.map((place) => place && mainOutcomes(place).length > 0 ? place : null) }))
			.filter(({ places }) => places.some(Boolean))
	);
	const percent = (count: number, total: number) => Math.round((100 * count) / total);

	let open = $state.raw<{ sound: Sound; place: number; outcome: Outcome; anchor: HTMLElement } | null>(null);
	const EXAMPLES = 8;
	/** the first word of each old one, those first whose old word many languages have */
	function examples(words: LexiconWord[]): LexiconWord[] {
		const first = new Map([...words].reverse().map((word) => [word.sounds!.from, word]));
		return [...first.values()].sort((a, b) => b.sounds!.from.heirs - a.sounds!.from.heirs).slice(0, EXAMPLES);
	}
	const count = (n: number, one: string) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;
</script>

<section class="map-below" class:waiting={!view.lexicon}>
	<header>
		<h2>What {old.name} sounds became</h2>
		<p class="muted">
			In percent of the old words, at the start, in the middle and at the end, without new endings. Purple: the sound has usually
			changed. Choose one for its words, or a letter to see it in every language.
		</p>
	</header>
	<SoundGrid {sounds} old={old.id}>
		{#snippet outcomes(sound, at)}
			{@const { total } = sound.places[at]!}
			{#each mainOutcomes(sound.places[at]!) as outcome, rank (outcome.to)}
				<button
					class="outcome"
					class:changed={!rank && outcome.to !== sound.name}
					aria-label="{placedName(sound.name, at)} became {outcome.to || 'nothing'} in {percent(outcome.count, total)} percent"
					onclick={(event) => (open = { sound, place: at, outcome, anchor: event.currentTarget })}
					><span class="word-text">{outcome.to || '∅'}</span><span class="n">{percent(outcome.count, total)}</span></button
				>
			{/each}
		{/snippet}
	</SoundGrid>
</section>

{#if open}
	{@const { sound, place, outcome, anchor } = open}
	{@const name = placedName(sound.name, place)}
	{#key open}
		<Card label="{name} became {outcome.to || 'nothing'}" {anchor} onclose={() => (open = null)}>
			{#snippet title()}
				<span
					><span class="word-text">{name}</span>
					{#if outcome.to}became <span class="word-text">{outcome.to}</span>{:else}was lost{/if}</span
				>
			{/snippet}
			<p class="muted">In {outcome.count.toLocaleString('en')} of {count(sound.places[place]!.total, 'old word')}, for example</p>
			<ul>
				{#each examples(outcome.words) as { rid, word, gloss, sounds } (rid)}
					<li>
						<a class="lemma" href="{base}/entries/{sounds!.from.id}">{sounds!.from.word}</a><span class="muted">became</span>
						<span class="lemma-word">{word}</span>{#if gloss}{' '}<span class="muted">‘{gloss.length > 40 ? `${gloss.slice(0, 40).trimEnd()}…` : gloss}’</span>{/if}
					</li>
				{/each}
			</ul>
			<a class="more" href={view.link({}, { sound: sound.name, at: place, now: outcome.to })}
				>List {outcome.words.length === 1 ? 'this word' : `all ${outcome.words.length.toLocaleString('en')} words`}</a
			>
		</Card>
	{/key}
{/if}

<style>
	/* keeps the words out of sight until the table is here, which would push them down */
	.waiting {
		min-height: 100vh;
	}
	p {
		margin: 0;
	}
	.more {
		display: inline-block;
		margin-top: 0.3rem;
		line-height: 32px;
	}
</style>
