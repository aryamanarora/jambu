<script lang="ts">
	// What dictionaries and articles say about a word, each with its source: a part of the page, or the
	// shorter remarks in the narrow column beside the map.
	import { base } from '$app/paths';
	import { comparisonLabel } from '$lib/comparisons';
	import { article, entryNumber, striptags } from '$lib/render';
	import type { Remark } from '$lib/scholars';
	import type { PageSource } from '$lib/wordPage';
	import CollapsibleSourceScan from './CollapsibleSourceScan.svelte';
	import FormWord from './FormWord.svelte';
	import ReferenceLink from './ReferenceLink.svelte';

	let {
		id,
		remarks,
		beside,
		below
	}: {
		/** of the word */
		id: string;
		remarks: Remark[];
		/** the number of remarks that stand beside the map, where these are the longer ones */
		beside?: number;
		/** the longer remarks, which these lead to from the column beside the map */
		below?: Remark[];
	} = $props();

	const nameOf = ({ source, comparison }: Remark) =>
		`${typeof source === 'string' ? source : source.short}${comparison ? ` on ${striptags(comparison.other_word ?? '') || comparison.other_language}` : ''}`;
	/** each name once */
	const others = $derived((below ?? []).filter((remark, i, all) => all.findIndex((one) => nameOf(one) === nameOf(remark)) === i));
</script>

{#snippet from(reference: PageSource)}
	<ReferenceLink {reference} />{#if reference.locator}{' '}<span class="where">{reference.locator}</span>{/if}
{/snippet}

<section class={below ? 'map-notes' : 'map-below'}>
	<header>
		<h2>What scholars say</h2>
		{#if beside}<p class="muted">The longer texts. The shorter ones are at the top of the page.</p>{/if}
	</header>
	<div class="notes" class:narrow={below}>
		{#each remarks as { key, source, format, content, comparison } (key)}
			<div id={key}>
				<div class="from">{#if typeof source === 'string'}{source}{:else}{@render from(source)}{/if}</div>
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
		{#if others.length}
			<p class="muted">
				Below:
				{#each others.slice(0, 4) as remark, i (remark.key)}{i ? ', ' : ''}<a href="#{remark.key}">{nameOf(remark)}</a>{/each}
				{others.length > 4 ? `and ${others.length - 4} more` : ''}
			</p>
		{/if}
	</div>
</section>

<style>
	.notes {
		display: grid;
		gap: 0.55rem;
	}
	.notes > p {
		margin: 0;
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
	.narrow {
		line-height: 1.4;
	}
	.narrow > div {
		display: block;
	}
	.narrow .from {
		line-height: inherit;
	}
	@media (max-width: 760px) {
		.notes {
			gap: 0.9rem;
		}
		.narrow {
			gap: 0.55rem;
		}
		.notes > div {
			display: block;
		}
	}
</style>
