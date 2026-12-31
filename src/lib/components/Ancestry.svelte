<script lang="ts">
	import { base } from '$app/paths';
	import type { AncestorRef } from '$lib/query';
	import { highlightText, type HighlightQuery } from '$lib/render';
	import EntryNumber from './EntryNumber.svelte';
	import FormWord from './FormWord.svelte';

	// A node's place in the etymon graph: the "from" chain shown under the headword on both entry and
	// reflex pages. `chain` is the ancestry level by level (nearest first); the first level uses
	// `label` ("Reflex of" / "Variant of" / "Derived from"), deeper levels the "↳ from" continuation.
	// A term's language is printed before it, but only when it differs from the preceding node's.
	let {
		label,
		chain,
		startLang,
		compact = false,
		highlight,
		relaxed = false
	}: { label: string; chain: AncestorRef[][]; startLang?: string | null; compact?: boolean; highlight?: HighlightQuery; relaxed?: boolean } = $props();

	const rendered = $derived.by(() => {
		let running = startLang ?? null;
		return chain.map((level) =>
			level.map((p) => {
				const showLang = !!p.lang && p.lang !== running;
				running = p.lang ?? running;
				return { ...p, showLang };
			})
		);
	});
</script>

{#if rendered.length && rendered[0].length}
	<div class="ancestry" class:compact>
		{#each rendered as level, li (li)}
			<div class="anc-line">
				<span class="kind">{li === 0 ? label : '↳ from'}</span>&nbsp;{#each level as p, i (p.id)}{#if p.showLang}<span class="lang">{@html highlightText(p.lang, highlight, relaxed)}</span>{' '}{/if}<a
						class="anc"
						href="{base}/entries/{p.id}"
						><FormWord word={p.word} ocr={p.ocr} {highlight} {relaxed} />{#if !compact}
							<EntryNumber id={p.id} {highlight} {relaxed} />{/if}</a
					>{#if i < level.length - 1}{', '}{/if}{/each}
			</div>
		{/each}
	</div>
{/if}

<style>
	.ancestry {
		margin: 0.1rem 0 0.9rem;
	}
	.ancestry.compact {
		margin: 0;
	}
	.compact .anc-line {
		font-size: 0.98rem;
		margin: 0;
	}
	.anc-line {
		font-size: 0.95rem;
		margin-bottom: 0.15rem;
	}
	.kind {
		font-size: 0.87rem;
		color: var(--muted);
		white-space: nowrap;
	}
	.lang {
		color: var(--muted);
	}
	.anc {
		font-family: var(--font-serif);
	}
</style>
