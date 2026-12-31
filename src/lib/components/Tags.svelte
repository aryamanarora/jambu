<script lang="ts">
	// Renders structured tags (including DB-generated dialect tags) as words in the colour of their category.
	import { tagCategory, tagLabel } from '$lib/tags';
	import { highlightText, type HighlightQuery } from '$lib/render';
	let { tags, highlight, relaxed = false }: { tags?: string | null; highlight?: HighlightQuery; relaxed?: boolean } = $props();
	/** Some words were recorded in more than a hundred villages: so many places are named at first. */
	const PLACES = 8;
	let all = $state(false);
	const list = $derived((tags ?? '').split(/\s+/).filter(Boolean).map((tag) => ({
		tag, kind: tagCategory(tag), label: tagLabel(tag), html: highlightText(tagLabel(tag), highlight, relaxed)
	})));
	const places = $derived(list.filter(({ kind }) => kind === 'dialect'));
	const folded = $derived.by(() => {
		if (all || places.length <= PLACES + 2) return new Set();
		const found = places.filter(({ html }) => html.includes('<mark')); // what the reader looks for stays in sight
		const named = new Set([...found, ...places].slice(0, PLACES));
		return new Set(places.filter((place) => !named.has(place)));
	});
</script>

{#if list.length}
	<span class="tags">
		{#each list as entry (entry.tag)}
			{#if !folded.has(entry)}<span class="tag {entry.kind}" title={entry.label}>{@html entry.html}</span>{/if}
		{/each}
		{#if folded.size}<button class="tag dialect" onclick={() => (all = true)}>and {folded.size} more places</button>{/if}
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
	button.tag {
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		font-size: 0.92rem;
		cursor: pointer;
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
