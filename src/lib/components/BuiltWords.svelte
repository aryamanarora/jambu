<script lang="ts">
	// The words of the same language that are built from this one, those built from them below them.
	import { base } from '$app/paths';
	import { striptags } from '$lib/render';
	import type { DerivedNode } from '$lib/query';
	import FormWord from './FormWord.svelte';

	let { words }: { words: DerivedNode[] } = $props();

	const SHOWN = 45;
	let all = $state(false);
	const count = (list: DerivedNode[]): number => list.reduce((n, word) => n + 1 + count(word.children), 0);
	const total = $derived(count(words));
	/** whole branches, until there are enough */
	const listed = $derived.by(() => {
		if (all || total <= SHOWN + 5) return words;
		let n = 0;
		return words.filter((word) => (n += 1 + count(word.children)) <= SHOWN || word === words[0]);
	});
	/** the first meaning alone where an article begins with it */
	const short = (gloss: string) => /['‘]([^'’]{1,60})['’]/.exec(striptags(gloss))?.[1] ?? striptags(gloss);
</script>

{#snippet line(word: DerivedNode)}
	<div class="built">
		<a href="{base}/entries/{word.id}">
			<FormWord word={word.word} ocr={word.ocr} />
			<span class="muted">{short(word.gloss)}</span>
			{#if word.lang_count}<span class="n" title="in {word.lang_count} {word.lang_count === 1 ? 'language' : 'languages'} later">{word.lang_count}</span>{/if}
		</a>
		{#each word.children as child (child.id)}{@render line(child)}{/each}
	</div>
{/snippet}

<section class="map-below">
	<header>
		<h2>Built from this word</h2>
		<p class="muted">{total === 1 ? '1 word' : `${total} words`}, with the number of languages that have it today or had it later.</p>
	</header>
	<div class="index-columns">
		{#each listed as word (word.id)}{@render line(word)}{/each}
	</div>
	{#if listed.length < words.length}<button onclick={() => (all = true)}>Show all {total}</button>{/if}
</section>

<style>
	.index-columns {
		margin-top: 0;
	}
	.index-columns > .built {
		margin: 0;
	}
	.built a {
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		break-inside: avoid;
		color: var(--ink);
		line-height: 23px;
		text-decoration: none;
	}
	.built .muted {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.built a:hover :global(.word-text),
	.built a:hover .muted {
		color: var(--accent);
	}
	/* what is built from a built word */
	.built .built {
		padding-left: 1rem;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	@media (max-width: 760px) {
		.built a {
			line-height: 30px;
		}
	}
</style>
