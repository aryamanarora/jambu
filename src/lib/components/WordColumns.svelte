<script module lang="ts">
	/** What is listed, and how much of it is open. */
	export interface WordList<Item> {
		/** in the order of the list */
		readonly found: Item[];
		/** how many more there are, which are still on their way */
		readonly missing?: number;
		/** those under the chosen letter */
		readonly listed: Item[];
		/** the first letters of what was found */
		readonly letters: string[];
		letter: string;
		/** how many blocks are open */
		blocks: number;
	}
</script>

<script lang="ts" generics="Item extends object">
	// Words in the columns of a dictionary. Each block is as high as a window and has its first and last
	// word above it, like a page of a dictionary.
	import { tick, type Snippet } from 'svelte';

	let {
		list,
		line,
		guide,
		guideIsWord = true,
		narrowest = 290,
		size: fixed,
		noun = 'word',
		parts = 'First letter'
	}: {
		list: WordList<Item>;
		/** One word: a div of the class `line` with a link or button of the class `word`, which has the
		 *  `word-text` and its `gloss` in it, perhaps a `mark` before it, and what stands at its `side`. */
		line: Snippet<[Item]>;
		/** what stands above a block, for its first and last word */
		guide?: (first: Item, last: Item) => string;
		guideIsWord?: boolean;
		/** the width of a column at the least */
		narrowest?: number;
		/** Words in a block. Without it the list waits until its width is known. */
		size?: number;
		/** what is listed */
		noun?: string;
		/** what the list is divided by, if not by letters */
		parts?: string;
	} = $props();

	const GAP = 36;
	const LINES = 30;
	const MORE = 3;
	let width = $state(0);
	const columns = $derived(Math.max(2, Math.floor((width + GAP) / (narrowest + GAP))));
	const size = $derived(fixed ?? columns * LINES);
	const blocks = $derived(
		Array.from({ length: Math.min(list.blocks, Math.ceil(list.listed.length / size)) }, (_, i) => list.listed.slice(i * size, (i + 1) * size))
	);
	const missing = $derived(list.missing ?? 0);
	const left = $derived(Math.max(0, list.listed.length + missing - blocks.length * size));

	let letters = $state<HTMLElement>();
	async function choose(letter: string) {
		list.letter = letter;
		list.blocks = 1;
		// the list may have become shorter than what was above it
		await tick();
		if (letters && letters.getBoundingClientRect().top < 0) letters.scrollIntoView();
	}
</script>

{#if list.letters.length > 1 && list.found.length + missing > size}
	<p class="letters" role="group" aria-label={parts} bind:this={letters}>
		<button aria-pressed={!list.letters.includes(list.letter)} onclick={() => choose('')}>All</button>
		{#each list.letters as letter (letter)}
			<button aria-pressed={list.letter === letter} onclick={() => choose(letter)}>{letter}</button>
		{/each}
	</p>
{/if}
<div bind:clientWidth={width}>
	{#if width || fixed}
		{#each blocks as block, i (i)}
			{#if list.listed.length + missing > size && (guide || i)}
				<p class="guide" class:word-text={guideIsWord}>{guide?.(block[0], block.at(-1)!)}</p>
			{/if}
			<div class="block" style:column-width="{narrowest}px" style:column-gap="{GAP}px">
				{#each block as item (item)}{@render line(item)}{/each}
			</div>
		{/each}
	{/if}
</div>
{#if left}
	<button class="more" onclick={() => (list.blocks += MORE)}
		>Show {Math.min(left, MORE * size).toLocaleString('en')} more {noun}{left === 1 ? '' : 's'}</button
	>
{/if}
{#if !list.found.length}<p class="muted">No such {noun}.</p>{/if}

<style>
	p {
		margin: 0;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	.letters {
		display: flex;
		flex-wrap: wrap;
		margin-bottom: 0.4rem;
		margin-left: -0.4rem;
		scroll-margin-top: calc(var(--bar) + var(--strip) + 0.5rem);
	}
	.letters button {
		min-width: 1.6rem;
		padding: 0 0.4rem;
		color: var(--muted);
		line-height: 28px;
	}
	.letters button:hover,
	.letters [aria-pressed='true'] {
		color: var(--accent);
	}
	.guide {
		margin-top: 0.8rem;
		padding-top: 0.35rem;
		border-top: 1px solid var(--border);
		color: var(--muted);
		line-height: 24px;
	}
	.more {
		margin-top: 0.8rem;
		line-height: 32px;
	}
	.block :global {
		.line {
			position: relative;
			display: flex;
			align-items: baseline;
			gap: 0.6rem;
			height: 23px;
			line-height: 23px;
			break-inside: avoid;
		}
		.mark,
		.gloss,
		.side {
			color: var(--muted);
		}
		.mark {
			position: absolute;
			left: -17px;
		}
		.word {
			display: flex;
			flex: 1;
			align-items: baseline;
			gap: 0.5rem;
			min-width: 0;
			padding: 0;
			border: 0;
			background: none;
			color: var(--ink);
			font: inherit;
			text-align: left;
			text-decoration: none;
			white-space: nowrap;
			cursor: pointer;
		}
		.word:hover .word-text,
		a.side:hover {
			color: var(--accent);
		}
		.word-text,
		.gloss,
		.side {
			min-width: 0;
			text-overflow: ellipsis;
			white-space: nowrap;
			/* the marks above a letter are higher than the line */
			overflow-x: clip;
		}
		/* a meaning is cut short before a word is */
		.word .word-text {
			flex-shrink: 0;
			max-width: calc(100% - 3rem);
		}
		.side {
			max-width: 45%;
		}
	}
	@media (max-width: 760px) {
		.block :global(.line) {
			height: 32px;
			line-height: 32px;
		}
		/* one line, which scrolls sideways */
		.letters {
			flex-wrap: nowrap;
			margin-inline: calc(-1 * var(--side));
			padding-inline: calc(var(--side) - 0.7rem);
			overflow-x: auto;
			scrollbar-width: none;
		}
		.letters button {
			flex-shrink: 0;
			min-width: 2.3rem;
			line-height: 38px;
		}
	}
</style>
