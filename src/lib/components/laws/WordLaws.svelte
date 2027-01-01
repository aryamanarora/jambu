<script lang="ts">
	// The part of a word's page about sound laws: how they lead from an old word to its descendants. Every
	// law can be changed right there, and a new one written.
	import { inLines } from '$lib/laws/derive';
	import { oldWord } from '$lib/laws/language';
	import type { Law } from '$lib/laws/laws';
	import { lawHref } from '$lib/laws/site';
	import type { Part, WordLab } from '$lib/laws/wordLab.svelte';
	import DerivationTable from './DerivationTable.svelte';
	import LawCard from './LawCard.svelte';

	let { lab, fits }: {
		lab: WordLab;
		/** only the words of which one record in the dictionary passes this */
		fits?: (record: string) => boolean;
	} = $props();
	let open = $state.raw<{ part: Part; law: Law | null } | null>(null);
</script>

{#each lab.parts as part (part)}
	{@const { head, from, source, words } = part}
	{@const cols = fits ? part.only(fits) : part.cols}
	{#if cols.length}
		<section>
			<DerivationTable {cols} {head} fam={part.fam} file={part.file} {from} begin={source.from} form={part.asked} few={source.once && !inLines(head, words.length) ? 1 : 3} onlaw={(law) => (open = { part, law })} />
			<p>
				{#if head.root !== undefined}Only the root is compared, {#if head.from}read as {source.from}{/if} <span class="word-text">{oldWord(head, head.root)}-</span>, because endings differ from word to word.{/if}
				{#if part.changes.length}With the laws as you have changed them.{/if}
				Choose a law to change it, or <button type="button" onclick={() => (open = { part, law: null })}>write a new one</button>.
				All laws and words of {#each words as { info: { id, name } }, i (id)}{i ? (i === words.length - 1 ? ' and ' : ', ') : ''}<a href={lawHref(id)}>{name}</a>{/each}
			</p>
		</section>
	{/if}
{/each}
{#if open}
	{#key open}<LawCard {...open} onclose={() => (open = null)} />{/key}
{/if}

<style>
	section { font-variant-numeric: lining-nums tabular-nums; }
	section + section { margin-top: 1.4rem; }
	p { margin: 0.5rem 0 0; color: var(--muted); }
	button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
</style>
