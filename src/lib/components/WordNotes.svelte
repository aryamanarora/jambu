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

	/** the long lists of sources that are open, each with the word it belongs to */
	let whole = $state.raw<string[]>([]);
	const named = $derived(remarks.flatMap(({ sources }) => (typeof sources === 'string' ? [] : sources.map(({ short }) => short))));
</script>

{#snippet from(key: string, sources: PageSource[])}
	{@const shown = sources.length > 3 && !whole.includes(`${id} ${key}`) ? sources.slice(0, 2) : sources}
	{@const between = sources.some(({ locator }) => locator) ? '; ' : ', '}
	{#each shown as reference, i (i)}{i ? between : ''}<ReferenceLink {reference} />{#if reference.locator}{' '}<span class="where">{reference.locator}</span>{/if}{/each}{#if shown.length < sources.length}{between}<button
			onclick={() => (whole = [...whole, `${id} ${key}`])}>{sources.length - shown.length} more</button
		>{/if}
{/snippet}

<Fold
	title={named.length ? 'What scholars say' : 'Notes'}
	note={named.length ? [...new Set(named)].join(', ') : striptags(remarks.map(({ content }) => content).join(' '))}
>
	<div class="notes">
		{#each remarks as { key, sources, format, content, comparison } (key)}
			<div id={key}>
				<div class="from">{#if typeof sources !== 'string'}{@render from(key, sources)}{:else if named.length}{sources}{/if}</div>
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
					{:else if typeof sources !== 'string' && sources[0].id === 'mayrhofer-kewa' && format === 'html'}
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
	.from button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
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
