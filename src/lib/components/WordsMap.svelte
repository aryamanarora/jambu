<script lang="ts">
	// Beside a list of words: how many of them each language has, and below the map the old words,
	// languages and sources with the most of them. A click on any of these searches for it.
	import { languageAlone } from '$lib/branches';
	import type { Counted, WordSearch } from '$lib/wordSearch';
	import type { WordsView } from '$lib/wordsView.svelte';
	import CountMap from './CountMap.svelte';
	import SourceName from './SourceName.svelte';

	let { view, onfind }: { view: WordsView; onfind: (search: WordSearch) => void } = $props();

	const number = (n: number) => n.toLocaleString('en');
	const counts = $derived(new Map(view.byLanguage.map(({ id, words }) => [id, words])));
	const choose = (key: 'language' | 'from' | 'source', value: string) =>
		onfind({ ...view.search, [key]: view.search[key] === value ? '' : value });
	/** the languages that a source is about, without those that it only cites now and then */
	const focus = $derived(view.page.languages?.filter(({ words }, _, [most]) => words > most.words / 20).map(({ id }) => id));
	/** the names of the languages alone stand in two columns */
	const alone = $derived(!view.tally?.origins.length && view.sourceCount < 2);
	const SHOWN = $derived(alone ? 14 : 7);
</script>

{#snippet column(title: string, key: 'language' | 'from' | 'source', list: Counted[], total: number, value: (one: Counted) => string)}
	<section>
		<h2>{title}</h2>
		{#each list.slice(0, total > SHOWN ? SHOWN - 1 : SHOWN) as one (one.id)}
			<button class="row" aria-pressed={view.search[key] === value(one)} title={[one.name, one.apart].filter(Boolean).join(', ')} onclick={() => choose(key, value(one))}
				>{#if key === 'source'}<span class="source"
						><SourceName name={one.name} />{#if one.apart}<span class="text muted">{one.apart}</span>{/if}</span
					>{:else}<span class="text" class:word-text={key === 'from'}>{one.name || '…'}</span>{/if}<span class="n">{number(one.words)}</span></button
			>
		{/each}
		{#if total > SHOWN && key !== 'from'}<p class="muted">and {number(total - SHOWN + 1)} others</p>{/if}
	</section>
{/snippet}

{#if !view.page.placeless}<p class="shown muted">
	{view.only ? `${view.only.name} on the map` : `How many of the ${view.searching ? 'found words' : 'words'} are from each language`}
</p>{/if}
<div class="shows" class:counting={view.counting}>
	{#if !view.page.placeless}
		<CountMap
			languages={view.languages}
			{counts}
			{focus}
			label="Map of the languages that the listed words are from."
			says={(n) => (n ? `${number(n)} ${n === 1 ? 'word' : 'words'}` : 'None of these words')}
			again="Tap again to list its words"
			onpick={([id, name]) => choose('language', languageAlone({ id, name }))}
		/>
	{/if}
	<div class="map-key" class:alone>
		{#if view.tally?.origins.length}
			{@render column('Comes from', 'from', view.tally.origins, view.tally.origins.length, ({ id, name }) => `${name} [${id}]`)}
		{/if}
		{#if !view.only && (view.byLanguage.length > 1 || view.search.language)}
			{@render column('Language', 'language', view.byLanguage, view.byLanguage.length, languageAlone)}
		{/if}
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
	.alone section {
		columns: 2;
		column-gap: 1.8rem;
	}
	.alone h2 {
		column-span: all;
	}
	/* the marks above a letter are higher than the line */
	.map-key .row > .word-text {
		overflow: visible;
		overflow-x: clip;
		line-height: 1;
	}
	.map-key button.row:hover :is(.text, .source) {
		color: var(--accent);
	}
	/* its second line says which of several with the same name it is */
	.source {
		min-width: 0;
	}
	.source .text {
		display: block;
		overflow: hidden;
		padding-left: 0.8rem;
		text-overflow: ellipsis;
		white-space: nowrap;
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
