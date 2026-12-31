<script lang="ts">
	// Renders structured tags (including DB-generated dialect tags) as words in the colour of their category.
	import { tagCategory, tagLabel } from '$lib/tags';
	import { highlightText, type HighlightQuery } from '$lib/render';
	let { tags, highlight, relaxed = false }: { tags?: string | null; highlight?: HighlightQuery; relaxed?: boolean } = $props();
	const list = $derived((tags ?? '').split(/\s+/).filter(Boolean));
</script>

{#if list.length}
	<span class="tags">
		{#each list as t (t)}
			<span class="tag {tagCategory(t)}" title={tagLabel(t)}>{@html highlightText(tagLabel(t), highlight, relaxed)}</span>
		{/each}
	</span>
{/if}

<style>
	.tags {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 0 0.6em;
		margin-left: 0.35em;
	}
	.tag {
		font-size: 0.92rem;
		white-space: nowrap;
	}
	.tag.gender {
		color: var(--berry);
	}
	.tag.grammatical {
		color: var(--tag-gram);
	}
	.tag.source {
		color: var(--tag-source);
	}
	.tag.era {
		color: var(--tag-era);
	}
	.tag.dialect {
		color: var(--accent);
	}
</style>
