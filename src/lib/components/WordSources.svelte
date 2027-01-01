<script lang="ts">
	// Who recorded the word itself, and who the words that come from it.
	import type { FamilyWord } from '$lib/family';
	import type { PageEntry, PageSource, PageWord } from '$lib/wordPage';
	import Fold from './Fold.svelte';
	import ReferenceLink from './ReferenceLink.svelte';

	let { entry, variants, words }: { entry: PageEntry; variants: PageWord[]; words: FamilyWord[] } = $props();

	/** each source once, with the number of words that it gives, the largest first */
	function counted(list: PageSource[]): { reference: PageSource; n: number }[] {
		const by = new Map<string, { reference: PageSource; n: number }>();
		for (const reference of list) {
			const known = by.get(reference.id);
			if (known) known.n++;
			else by.set(reference.id, { reference, n: 1 });
		}
		return [...by.values()].sort((a, b) => b.n - a.n || a.reference.short.localeCompare(b.reference.short));
	}
	const own = $derived(counted([entry, ...variants].flatMap(({ references }) => references)));
	const theirs = $derived(counted(words.flatMap(({ lemma }) => [lemma, ...lemma.variants].flatMap(({ references }) => references))));
</script>

{#if own.length || theirs.length}
	<Fold title="Sources" n={new Set([...own, ...theirs].map(({ reference }) => reference.id)).size}>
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
	</Fold>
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
