<script lang="ts">
	import { safe } from '$lib/render';

	let { content, scanId }: { content: string; scanId: string } = $props();
	let frame = $state<HTMLDivElement | null>(null);
	let clipped = $state(false);
	let expanded = $state(false);

	function measure() {
		if (!frame || expanded) return;
		clipped = frame.scrollHeight - frame.clientHeight > 1;
	}

	function toggle() {
		expanded = !expanded;
		if (!expanded) requestAnimationFrame(measure);
	}

	$effect(() => {
		// Entry routes reuse this component when navigating between headwords. Make the clipping
		// state belong to the current scan, and reattach load listeners to its current images.
		content;
		scanId;
		const node = frame;
		if (!node || typeof ResizeObserver === 'undefined') return;
		expanded = false;
		clipped = false;
		const observer = new ResizeObserver(measure);
		const images = [...node.querySelectorAll('img')];
		const frameId = requestAnimationFrame(measure);
		observer.observe(node);
		for (const image of images) image.addEventListener('load', measure);
		return () => {
			cancelAnimationFrame(frameId);
			observer.disconnect();
			for (const image of images) image.removeEventListener('load', measure);
		};
	});
</script>

<div>
	<div bind:this={frame} class="frame" class:expanded id={scanId}>
		{@html safe(content)}
	</div>
	{#if clipped && !expanded}<div class="fade" aria-hidden="true"></div>{/if}
	{#if clipped}
		<button type="button" onclick={toggle} aria-expanded={expanded} aria-controls={scanId}
			>{expanded ? 'Show less of the scan' : 'Show the whole scan'}</button
		>
	{/if}
</div>

<style>
	.frame {
		max-height: 24rem;
		overflow: hidden;
	}
	.frame.expanded {
		max-height: none;
	}
	.fade {
		position: relative;
		height: 5rem;
		margin-top: -5rem;
		background: linear-gradient(to bottom, transparent, var(--paper));
		pointer-events: none;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	:global(.source-scan) {
		margin: 0;
	}
	:global(.source-scan img) {
		display: block;
		max-width: 100%;
		height: auto;
		background: #fff;
	}
</style>
