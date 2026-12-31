<script lang="ts">
	// "loanword" beside a word that is linked as borrowed, where its source has no such tag.
	import { isUntaggedLoan } from '$lib/loans';
	import type { Lemma } from '$lib/types';

	let { lemma }: { lemma: Lemma } = $props();
</script>

{#if isUntaggedLoan(lemma)}<span class="loan-badge" title="borrowed, not inherited">loanword</span>{/if}

<style>
	/* same look as the entry page's "alternate" and "compound" */
	.loan-badge {
		display: inline-block;
		justify-self: start; /* a table cell is a grid on phones */
		margin-left: 0.35rem;
		font-size: 0.87rem;
		font-style: italic;
		color: var(--berry);
		white-space: nowrap;
		vertical-align: middle;
	}
</style>
