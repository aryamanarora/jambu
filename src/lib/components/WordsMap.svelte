<script lang="ts">
	// Beside a list of words: how many of them each language has, and below the map the old words,
	// languages and sources with the most of them. A click on any of these searches for it.
	import type { Counted, WordSearch } from '$lib/wordSearch';
	import type { WordsView } from '$lib/wordsView.svelte';
	import CountMap from './CountMap.svelte';

	let { view, onfind }: { view: WordsView; onfind: (search: WordSearch) => void } = $props();

	const number = (n: number) => n.toLocaleString('en');
	const counts = $derived(new Map(view.byLanguage.map(({ id, words }) => [id, words])));
	const choose = (key: 'language' | 'from' | 'source', value: string) =>
		onfind({ ...view.search, [key]: view.search[key] === value ? '' : value });
	const SHOWN = 7;
</script>

{#snippet column(title: string, key: 'language' | 'from' | 'source', list: Counted[], total: number, value: (one: Counted) => string)}
	<section>
		<h2>{title}</h2>
		{#each list.slice(0, total > SHOWN ? SHOWN - 1 : SHOWN) as one (one.id)}
			<button class="row" aria-pressed={view.search[key] === value(one)} title={one.name} onclick={() => choose(key, value(one))}
				><span class="text" class:word-text={key === 'from'}>{one.name || '…'}</span><span class="n">{number(one.words)}</span></button
			>
		{/each}
		{#if total > SHOWN && key !== 'from'}<p class="muted">and {number(total - SHOWN + 1)} others</p>{/if}
	</section>
{/snippet}

<p class="shown muted">How many of the {view.searching ? 'found words' : 'words'} are from each language</p>
<div class="shows" class:counting={view.counting}>
	<CountMap
		languages={view.languages}
		{counts}
		label="Map of the languages that the listed words are from."
		says={(n) => (n ? `${number(n)} ${n === 1 ? 'word' : 'words'}` : 'None of these words')}
		again="Tap again to list its words"
		onpick={([, name]) => choose('language', name)}
	/>
	<div class="map-key">
		{#if view.tally?.origins.length}
			{@render column('Comes from', 'from', view.tally.origins, view.tally.origins.length, ({ id, name }) => `${name} [${id}]`)}
		{/if}
		{@render column('Language', 'language', view.byLanguage, view.byLanguage.length, ({ name }) => name)}
		{#if view.sourceCount > 1}
			{@render column('Source', 'source', view.bySource, view.sourceCount, ({ id, name }) => `${name} [${id}]`)}
		{/if}
	</div>
</div>

<style>
	p {
		margin: 0;
	}
	.shown {
		line-height: 28px;
	}
	.shows {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
	}
	.counting {
		opacity: 0.6;
	}
	.map-key {
		display: grid;
		grid-auto-columns: minmax(0, 1fr);
		grid-auto-flow: column;
		gap: 0 1.8rem;
		padding: 0.4rem 0 0.8rem;
	}
	.map-key .row {
		grid-template-columns: minmax(0, 1fr) auto;
	}
	/* the marks above a letter are higher than the line */
	.map-key .row > .word-text {
		overflow: visible;
		overflow-x: clip;
		line-height: 1;
	}
	.map-key button.row:hover .text {
		color: var(--accent);
	}
	.map-key p {
		line-height: 23px;
	}
	@media (max-width: 960px) {
		.map-key {
			grid-auto-flow: row;
			gap: 0.8rem 0;
			padding-inline: 0;
			columns: auto;
		}
	}
</style>
