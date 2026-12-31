<script lang="ts">
	// "loanword" beside a word that is linked as borrowed, where its source has no such tag.
	import { isUntaggedLoan } from '$lib/loans';
	import type { Lemma } from '$lib/types';

	let { lemma }: { lemma: Lemma } = $props();
</script>

{#if isUntaggedLoan(lemma)}<span class="loan-badge" title="borrowed, not inherited">loanword</span>{/if}

<style>
	/* same look as the entry page's "alternate" and "compound" badges */
	.loan-badge {
		display: inline-block;
		justify-self: start; /* a table cell is a grid on phones */
		margin-left: 0.35rem;
		padding: 0 0.4em;
		border-radius: 999px;
		font-size: 0.66rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.03em;
		background: transparent;
		border: 1px solid color-mix(in srgb, var(--berry) 50%, transparent);
		color: var(--berry);
		white-space: nowrap;
		vertical-align: middle;
	}
</style>
