<script module lang="ts">
	export const SOUNDS = 'Sound changes';
</script>

<script lang="ts">
	// The main part of the page of a word or a language: its words, or what became of their sounds. Where
	// there is both, one switch leads from one to the other, and the choice holds for the next page too.
	import type { Snippet } from 'svelte';
	import { folds } from '$lib/prefs.svelte';

	let {
		id,
		title = 'Words',
		both = false,
		onswitch,
		tools,
		children
	}: {
		id?: string;
		/** what stands there where there is nothing to choose */
		title?: string;
		/** there are sound changes too */
		both?: boolean;
		onswitch?: (sounds: boolean) => void;
		/** at the other end of the line */
		tools?: Snippet;
		children: Snippet<[sounds: boolean]>;
	} = $props();

	const sounds = $derived(both && folds.open(SOUNDS));
	function show(on: boolean) {
		if (on === sounds) return;
		folds.keep(SOUNDS, on);
		onswitch?.(on);
	}
</script>

<section class="map-below" {id}>
	<header>
		{#if both}
			<h2><button aria-pressed={!sounds} onclick={() => show(false)}>Words</button></h2>
			<h2><button aria-pressed={sounds} onclick={() => show(true)}>{SOUNDS}</button></h2>
		{:else}
			<h2>{title}</h2>
		{/if}
		{@render tools?.()}
	</header>
	{@render children(sounds)}
</section>

<style>
	/* set apart from what stands above, and further in than the lines around it */
	section {
		padding: 2.6rem calc(var(--side) + 1.5rem) 0;
	}
	section.map-below > header {
		gap: 0 1.6rem;
		margin: 0 -1.5rem 1.1rem;
		border-bottom: 1px solid var(--border);
	}
	h2 {
		padding-bottom: 0.4rem;
	}
	h2:has(button) {
		margin-bottom: -1px;
		padding: 0;
	}
	h2 button {
		padding: 0 0 0.4rem;
		border: solid transparent;
		border-width: 0 0 2px;
		background: none;
		color: var(--muted);
		font: inherit;
		cursor: pointer;
	}
	h2 button[aria-pressed='true'] {
		border-color: var(--accent);
		color: var(--ink);
	}
	h2 button:hover {
		color: var(--accent);
	}
	@media (max-width: 760px) {
		section {
			padding-inline: calc(var(--side) + 1rem);
		}
		section.map-below > header {
			margin-inline: -1rem;
		}
	}
</style>
