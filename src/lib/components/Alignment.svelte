<script lang="ts">
	// The sounds of a word below those of the word that it comes from.
	import { alignmentGrid } from '$lib/alignmentGrid';
	import SegmentChip from './SegmentChip.svelte';
	import type { AlignSeg } from '$lib/query';

	let { segs }: { segs: AlignSeg[] } = $props();

	const etymon = $derived.by(() => {
		const m = new Map<number, string>();
		for (const s of segs) if (s.etymonIdx >= 0 && !m.has(s.etymonIdx)) m.set(s.etymonIdx, s.etymonSeg);
		return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([idx, seg]) => ({ idx, seg }));
	});

	const grid = $derived(alignmentGrid(segs, etymon.map((column) => column.idx)));
</script>

{#if etymon.length}
	<div class="alignment">
		<table aria-label="Its sounds below those of the older word">
			<tbody>
				<tr class="older">
					{#each etymon as e (e.idx)}<td>{e.seg}</td>{/each}
				</tr>
				<tr>
					{#each grid.cells as cell, i (i)}
						<td>
							{#if i === 0}{#each grid.lead as s (s.pos)}<SegmentChip segment={s} insertion />{/each}{/if}{#if cell.main}<SegmentChip
									segment={cell.main}
								/>{/if}{#each cell.post as s (s.pos)}<SegmentChip segment={s} insertion />{/each}
						</td>
					{/each}
				</tr>
			</tbody>
		</table>
	</div>
{/if}

<style>
	.alignment {
		overflow-x: auto;
		margin: 0.25rem 0;
	}
	table {
		border-collapse: collapse;
		font-family: var(--font-serif);
		line-height: 1.35;
	}
	td {
		min-width: 1.5rem;
		padding: 1px 0.7rem 1px 0;
		white-space: nowrap;
	}
	.older td {
		color: var(--muted);
	}
</style>
