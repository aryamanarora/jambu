<script lang="ts">
	// The old word of a row in every language of the lab: loads the words of the others when it is asked for.
	import { columnsOf, type Column } from '$lib/laws/derive';
	import type { LabState } from '$lib/laws/labState.svelte';
	import { setOf, type Head } from '$lib/laws/language';
	import DerivationTable from './DerivationTable.svelte';

	let { lab, head }: { lab: LabState; head: Head } = $props();
	const load = async (file: LabState['file'], set: string) => {
		void file;
		const out: Column[] = [];
		for (const l of lab.source.languages) {
			const words = (await lab.wordsOf(l.id)).filter((w) => setOf(w.head) === set);
			if (!words.length) continue;
			const cols = columnsOf(lab.labOf(l.id), words);
			out.push(...(lab.source.once ? cols.slice(0, 1) : cols)); // one word stands for the old word there
		}
		return out;
	};
	const got = $derived(load(lab.file, setOf(head)));
</script>

{#await got}
	<div class="loader-line"></div>
{:then cols}
	<DerivationTable {cols} {head} fam={lab.fam} file={lab.file} from={head.from ?? lab.source.from} begin={lab.source.from} few={lab.source.once ? 1 : undefined} />
{:catch}
	<p class="muted">The words of the other languages could not be loaded.</p>
{/await}
