<script lang="ts">
	import { base } from '$app/paths';
	import { pageFile } from '$lib/pageFiles';
	import { highlightText, md, referenceLabel, type HighlightQuery } from '$lib/render';
	import type { Reference } from '$lib/types';
	import Tooltip from './Tooltip.svelte';

	type PartialReference = Partial<Reference> & { id: string };

	// A source by its short name, with the citation on hover. One implementation, wherever a source
	// is named — a form's citation, a donut legend.
	//
	// `as="text"` renders the same name without the anchor, for the places it has to sit inside
	// another control (a legend row that is itself a filter button); nested interactive elements
	// are invalid and unreachable by keyboard.
	//
	// `reference` may be partial: a caller that only knows an id and a label still gets the name, and
	// the card takes the rest from a small file of its own when it is opened.
	let {
		reference,
		as = 'link',
		highlight,
		relaxed = false
	}: {
		reference: PartialReference;
		as?: 'link' | 'text';
		highlight?: HighlightQuery;
		relaxed?: boolean;
	} = $props();
	let anchor = $state<HTMLElement | null>(null);
	let visible = $state(false);
	let hideTimer: ReturnType<typeof setTimeout>;
	// referenceLabel condenses a full citation down to "authors year"; with no citation to read it
	// would strip a caller's own label to whatever year it happens to contain. A caller that
	// supplies a label and nothing else already knows what the source is called.
	const label = $derived(
		reference.source
			? referenceLabel({
					id: reference.id,
					short: reference.short ?? null,
					source: reference.source
				})
			: (reference.short ?? reference.id)
	);
	// The name of an institution can take several lines. Authors and year stay on one.
	const long = $derived(label.length > 32);
	type CardText = Pick<Partial<Reference>, 'short' | 'source' | 'editor' | 'lemma_count'>;
	let fetched = $state.raw<CardText | null>(null);
	/** with nothing but an id and a label there is no card worth showing */
	const card = $derived<CardText | null>(reference.source || reference.editor || reference.lemma_count != null ? reference : fetched);

	function show() {
		clearTimeout(hideTimer);
		visible = true;
		if (card) return;
		const { id } = reference;
		pageFile<CardText>(`references/${id}/card.json`).then(
			(text) => id === reference.id && (fetched = text),
			() => {} // the link has the same and more
		);
	}
	function hide() {
		clearTimeout(hideTimer);
		hideTimer = setTimeout(() => (visible = false), 80);
	}
	const accessibleLabel = $derived(
		`${label}${reference.locator ? `, ${reference.locator}` : ''}${reference.ocr ? ', OCR-derived' : ''}`
	);
</script>

{#snippet name()}
	<span class="short">{@html highlightText(label, highlight, relaxed)}</span>
{/snippet}

<span class="reference" class:long>
	{#if as === 'link'}
		<a
			bind:this={anchor}
			class="reference-link"
			href="{base}/references/{reference.id}"
			onmouseenter={show}
			onmouseleave={hide}
			onfocus={show}
			onblur={hide}
			aria-label={accessibleLabel}
		>
			{@render name()}
		</a>
	{:else}
		<span
			bind:this={anchor}
			class="reference-link"
			role="note"
			onmouseenter={show}
			onmouseleave={hide}
			aria-label={accessibleLabel}
		>
			{@render name()}
		</span>
	{/if}{#if visible && card}
		<Tooltip {anchor} prefer="below" interactive={false}>
			<span class="tooltip">
			<span class="tooltip-head">
				<span class="tooltip-short">{label}</span>
				<span class="tooltip-id">{card.short || reference.id} · {reference.id}</span>
			</span>
			{#if reference.locator}<span class="tooltip-locator">Cited at {reference.locator}</span>{/if}
			{#if card.source}<span class="tooltip-citation markdown">{@html md(card.source)}</span>{/if}
			{#if card.lemma_count != null || card.editor || reference.ocr}
				<span class="tooltip-meta">
					{#if card.lemma_count != null}{card.lemma_count.toLocaleString()} forms{/if}{#if card.editor}{card.lemma_count != null ? ' · ' : ''}edited by {card.editor}{/if}{#if reference.ocr}{' · '}OCR-derived{/if}
				</span>
			{/if}
			</span>
		</Tooltip>
	{/if}
</span>

<style>
	.reference { display: inline-flex; min-width: 0; }
	.reference-link {
		display: inline-flex;
		max-width: 100%;
		color: var(--ink);
		font-family: var(--font-text);
		text-decoration: none;
		white-space: nowrap;
	}
	.long .reference-link { white-space: normal; }
	:global(td) .long { min-width: 11rem; }
	.reference-link:hover, .reference-link:focus-visible { color: var(--accent); }
	/* the text variant sits inside someone else's control, so it must not eat the pointer */
	span.reference-link { cursor: inherit; }
	.short { overflow: hidden; text-overflow: ellipsis; font-weight: 400; }
	/* the card chrome is Tooltip.svelte's; this is the citation's own layout and type */
	.tooltip {
		display: flex;
		flex-direction: column;
		font-family: var(--font-text);
		font-size: 0.92rem;
		line-height: 1.4;
		white-space: normal;
	}
	.tooltip-head { display: flex; align-items: baseline; gap: 0.45rem; }
	.tooltip-short { color: var(--ink); font-family: var(--font-text); font-size: 0.96rem; font-weight: 600; }
	.tooltip-id { color: var(--faint); font-size: 0.85rem; }
	.tooltip-locator { margin-top: 0.12rem; color: var(--berry); font-weight: 600; }
	.tooltip-citation { display: block; margin-top: 0.3rem; color: var(--ink); }
	.tooltip-citation :global(p) { margin: 0; }
	.tooltip-meta { margin-top: 0.4rem; padding-top: 0.35rem; border-top: 1px solid var(--border); color: var(--muted); font-size: 0.87rem; }
</style>
