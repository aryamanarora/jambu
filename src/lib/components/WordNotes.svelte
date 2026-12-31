<script lang="ts">
	// What dictionaries and articles write about a word, each with its source beside it.
	import { base } from '$app/paths';
	import { comparisonLabel } from '$lib/comparisons';
	import { entryNumber, md, safe, striptags } from '$lib/render';
	import type { CrossFamilyComparison, EntryTextBlock, Lemma, Reference } from '$lib/types';
	import CollapsibleSourceScan from './CollapsibleSourceScan.svelte';
	import FormWord from './FormWord.svelte';
	import ReferenceLink from './ReferenceLink.svelte';

	let { entry, comparisons }: { entry: Lemma; comparisons: CrossFamilyComparison[] } = $props();

	const sourceOf = (block: EntryTextBlock): (Partial<Reference> & { id: string }) | null =>
		block.source_id
			? {
					id: block.source_id,
					short: block.source_label,
					source: block.source_citation,
					editor: block.source_editor,
					ocr: block.source_ocr ?? false,
					lemma_count: block.source_lemma_count ?? 0,
					locator: block.locator ?? undefined
				}
			: null;
	/** some articles say no more than the headword itself */
	const bare = (text: string) => striptags(text).replace(/[-\s.]+$/, '');
	const blocks = $derived((entry.text_blocks ?? []).filter((block) => bare(block.content) !== bare(entry.word)));
	// databases that were built before articles were kept apart have them in one text
	const joined = $derived(entry.text_blocks?.length ? [] : (entry.etymology ?? '').split('<!--addendum-->').filter((text) => text.trim()));
	const grouped = $derived(entry.tags?.split(/\s+/).includes('etymology-group'));
</script>

{#snippet source(reference: Partial<Reference> & { id: string })}
	<ReferenceLink {reference} />{#if reference.locator}{' '}<span class="where">{reference.locator}</span>{/if}
{/snippet}

{#if blocks.length || joined.length || entry.notes || comparisons.length || grouped}
	<section class="map-below">
		<header><h2>What scholars say</h2></header>
		<div class="notes">
			{#each blocks as block (block.position)}
				{@const reference = sourceOf(block)}
				<div>
					<div class="from">{#if reference}{@render source(reference)}{:else}Etymology{/if}</div>
					<div class="text">
						{#if block.source_id === 'mayrhofer-kewa' && block.format === 'html'}
							<CollapsibleSourceScan content={block.content} scanId={`kewa-scan-${entry.id}-${block.position}`} />
						{:else if block.format === 'markdown'}
							<div class="markdown">{@html md(block.content)}</div>
						{:else if block.format === 'text'}
							{block.content}
						{:else}
							{@html safe(block.content)}
						{/if}
					</div>
				</div>
			{/each}
			{#each joined as text, i (i)}
				<div>
					<div class="from">Etymology</div>
					<div class="text">{@html safe(text)}</div>
				</div>
			{/each}
			{#if entry.notes}
				<div>
					<div class="from">Notes</div>
					<div class="text markdown">{@html md(entry.notes)}</div>
				</div>
			{/if}
			{#if grouped}
				<div>
					<div class="from">Jambu</div>
					<div class="text">Grouped as in Turner’s dictionary, which does not say what is inherited and what is borrowed.</div>
				</div>
			{/if}
			{#each comparisons as comparison (comparison.id)}
				{@const relation = comparisonLabel(comparison, entry.id)}
				{@const number = entryNumber(comparison.other_id)}
				<div>
					<div class="from">{@render source(comparison.reference)}</div>
					<div class="text">
						{relation ? `${relation[0].toUpperCase()}${relation.slice(1)}` : 'Compares'}
						{comparison.other_language ?? ''}
						<a class="lemma-word" href="{base}/entries/{comparison.other_id}"
							>{#if comparison.other_word}<FormWord word={comparison.other_word} />{:else}no headword{/if}</a
						>{#if number}{' '}<span class="id-tag">[{number}]</span>{/if}{#if comparison.other_gloss}{' '}‘{striptags(comparison.other_gloss)}’{/if}
						<span class="muted" title="How sure the source is in print">({comparison.confidence} confidence)</span>
						<p class="evidence">{comparison.evidence}</p>
					</div>
				</div>
			{/each}
		</div>
	</section>
{/if}

<style>
	.notes {
		display: grid;
		gap: 0.55rem;
	}
	.notes > div {
		display: grid;
		grid-template-columns: 11rem minmax(0, 46rem);
		gap: 0 1.4rem;
	}
	.from {
		color: var(--muted);
		line-height: 1.45;
	}
	.from :global(.reference-link) {
		color: var(--muted);
		white-space: normal;
	}
	.from :global(.reference-link:hover) {
		color: var(--accent);
	}
	.where {
		font-size: 0.92rem;
	}
	.text {
		overflow-wrap: anywhere;
	}
	/* articles that come with headings and paragraphs of their own */
	.text :global(:is(h1, h2, h3, h4, h5)) {
		margin: 0.8rem 0 0.2rem;
		font-size: 1rem;
		font-weight: 600;
	}
	.text :global(p) {
		margin: 0 0 0.5rem;
	}
	.text > :global(:first-child),
	.markdown > :global(:first-child) {
		margin-top: 0;
	}
	.text > :global(:last-child),
	.markdown > :global(:last-child) {
		margin-bottom: 0;
	}
	.evidence {
		margin: 0;
		color: var(--muted);
	}
	@media (max-width: 760px) {
		.notes {
			gap: 0.9rem;
		}
		.notes > div {
			display: block;
		}
	}
</style>
