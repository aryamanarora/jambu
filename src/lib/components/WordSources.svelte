<script lang="ts">
	// Who recorded the word itself, and who the words that come from it.
	import type { FamilyWord } from '$lib/family';
	import type { Lemma, Reference } from '$lib/types';
	import ReferenceLink from './ReferenceLink.svelte';

	let { entry, variants, words }: { entry: Lemma; variants: Lemma[]; words: FamilyWord[] } = $props();

	/** each source once, with the number of words that it gives, the largest first */
	function counted(lists: (Reference[] | undefined)[]): { reference: Reference; n: number }[] {
		const by = new Map<string, { reference: Reference; n: number }>();
		for (const list of lists)
			for (const reference of list ?? []) {
				const known = by.get(reference.id);
				if (known) known.n++;
				else by.set(reference.id, { reference, n: 1 });
			}
		return [...by.values()].sort((a, b) => b.n - a.n || (a.reference.short ?? a.reference.id).localeCompare(b.reference.short ?? b.reference.id));
	}
	const own = $derived(counted([entry.references, ...variants.map((variant) => variant.references)]));
	const theirs = $derived(counted(words.flatMap(({ lemma }) => [lemma.references, ...(lemma.variants ?? []).map((variant) => variant.references)])));
</script>

{#if own.length || theirs.length}
	<section class="map-below">
		<header><h2>Sources</h2></header>
		{#if own.length}
			<p>
				<span class="muted">Of the word itself:</span>
				{#each own as { reference }, i (reference.id)}<span
						>{i ? ', ' : ''}<ReferenceLink {reference} />{#if reference.locator}<span class="muted">{' '}{reference.locator}</span>{/if}</span
					>{/each}
			</p>
		{/if}
		{#if theirs.length}
			<p>
				<span class="muted">Of the words that come from it, with their number:</span>
				{#each theirs as { reference, n }, i (reference.id)}<span
						>{i ? ', ' : ''}<ReferenceLink reference={{ ...reference, locator: undefined }} />{' '}<span class="n">{n}</span></span
					>{/each}
			</p>
		{/if}
	</section>
{/if}

<style>
	p {
		max-width: 80rem;
		margin: 0 0 0.4rem;
	}
	.n {
		color: var(--muted);
		font-variant-numeric: lining-nums tabular-nums;
	}
</style>
