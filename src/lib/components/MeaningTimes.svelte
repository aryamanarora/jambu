<script lang="ts">
	// Since when the words for a meaning are written down. Closed it says how old the texts are. Open it has a
	// line for each old word, and on it the first word of every language that a dictionary cites from a dated text.
	import { base } from '$app/paths';
	import { COLOURS, groupColours } from '$lib/branches';
	import type { DatedOrigin, Origin } from '$lib/meaning';
	import Fold from './Fold.svelte';
	import Timeline, { years, type Dated } from './Timeline.svelte';

	let { times, origins }: { times: DatedOrigin[]; origins: Origin[] } = $props();

	const SHOWN = 6;
	const SANSKRIT = ['Indo-Aryan', 'Sk'];
	let all = $state(false);

	/** the most important ones, in the order in which they come up */
	const listed = $derived(
		[...(all || times.length <= SHOWN + 1 ? times : times.slice(0, SHOWN))].sort(({ words: [a] }, { words: [b] }) => a.to - b.to || a.from - b.from)
	);
	const items = $derived(
		listed.flatMap(({ origin, words }, i) =>
			words.map(({ language, name, text, id, ...word }): Dated => {
				const href = `${base}/entries/${id}`;
				const colour = origin >= 0 && origin < COLOURS ? groupColours(origin).ink : '--muted';
				return { ...word, ...(SANSKRIT.includes(language) ? { name: text } : { name, cited: text }), href, colour, group: String(i) };
			})
		)
	);
</script>

<Fold title="Written down" lazy>
	{#snippet gist()}
		{#each listed as { words: [first] }, i (i)}{i ? ', ' : ''}<span class="word-text">{first.word}</span> {years(first.from, first.to)}{/each}
	{/snippet}
	<p class="muted">The earliest text that dictionaries cite for the words of each language. A line covers the years in which it can have been written.</p>
	<Timeline {items} numbers="languages today">
		{#snippet head(group)}
			{@const { origin, id, word, gloss } = listed[+group]}
			{@const today = origins[origin]?.languages}
			<svelte:element this={id ? 'a' : 'span'} class="old" href={id ? `${base}/entries/${id}` : undefined}>
				<i style:background="var({groupColours(origin).fill})"></i>
				<span class="text"><span class="word-text">{word}</span>{#if gloss}<span class="muted">{' '}‘{gloss}’</span>{/if}</span>
				{#if today}<span class="muted" title="in {today} {today === 1 ? 'language' : 'languages'} today">{today}</span>{/if}
			</svelte:element>
		{/snippet}
	</Timeline>
	{#if listed.length < times.length}<button onclick={() => (all = true)}>and {times.length - listed.length} more old words</button>{/if}
</Fold>

<style>
	p {
		margin: 0 0 0.6rem;
	}
	.old {
		display: grid;
		grid-template-columns: 13px minmax(0, 1fr) auto;
		align-items: baseline;
		gap: 0 8px;
		color: var(--ink);
	}
	i {
		width: 13px;
		height: 13px;
		border-radius: 2px;
		transform: translateY(1.5px);
	}
	.text {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	a.old:hover {
		text-decoration: none;
	}
	a.old:hover .word-text {
		color: var(--accent);
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
</style>
