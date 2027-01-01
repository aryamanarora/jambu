<script lang="ts">
	// The words of a family under the sounds of the headword, so that each sound can be read downwards.
	// On a phone a language stands above its words, so that the sounds have room beside them.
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

	const narrow = matchMedia('(max-width: 760px)').matches;
	const SHOWN = narrow ? 2 : 4;
	let whole = $state<string[]>([]); // languages with all of their words
	const sounds = $derived(view.family.sounds);
	const indices = $derived(sounds.map(({ idx }) => idx));
	const width = $derived(sounds.length + (narrow ? 2 : 3));
	/** each spelling of a language once, and how many are left out */
	function rowsOf({ language, words }: LanguageWords) {
		const seen = new Set<string>();
		const all = words.filter((word) => word.segs.length && view.fits(word) && !seen.has(word.word) && seen.add(word.word));
		const some = whole.includes(language.id) || view.searching || all.length <= SHOWN + 1 ? all : all.slice(0, SHOWN);
		return { language, more: all.length - some.length, rows: some.map((word) => ({ word, grid: alignmentGrid(word.segs, indices) })) };
	}
	const sections = $derived(
		groups
			.map(({ title, items }) => ({ title, languages: items.map(rowsOf).filter(({ rows }) => rows.length) }))
			.filter(({ languages }) => languages.length)
	);
</script>

{#snippet name({ id, name }: PageLanguage)}<a href="{base}/languages/{id}">{name}</a>{/snippet}

<div class="table-wrap">
	<table>
		<thead>
			<tr>
				{#if !narrow}<th>Language</th>{/if}
				<th>Word</th>
				{#each sounds as { idx, seg } (idx)}
					<th class="sound">
						<button aria-pressed={view.by === 'sound' && view.sound === idx} onclick={() => view.press(idx)}>{seg}</button>
					</th>
				{/each}
				<th>Meaning</th>
			</tr>
		</thead>
		{#each sections as { title, languages } (title)}
			<tbody>
				<tr class="branch"><th colspan={width}>{title}</th></tr>
				{#each languages as { language, rows, more } (language.id)}
					{#if narrow}<tr class="language"><th colspan={width}>{@render name(language)}</th></tr>{/if}
					{#each rows as { word, grid }, nth (word.lemma.id)}
						<tr onpointerenter={() => (view.hot = language.id)} onpointerleave={() => (view.hot = null)}>
							{#if !narrow}<th>{#if !nth}{@render name(language)}{/if}</th>{/if}
							<td><button class="word-text" onclick={(event) => onopen([word], language, event.currentTarget)}>{word.word}</button></td>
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
					{#if more}
						<tr>{#if !narrow}<th></th>{/if}<td colspan={width}><button class="more" onclick={() => (whole = [...whole, language.id])}>and {more} more</button></td></tr>
					{/if}
				{/each}
			</tbody>
		{/each}
	</table>
</div>

<style>
	.table-wrap {
		margin: 0;
		border: 0;
	}
	table {
		border-collapse: collapse;
		line-height: 1.25;
	}
	th,
	td {
		vertical-align: baseline;
	}
	th {
		padding: 0.1rem 1rem 0.1rem 0;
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
		padding: 0.1rem 1rem 0.1rem 0;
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
	.more {
		color: var(--accent);
		font-family: inherit;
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
		/* as far as the edge of the screen */
		.table-wrap {
			max-width: none;
			margin-right: calc(-1rem - var(--side));
		}
		th,
		td {
			padding-right: 0.5rem;
		}
		.language th {
			padding-top: 0.45rem;
		}
		.branch + .language th {
			padding-top: 0.1rem;
		}
		.sound {
			min-width: 2.1rem;
		}
		/* two words side by side stand below each other, so that they don't push the sounds away */
		td > .word-text {
			max-width: 5.5rem;
			overflow-wrap: break-word;
			text-align: left;
			white-space: normal;
		}
		.gloss {
			padding-left: 0.5rem;
		}
		/* the word stays while the sounds scroll past */
		tr > :first-child:not([colspan]) {
			position: sticky;
			left: 0;
			z-index: 1;
			background: var(--paper);
		}
		tr > [colspan] > * {
			position: sticky;
			left: 0;
		}
	}
</style>
