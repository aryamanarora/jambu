<script lang="ts">
	// What dictionaries and articles say about a word, each with its source.
	import { base } from '$app/paths';
	import { comparisonLabel } from '$lib/comparisons';
	import { article, entryNumber, striptags } from '$lib/render';
	import type { Remark } from '$lib/scholars';
	import type { PageSource } from '$lib/wordPage';
	import CollapsibleSourceScan from './CollapsibleSourceScan.svelte';
	import Fold from './Fold.svelte';
	import FormWord from './FormWord.svelte';
	import ReferenceLink from './ReferenceLink.svelte';

	let { id, remarks }: { /** of the word */ id: string; remarks: Remark[] } = $props();

	const sources = $derived(remarks.flatMap(({ source }) => (typeof source === 'string' ? [] : [source.short])));
</script>

{#snippet from(reference: PageSource)}
	<ReferenceLink {reference} />{#if reference.locator}{' '}<span class="where">{reference.locator}</span>{/if}
{/snippet}

<Fold
	title={sources.length ? 'What scholars say' : 'Notes'}
	note={sources.length ? [...new Set(sources)].join(', ') : striptags(remarks.map(({ content }) => content).join(' '))}
>
	<div class="notes">
		{#each remarks as { key, source, format, content, comparison } (key)}
			<div id={key}>
				<div class="from">{#if typeof source !== 'string'}{@render from(source)}{:else if sources.length}{source}{/if}</div>
				<div class="text">
					{#if comparison}
						{@const relation = comparisonLabel(comparison, id)}
						{@const number = entryNumber(comparison.other_id)}
						{relation ? `${relation[0].toUpperCase()}${relation.slice(1)}` : 'Compares'}
						{comparison.other_language ?? ''}
						<a class="lemma-word" href="{base}/entries/{comparison.other_id}"
							>{#if comparison.other_word}<FormWord word={comparison.other_word} />{:else}no headword{/if}</a
						>{#if number}{' '}<span class="id-tag">[{number}]</span>{/if}{#if comparison.other_gloss}{' '}‘{striptags(comparison.other_gloss)}’{/if}
						<span class="muted" title="How sure the source is in print">({comparison.confidence} confidence)</span>
						<p class="evidence">{content}</p>
					{:else if typeof source !== 'string' && source.id === 'mayrhofer-kewa' && format === 'html'}
						<CollapsibleSourceScan {content} scanId={`kewa-scan-${id}-${key}`} />
					{:else}
						<div class:markdown={format === 'markdown'}>{@html article(content, format)}</div>
					{/if}
				</div>
			</div>
		{/each}
	</div>
</Fold>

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
	.text > div > :global(:first-child) {
		margin-top: 0;
	}
	.text > div > :global(:last-child) {
		margin-bottom: 0;
	}
	.text :global(.unbroken) {
		white-space: nowrap;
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
