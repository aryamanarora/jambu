<script lang="ts">
	// A small window beside what was clicked, or one at the side of the page that stays there while
	// somebody works on. On a phone both come up from below.
	import type { Snippet } from 'svelte';
	import { floatingPanel } from '$lib/floatingPanel';

	let {
		label,
		anchor,
		onclose,
		title,
		children
	}: {
		/** names the window for those who do not see it */
		label: string;
		/** it opens beside this element, and another click closes it; without one it stands at the side */
		anchor?: HTMLElement;
		onclose: () => void;
		title: Snippet;
		children: Snippet;
	} = $props();

	let card: HTMLElement;
	$effect(() => {
		const before = document.activeElement as HTMLElement | null;
		card.focus({ preventScroll: true });
		return () => before?.focus?.({ preventScroll: true });
	});
	function onpointerdown(event: PointerEvent) {
		if (anchor && !card.contains(event.target as Node)) onclose();
	}
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && onclose()} {onpointerdown} />

<div class="card-window" class:side={!anchor} bind:this={card} use:floatingPanel={anchor ?? null} role="dialog" aria-label={label} tabindex="-1">
	<div class="head">
		{@render title()}
		<button type="button" aria-label="Close" onclick={onclose}>×</button>
	</div>
	{@render children()}
</div>

<style>
	.card-window {
		position: fixed;
		z-index: 1100;
		width: 27rem;
		max-width: calc(100vw - 1rem);
		max-height: 26rem;
		padding: 0.6rem 1rem 0.8rem;
		overflow-y: auto;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		outline: 0;
		background: var(--paper);
		box-shadow: var(--shadow-md);
	}
	.side {
		inset: 0 0 0 auto;
		max-height: none;
		border-width: 0 0 0 1px;
		border-radius: 0;
	}
	.head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		font-size: 1.1rem;
		font-weight: 600;
	}
	.head :global(a) {
		color: var(--ink);
	}
	.head :global(a:hover) {
		color: var(--accent);
	}
	button {
		margin: -0.4rem -0.6rem -0.4rem 0;
		padding: 0 0.6rem;
		border: 0;
		background: none;
		color: var(--muted);
		font: inherit;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 2.2rem;
		cursor: pointer;
	}
	/* the words that it lists */
	.card-window :global(ul) {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.card-window :global(li) {
		padding: 0.35rem 0;
	}
	.card-window :global(.lemma) {
		margin-right: 0.35rem;
		font-size: 1.1rem;
	}
	@media (max-width: 760px) {
		.card-window {
			inset: auto 0 0 !important;
			width: auto;
			max-width: none;
			max-height: 62dvh !important;
			padding: 0.8rem var(--side) 1.2rem;
			overflow-y: auto !important;
			border-width: 1px 0 0;
			border-radius: 0;
		}
	}
</style>
