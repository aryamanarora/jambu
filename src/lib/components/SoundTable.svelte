<script lang="ts">
	// The words of a family under the sounds of the headword, so that each sound can be read downwards.
	import { base } from '$app/paths';
	import { alignmentGrid } from '$lib/alignmentGrid';
	import type { FamilyWord, LanguageWords } from '$lib/family';
	import type { FamilyView } from '$lib/familyView.svelte';
	import { changeLabel } from '$lib/soundChange';
	import type { PageLanguage } from '$lib/wordPage';

	let {
		view,
		groups,
		onopen
	}: {
		view: FamilyView;
		groups: { title: string; items: LanguageWords[] }[];
		onopen: (words: FamilyWord[], language: PageLanguage, anchor: HTMLElement) => void;
	} = $props();

	const sounds = $derived(view.family.sounds);
	const indices = $derived(sounds.map(({ idx }) => idx));
	/** each spelling of a language once */
	const rowsOf = ({ words }: LanguageWords) => {
		const seen = new Set<string>();
		return words.filter((word) => word.segs.length && view.fits(word) && !seen.has(word.word) && seen.add(word.word));
	};
	const sections = $derived(
		groups
			.map(({ title, items }) => ({
				title,
				rows: items.flatMap((item) => rowsOf(item).map((word, i) => ({ word, first: i === 0, grid: alignmentGrid(word.segs, indices) })))
			}))
			.filter(({ rows }) => rows.length)
	);
</script>

<div class="table-wrap">
	<table>
		<thead>
			<tr>
				<th>Language</th>
				<th>Word</th>
				{#each sounds as { idx, seg } (idx)}
					<th class="sound">
						<button aria-pressed={view.by === 'sound' && view.sound === idx} onclick={() => view.press(idx)}>{seg}</button>
					</th>
				{/each}
				<th>Meaning</th>
			</tr>
		</thead>
		{#each sections as { title, rows } (title)}
			<tbody>
				<tr class="branch"><th colspan={sounds.length + 3}>{title}</th></tr>
				{#each rows as { word, first, grid } (word.lemma.id)}
					<tr onpointerenter={() => (view.hot = word.language.id)} onpointerleave={() => (view.hot = null)}>
						<th>{#if first}<a href="{base}/languages/{word.language.id}">{word.language.name}</a>{/if}</th>
						<td><button class="word-text" onclick={(event) => onopen([word], word.language, event.currentTarget)}>{word.word}</button></td>
						{#each grid.cells as { main, post }, i (i)}
							{@const chosen = view.by === 'sound' && view.sound === indices[i]}
							<td class="sound">
								{#if i === 0}{#each grid.lead as seg (seg.pos)}<small title={changeLabel('', seg.reflexSeg, 'add')}>{seg.reflexSeg}</small>{/each}{/if}
								{#if main}<span
										class:kept={main.change === 'kept'}
										class:lost={!main.reflexSeg}
										style:color={chosen ? `var(${view.colours(word).ink})` : undefined}
										title={main.reflexSeg ? `${main.etymonSeg} → ${main.reflexSeg}` : `${main.etymonSeg} lost`}>{main.reflexSeg || '–'}</span
									>{/if}{#each post as seg (seg.pos)}<small title={changeLabel('', seg.reflexSeg, 'add')}>{seg.reflexSeg}</small>{/each}
							</td>
						{/each}
						<td class="gloss">{word.gloss.length > 60 ? `${word.gloss.slice(0, 58).trimEnd()}…` : word.gloss}</td>
					</tr>
				{/each}
			</tbody>
		{/each}
	</table>
</div>

<style>
	.table-wrap {
		border: 0;
	}
	table {
		border-collapse: collapse;
		line-height: 1.4;
	}
	th,
	td {
		vertical-align: baseline;
	}
	th {
		padding: 0.15rem 1rem 0.15rem 0;
		color: var(--muted);
		font-weight: 400;
		text-align: left;
		white-space: nowrap;
	}
	thead th {
		padding-block: 0.3rem;
		border-bottom: 1px solid var(--border);
	}
	td {
		padding: 0.15rem 1rem 0.15rem 0;
		white-space: nowrap;
	}
	.branch th {
		padding-top: 0.7rem;
		color: var(--accent);
	}
	.sound {
		min-width: 2.6rem;
		font-family: var(--font-serif);
		font-size: 1.06rem;
	}
	.gloss {
		padding-right: 0;
		color: var(--muted);
	}
	th a {
		color: var(--muted);
	}
	tr:hover th a {
		color: var(--accent);
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		font-family: var(--font-serif);
		cursor: pointer;
	}
	button:hover,
	button[aria-pressed='true'] {
		color: var(--accent);
	}
	thead .sound button {
		min-width: 1.6rem;
		text-align: left;
	}
	.kept,
	.lost {
		color: var(--muted);
	}
	/* a sound that the older word did not have */
	small {
		color: var(--muted);
		font-size: 0.8em;
	}
	/* the sounds of the headword stay in sight above the words */
	@media (min-width: 1100px) {
		.table-wrap {
			overflow: visible;
		}
		thead th {
			position: sticky;
			top: var(--bar);
			background: var(--paper);
		}
	}
	@media (max-width: 760px) {
		/* the language stays while the sounds scroll past */
		tr > th:first-child:not([colspan]) {
			position: sticky;
			left: 0;
			z-index: 1;
			max-width: 7.5rem;
			overflow: hidden;
			background: var(--paper);
			text-overflow: ellipsis;
		}
	}
</style>
