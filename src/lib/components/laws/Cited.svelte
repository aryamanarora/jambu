<script lang="ts">
	// Where a book describes a law. A number opens the scan at that place.
	import { pieces } from '$lib/laws/cited';
	import type { Book } from '$lib/laws/laws';

	let { reference, books }: { reference: string; books: Record<string, Book> } = $props();
</script>

{#each pieces(reference, books) as { text, title, href }}{#if href}<a {href} {title} target="_blank" rel="noopener">{text}</a>{:else if title}<span {title}>{text}</span>{:else}{text}{/if}{:else}No reference yet{/each}.

<style>
	@media (max-width: 960px) {
		/* room for a finger around a number, without moving the line */
		a { margin: 0 -0.2rem; padding: 0.55rem 0.2rem; }
	}
</style>
