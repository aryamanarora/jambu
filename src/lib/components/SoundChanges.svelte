<script lang="ts">
	// What became of the sounds of a headword: by the sound laws in the languages that have them, and
	// in every word, in a table with a column for each sound.
	import type { FamilyWord, LanguageWords } from '$lib/family';
	import type { FamilyView } from '$lib/familyView.svelte';
	import { lawsOf } from '$lib/wordLaws';
	import type { PageLanguage } from '$lib/wordPage';
	import SoundTable from './SoundTable.svelte';

	let {
		id,
		view,
		groups,
		onopen
	}: {
		/** of the headword */
		id: string;
		view: FamilyView;
		groups: { title: string; items: LanguageWords[] }[];
		onopen: (words: FamilyWord[], language: PageLanguage, anchor: HTMLElement) => void;
	} = $props();
</script>

{#snippet table()}
	{#if view.aligned}<SoundTable {view} {groups} {onopen} />{/if}
{/snippet}

{#await lawsOf(id)}
	<p class="muted">Running the sound laws…</p>
{:then laws}
	{#if laws}
		<!-- the laws stand for the whole family, not for what somebody looks for in it -->
		<section hidden={view.searching}>
			<h3>By the sound laws <span class="muted">{laws.note}</span></h3>
			<laws.WordLaws word={id} />
		</section>
		{#if view.aligned}<h3>Sound by sound <span class="muted">Choose a sound for the map</span></h3>{/if}
	{/if}
	{@render table()}
{:catch}
	{@render table()}
{/await}

<style>
	section {
		margin-bottom: 2.4rem;
	}
	h3 {
		margin: 0 0 0.5rem;
		color: var(--accent);
		font-size: 1rem;
		font-weight: 400;
	}
	h3 > .muted {
		margin-left: 0.5rem;
	}
	p {
		margin: 0;
	}
</style>
