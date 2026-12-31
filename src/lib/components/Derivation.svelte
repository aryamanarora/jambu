<script lang="ts">
	// What the sound laws make of a word, on its own page: of an old word with all its descendants, or
	// of a descendant beside its relatives. Loads once the reader comes near it, and shows nothing for
	// a word that no laws lead to or from.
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
			{#await import('./laws/WordLaws.svelte') then { default: WordLaws }}<WordLaws {word} />{/await}
		{/if}
	</div>
{/key}
