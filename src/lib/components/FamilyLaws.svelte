<script lang="ts">
	// What the sound laws make of the words that come from the headword, and which languages have none yet.
	import { base } from '$app/paths';
	import type { FamilyView } from '$lib/familyView.svelte';

	let { view }: { view: FamilyView } = $props();

	const SHOWN = 8;
	let all = $state(false);
	const { lawless } = $derived(view);
	const named = $derived(all || lawless.length <= SHOWN + 2 ? lawless : lawless.slice(0, SHOWN));
	const some = $derived(view.searching || view.chosen !== null);
</script>

{#await view.runLaws()}
	<p class="muted">Running the sound laws…</p>
{:then { lab, WordLaws }}
	{#if lab}<WordLaws {lab} fits={some ? view.fitting : undefined} />{/if}
	{#if !some}
		<p class="muted">
			{#if lawless.length}
				{lab ? 'No sound laws yet' : 'No sound laws have been written yet'} for {#each named as { id, name }, i (id)}{i ? (i === lawless.length - 1 ? ' and ' : ', ') : ''}<a href="{base}/languages/{id}">{name}</a>{/each}{#if named.length < lawless.length}{' '}and <button onclick={() => (all = true)}>{lawless.length - named.length} more</button>{/if}.
			{:else if !lab}
				The sound laws cannot be tried on any of these words.
			{/if}
		</p>
	{/if}
{:catch}
	<p class="muted">The sound laws could not be loaded. Load the page again to try once more.</p>
{/await}

<style>
	p {
		margin: 1.2rem 0 0;
	}
	p:first-child {
		margin-top: 0;
	}
	a:not(:hover) {
		color: inherit;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
</style>
