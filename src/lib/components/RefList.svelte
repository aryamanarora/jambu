<script lang="ts">
	import type { Reference } from '$lib/types';
	import type { HighlightQuery } from '$lib/render';
	import ReferenceLink from './ReferenceLink.svelte';

	let { references = [], highlight, relaxed = false }: { references?: (Partial<Reference> & { id: string })[]; highlight?: HighlightQuery; relaxed?: boolean } = $props();
	// attachReferences already combines repeated locators for one source; retain a defensive dedupe.
	const refs = $derived([...new Map(references.map((r) => [r.id, r])).values()]);
</script>

{#if refs.length}
	<span class="references">{#each refs as reference (reference.id)}<span><ReferenceLink {reference} {highlight} {relaxed} /></span>{/each}</span>
{:else}<span class="faint">—</span>{/if}

<style>
	.references { display: inline-flex; flex-wrap: wrap; gap: 0 0.35rem; max-width: 100%; }
	.references > :not(:last-child)::after { content: ','; }
</style>
