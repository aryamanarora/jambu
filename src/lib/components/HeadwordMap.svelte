<script lang="ts">
	// Beside the list of headwords: the languages in which the word lives on that is pointed at, or how
	// many of the listed words live on in each language. Below the map, the texts and languages that the
	// listed words are from.
	import { EARLIEST } from '$lib/headwords';
	import type { HeadwordSearch, HeadwordView } from '$lib/headwordView.svelte';
	import CountMap from './CountMap.svelte';

	let { view, onfind }: { view: HeadwordView; onfind: (search: HeadwordSearch) => void } = $props();

	const number = (n: number) => n.toLocaleString('en');
	const below = $derived((view.all?.below ?? []).map((id) => view.languages.get(id)!));
	const pointed = $derived(view.pointed);

	const SHOWN = 7;
	const languages = $derived(
		view.page.languages
			.map(({ id, name }, i) => ({ id, name, n: view.counts.languages[i] }))
			.filter(({ id, n }) => n || id === view.search.language)
			.sort((a, b) => b.n - a.n)
	);
	const choose = (key: 'language' | 'earliest', value: string) =>
		onfind({ ...view.search, [key]: view.search[key] === value ? '' : value });
</script>

<p class="shown" aria-live="off">
	{#if pointed}
		<span class="word-text">{pointed.word || '…'}</span>
		{#if pointed.gloss}‘{pointed.gloss}’{/if}
		<span class="muted">{pointed.count ? `lives on in ${pointed.count === 1 ? 'one language' : `${pointed.count} languages`}` : 'lives on nowhere'}</span>
	{:else}
		<span class="muted">How many of the {view.searching || view.letter ? 'listed' : 'old'} words live on in each language</span>
	{/if}
</p>
<CountMap
	languages={below}
	counts={view.living}
	plain={!!pointed}
	label="Map of the languages in which the listed words live on."
	says={(n) => (pointed ? '' : n ? `${number(n)} ${n === 1 ? 'word' : 'words'} of the list` : 'None of the list')}
	again="Tap again to list what lives on in it"
	onpick={([, name]) => onfind({ ...view.search, in: view.search.in === name ? '' : name })}
/>
<div class="map-key">
	<section>
		<h2>Earliest text</h2>
		{#each EARLIEST as text, i (text)}
			<button class="row" aria-pressed={view.search.earliest === text} onclick={() => choose('earliest', text)}
				><span class="text">{text}</span><span class="n">{number(view.counts.earliest[i])}</span></button
			>
		{/each}
	</section>
	<section>
		<h2>Language</h2>
		{#each languages.slice(0, languages.length > SHOWN ? SHOWN - 1 : SHOWN) as { id, name, n } (id)}
			<button class="row" aria-pressed={view.search.language === id} onclick={() => choose('language', id)}
				><span class="text">{name}</span><span class="n">{number(n)}</span></button
			>
		{/each}
		{#if languages.length > SHOWN}<p class="muted">and {languages.length - SHOWN + 1} others</p>{/if}
	</section>
</div>

<style>
	p {
		margin: 0;
	}
	.shown {
		overflow: hidden;
		line-height: 28px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.shown .word-text {
		font-size: 1.12rem;
	}
	.map-key {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0 2rem;
		padding: 0.4rem 0 0.8rem;
	}
	.map-key .row {
		grid-template-columns: minmax(0, 1fr) auto;
	}
	.map-key button.row:hover .text {
		color: var(--accent);
	}
	.map-key p {
		line-height: 23px;
	}
	@media (max-width: 960px) {
		.shown {
			white-space: normal;
		}
		.map-key {
			padding-inline: 0;
			columns: auto;
		}
	}
</style>
