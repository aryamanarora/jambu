<script lang="ts">
	// The sounds of an old language laid out as in its grammar, each with what became of it at the start,
	// in the middle and at the end of words. Groups of consonants stand below, the most frequent first.
	import type { Snippet } from 'svelte';
	import { base } from '$app/paths';
	import { arrange, type Sound } from '$lib/language';

	let {
		sounds,
		old,
		outcomes,
		all = $bindable(false)
	}: {
		sounds: Sound[];
		/** the id of the old language */
		old: string;
		/** what became of a sound at one place, 0 at the start, 1 in the middle, 2 at the end */
		outcomes: Snippet<[Sound, number]>;
		/** all groups are shown */
		all?: boolean;
	} = $props();

	const PLACES = ['first', 'mid', 'last'];
	const FEW = 15;
	const table = $derived(arrange(sounds));
	const groups = $derived(all ? table.others : table.others.slice(0, FEW));
	const more = $derived(table.others.length - groups.length);
</script>

{#snippet cell(sound: Sound)}
	<div class="sound">
		<a class="letter word-text" href="{base}/correspondences?p={old}&s={encodeURIComponent(sound.name)}" title="In every language">{sound.name}</a>
		<div>
			{#each sound.places as place, i}
				{#if place}<p><span class="muted">{PLACES[i]}</span>{' '}{@render outcomes(sound, i)}</p>{/if}
			{/each}
		</div>
	</div>
{/snippet}

<div class="table">
	{#each table.rows as row, i (i)}
		{#each row as sound, k (k)}
			{#if sound}{@render cell(sound)}{:else}<div class="gap"></div>{/if}
		{/each}
	{/each}
</div>
{#if groups.length}
	<div class="table groups">
		{#each groups as sound (sound.name)}{@render cell(sound)}{/each}
	</div>
	{#if more}<button class="more" onclick={() => (all = true)}>Show {more.toLocaleString('en')} more {more === 1 ? 'cluster' : 'clusters'}</button>{/if}
{/if}

<style>
	p {
		margin: 0;
	}
	.table {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 0.7rem 1.5rem;
	}
	.groups {
		margin-top: 1.4rem;
		padding-top: 1.1rem;
		border-top: 1px solid var(--border);
	}
	.sound {
		display: grid;
		grid-template-columns: 34px minmax(0, 1fr);
	}
	.groups .sound {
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
	.sound p > :global(*) {
		text-indent: 0;
	}
	.sound p > .muted {
		display: inline-block;
		width: 37px;
	}
	/* an outcome, with a number behind it */
	.sound p :global(.outcome) {
		display: inline-block;
		margin-right: 0.45rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		white-space: nowrap;
		cursor: pointer;
	}
	.sound p :global(.n) {
		margin-left: 1px;
		color: var(--muted);
		font-size: 0.8rem;
		font-variant-numeric: lining-nums;
	}
	.sound p :global(.changed),
	.sound p :global(.outcome:hover),
	.sound p :global(.outcome:hover .n) {
		color: var(--accent);
	}
	.more {
		margin-top: 0.5rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		line-height: 32px;
		cursor: pointer;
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
			gap: 0.7rem;
		}
		.sound {
			grid-template-columns: 27px minmax(0, 1fr);
		}
		.groups .sound {
			grid-template-columns: 42px minmax(0, 1fr);
		}
		.sound p {
			padding-left: 33px;
			line-height: 28px;
			text-indent: -33px;
		}
		.sound p > .muted {
			width: 33px;
		}
		.letter {
			line-height: 28px;
		}
	}
</style>
