<script lang="ts">
	import { highlightHtml, safe, type HighlightQuery } from '$lib/render';
	import type { Reference } from '$lib/types';

	let {
		word,
		references = [],
		ocr = false,
		highlight = '',
		relaxed = false
	}: { word: string; references?: Pick<Reference, 'ocr'>[]; ocr?: boolean | number; highlight?: HighlightQuery; relaxed?: boolean } = $props();

	const parsedByOcr = $derived(Boolean(ocr) || references.some((reference) => Boolean(reference.ocr)));
	const renderedWord = $derived(highlight ? highlightHtml(safe(word), highlight, relaxed) : safe(word));
	const explanation =
		'Parsed automatically with optical character recognition (OCR). The spelling may contain transcription errors; check the original source when accuracy matters.';
</script>

<span class="word-text" class:ocr-word={parsedByOcr}>{@html renderedWord}</span>{#if parsedByOcr}<span
		class="ocr-badge"
		role="img"
		aria-label={explanation}
		title={explanation}
		data-tooltip={explanation}>OCR</span
	>{/if}

<style>
	.ocr-word {
		text-decoration: underline dotted var(--muted) 1px;
		text-underline-offset: 0.2em;
	}
	.ocr-badge {
		position: relative;
		margin-left: 0.3rem;
		color: var(--muted);
		font-family: var(--font-text);
		font-size: 0.8rem;
		font-style: normal;
		font-weight: 400;
		white-space: nowrap;
		cursor: help;
	}
	.ocr-badge::after {
		content: attr(data-tooltip);
		position: absolute;
		z-index: 1200;
		left: 50%;
		bottom: calc(100% + 0.45rem);
		width: max-content;
		max-width: min(19rem, 75vw);
		padding: 0.48rem 0.62rem;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--shadow-md);
		color: var(--ink);
		font-family: var(--font-text);
		font-size: 0.9rem;
		font-weight: 400;
		line-height: 1.35;
		letter-spacing: normal;
		white-space: normal;
		text-align: left;
		transform: translateX(-50%);
		/* none, not invisible: an invisible hint beside the right edge still makes the page wider */
		display: none;
		pointer-events: none;
	}
	.ocr-badge:hover::after,
	:global(a:focus-visible) .ocr-badge::after {
		display: block;
	}
</style>
