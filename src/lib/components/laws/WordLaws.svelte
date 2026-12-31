<script lang="ts">
	// The part of a word's page about sound laws: how they lead from an old word to its descendants.
	import { derivationsOf, lawHref } from '$lib/laws/site';
	import DerivationTable from './DerivationTable.svelte';

	let { word }: { word: string } = $props();
</script>

{#await derivationsOf(word) then found}
	{#each found as { cols, head, fam, file, from, form, langs, changed } (from)}
		<section>
			<h2>By the sound laws</h2>
			<DerivationTable {cols} {head} {fam} {file} {from} {form} few={3} {lawHref} />
			<p>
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
