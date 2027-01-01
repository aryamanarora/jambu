<script lang="ts">
	// The part of a word's page about sound laws: how they lead from an old word to its descendants.
	import { inLines } from '$lib/laws/derive';
	import { oldWord } from '$lib/laws/language';
	import { derivationsOf, lawHref } from '$lib/laws/site';
	import DerivationTable from './DerivationTable.svelte';

	let { word }: { word: string } = $props();
</script>

{#await derivationsOf(word) then found}
	{#each found as { cols, head, fam, file, from, begin, form, langs, changed, once }, i (from)}
		<section>
			{#if !i}<h2>By the sound laws</h2>{/if}
			<DerivationTable {cols} {head} {fam} {file} {from} {begin} {form} few={once && !inLines(head, langs.length) ? 1 : 3} {lawHref} />
			<p>
				{#if head.root !== undefined}Only the root is compared, {#if head.from}read as {begin}{/if} <span class="word-text">{oldWord(head, head.root)}-</span>, because endings differ from word to word.{/if}
				{#if changed}With the laws as you have changed them.{/if}
				All laws and words of {#each langs as { id, name }, i (id)}{i ? (i === langs.length - 1 ? ' and ' : ', ') : ''}<a href={lawHref(id)}>{name}</a>{/each}
			</p>
		</section>
	{/each}
{/await}

<style>
	section { margin: 1.4rem 0; font-variant-numeric: lining-nums tabular-nums; }
	h2 { margin: 0 0 0.4rem; }
	p { margin: 0.5rem 0 0; color: var(--muted); }
</style>
