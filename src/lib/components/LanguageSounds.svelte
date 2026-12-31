<script lang="ts">
	// What became of the sounds of the old language in this one, laid out as in a grammar. Every change
	// leads to the words that show it.
	import { base } from '$app/paths';
	import { arrange, mainOutcomes, type LanguagePage, type LexiconWord, type Outcome, type Sound } from '$lib/language';
	import type { LanguageView } from '$lib/languageView.svelte';
	import Card from './Card.svelte';

	let { view, old }: { view: LanguageView; old: NonNullable<LanguagePage['old']> } = $props();

	const PLACES = ['first', 'mid', 'last'];
	const FEW = 15;
	const table = $derived(
		arrange(
			view.sounds
				.map(({ name, places }) => ({ name, places: places.map((place) => place && mainOutcomes(place).length > 0 ? place : null) }))
				.filter(({ places }) => places.some(Boolean))
		)
	);
	let all = $state(false);
	const clusters = $derived(all ? table.others : table.others.slice(0, FEW));

	/** k-, -k- or -k */
	const at = (sound: string, place: number) => `${place ? '-' : ''}${sound}${place < 2 ? '-' : ''}`;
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

{#snippet cell(sound: Sound)}
	<div class="sound">
		<a class="letter word-text" href="{base}/correspondences?p={old.id}&s={encodeURIComponent(sound.name)}" title="In every language">{sound.name}</a>
		<div>
			{#each sound.places as place, i}
				{#if place}
					<p>
						<span class="muted">{PLACES[i]}</span>
						{#each mainOutcomes(place) as outcome, rank (outcome.to)}
							<button
								class:changed={!rank && outcome.to !== sound.name}
								aria-label="{at(sound.name, i)} became {outcome.to || 'nothing'} in {percent(outcome.count, place.total)} percent"
								onclick={(event) => (open = { sound, place: i, outcome, anchor: event.currentTarget })}
								><span class="word-text">{outcome.to || '∅'}</span><span class="n">{percent(outcome.count, place.total)}</span></button
							>
						{/each}
					</p>
				{/if}
			{/each}
		</div>
	</div>
{/snippet}

<section class="map-below" class:waiting={!view.lexicon}>
	<header>
		<h2>What {old.name} sounds became</h2>
		<p class="muted">
			In percent of the old words, at the start, in the middle and at the end, without new endings. Purple: the sound has usually
			changed. Choose one for its words, or a letter to see it in every language.
		</p>
	</header>
	<div class="table">
		{#each table.rows as row, i (i)}
			{#each row as sound, k (k)}
				{#if sound}{@render cell(sound)}{:else}<div class="gap"></div>{/if}
			{/each}
		{/each}
	</div>
	{#if clusters.length}
		<div class="table clusters">
			{#each clusters as sound (sound.name)}{@render cell(sound)}{/each}
		</div>
		{#if clusters.length < table.others.length}
			<button class="more" onclick={() => (all = true)}>Show {count(table.others.length - clusters.length, 'more cluster')}</button>
		{/if}
	{/if}
</section>

{#if open}
	{@const { sound, place, outcome, anchor } = open}
	{@const name = at(sound.name, place)}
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
	.table {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 0.7rem 1.5rem;
	}
	.clusters {
		margin-top: 1.4rem;
		padding-top: 1.1rem;
		border-top: 1px solid var(--border);
	}
	.sound {
		display: grid;
		grid-template-columns: 34px minmax(0, 1fr);
	}
	.clusters .sound {
		grid-template-columns: 50px minmax(0, 1fr);
	}
	.letter {
		color: var(--ink);
		font-size: 1.45rem;
		line-height: 23px;
	}
	.letter:hover {
		color: var(--accent);
	}
	.sound p {
		padding-left: 37px;
		line-height: 23px;
		text-indent: -37px;
	}
	.sound p > * {
		text-indent: 0;
	}
	.sound p > .muted {
		display: inline-block;
		width: 37px;
	}
	.sound button {
		margin-right: 0.45rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		white-space: nowrap;
		cursor: pointer;
	}
	.sound .n {
		margin-left: 1px;
		color: var(--muted);
		font-size: 0.8rem;
		font-variant-numeric: lining-nums;
	}
	.sound .changed,
	.sound button:hover,
	.sound button:hover .n {
		color: var(--accent);
	}
	.more {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		line-height: 32px;
		cursor: pointer;
	}
	.map-below > .more {
		margin-top: 0.5rem;
	}
	ul + .more {
		display: inline-block;
		margin-top: 0.3rem;
	}
	@media (max-width: 1100px) {
		.table {
			grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
		}
		.gap {
			display: none;
		}
	}
	@media (max-width: 760px) {
		.table {
			grid-template-columns: 1fr 1fr;
			gap: 0.7rem 1rem;
		}
		.sound {
			grid-template-columns: 30px minmax(0, 1fr);
		}
		.clusters .sound {
			grid-template-columns: 44px minmax(0, 1fr);
		}
		.sound p {
			line-height: 28px;
		}
		.letter {
			line-height: 28px;
		}
	}
</style>
