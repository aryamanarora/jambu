<script lang="ts">
	import { entryNumber, highlightText, type HighlightQuery } from '$lib/render';

	let { id, highlight = '', relaxed = false }: { id: string; highlight?: HighlightQuery; relaxed?: boolean } = $props();
</script>

{#if entryNumber(id)}<span class="id-tag">[{@html highlightText(id, highlight, relaxed)}]</span>{/if}
