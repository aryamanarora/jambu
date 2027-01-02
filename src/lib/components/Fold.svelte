<script lang="ts">
	// A part of a page that is one line until somebody opens it: its title, and in a few words what is
	// in it. What a reader opens is open on the next page too.
	import type { Snippet } from 'svelte';
	import { folds } from '$lib/prefs.svelte';

	let {
		title,
		n,
		note,
		words,
		gist,
		lazy = false,
		children
	}: {
		title: string;
		/** how many there are */
		n?: number;
		note?: string;
		/** or some of the words in it */
		words?: string[];
		/** or both */
		gist?: Snippet;
		/** what is in it is not made before it is opened; the finished page has it otherwise */
		lazy?: boolean;
		children: Snippet;
	} = $props();
	const open = $derived(folds.open(title));
</script>

<details class="fold" {open} ontoggle={(event) => folds.keep(title, event.currentTarget.open)}>
	<summary>
		<h2>{title}</h2>
		{#if n}<span class="n">{n}</span>{/if}
		{#if words}<span class="note word-text">{[...new Set(words)].join(', ')}</span>{:else if note || gist}<span class="note">{note}{@render gist?.()}</span>{/if}
	</summary>
	{#if open || !lazy}<div class="inside">{@render children()}</div>{/if}
</details>

<style>
	.fold {
		margin-inline: var(--side);
		border-bottom: 1px solid var(--border);
	}
	summary {
		display: flex;
		align-items: baseline;
		gap: 0 0.5rem;
		padding: 0.45rem 0;
		cursor: pointer;
	}
	summary::before {
		flex: none;
		align-self: center;
		margin-right: 0.1rem !important;
		color: var(--muted);
	}
	h2 {
		flex: none;
		margin: 0;
		font-size: 1.05rem;
	}
	summary:hover h2 {
		color: var(--accent);
	}
	.n,
	.note {
		color: var(--muted);
		font-variant-numeric: lining-nums tabular-nums;
	}
	.note {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.fold[open] .note {
		visibility: hidden;
	}
	/* away from the lines around it, and as far in as the title */
	.inside {
		padding: 0.5rem 1.1rem 1.6rem;
	}
	@media (max-width: 760px) {
		summary {
			padding: 0.65rem 0;
		}
	}
</style>
