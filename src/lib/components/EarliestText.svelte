<script lang="ts">
	// The earliest text that a word is cited from, with its date.
	import { base } from '$app/paths';
	import { isEarlier, yearsText } from '$lib/texts';
	import type { TextDates, TextYears } from '$lib/types';

	let {
		dates,
		before
	}: {
		dates?: TextDates;
		/** show it only if it is earlier than this text */
		before?: TextYears;
	} = $props();

	const first = $derived(dates?.texts[0]);
</script>

{#if first && first.to !== null && (!before || isEarlier(first, before))}
	<a href="{base}/texts/{first.id}" title={first.author || undefined}>{first.title}</a>
	<span class="muted">{yearsText(first, 'c.')}</span>
{/if}

<style>
	a {
		color: inherit;
	}
	a:hover {
		color: var(--accent);
	}
	.muted {
		font-variant-numeric: lining-nums;
		white-space: nowrap;
	}
</style>
