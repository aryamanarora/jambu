<script lang="ts">
	// How the sound laws lead to a word, as a closed line on its page. Loads once the reader comes near
	// it, and shows nothing for a word that no laws lead to.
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
			{#await lawsOf(word) then laws}
				{#if laws}<Fold title="Sound laws" note={laws.note} lazy><laws.WordLaws {word} /></Fold>{/if}
			{/await}
		{/if}
	</div>
{/key}
