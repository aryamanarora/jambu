<script lang="ts">
	// How the sound laws lead to a word, as a closed line on its page, or that its language has none yet.
	// Loads once the reader comes near it, and shows nothing for a word that no law can lead to.
	import { lawsOf } from '$lib/wordLaws';
	import Fold from './Fold.svelte';

	let { word }: { word: string } = $props();
	let near = $state('');

	function approach(node: HTMLElement) {
		const watch = new IntersectionObserver(
			([seen]) => {
				if (!seen.isIntersecting) return;
				near = word;
				watch.disconnect();
			},
			{ rootMargin: '500px' }
		);
		watch.observe(node);
		return { destroy: () => watch.disconnect() };
	}
</script>

{#key word}
	<div use:approach>
		{#if near === word}
			{#await lawsOf(word) then { lab, without, WordLaws }}
				{#if lab}
					<Fold title="Sound laws" note={lab.note} lazy><WordLaws {lab} /></Fold>
				{:else if without}
					<p class="muted">No sound laws yet for {without.name}.</p>
				{/if}
			{/await}
		{/if}
	</div>
{/key}

<style>
	p {
		margin: 0 var(--side);
		padding: 0.45rem 0;
		border-bottom: 1px solid var(--border);
	}
</style>
