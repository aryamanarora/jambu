<script lang="ts">
	// One sound of a word: grey where it stayed as it was, small where the older word had none.
	import { changeInfo, changeLabel } from '$lib/soundChange';
	import type { AlignSeg } from '$lib/query';
	let { segment, insertion = false }: { segment: AlignSeg; insertion?: boolean } = $props();
	const lost = $derived(!segment.reflexSeg);
</script>

<span
	class={lost ? 'loss' : changeInfo(segment.change).cls}
	class:added={insertion && !lost}
	title={changeLabel(segment.etymonSeg, segment.reflexSeg, segment.change)}>{lost ? '–' : segment.reflexSeg}</span
>

<style>
	.kept,
	.loss,
	.added {
		color: var(--muted);
	}
	.added {
		font-size: 0.82em;
	}
</style>
