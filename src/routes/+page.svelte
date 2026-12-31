<script lang="ts">
	// A search field in the middle, and below it what Jambu covers.
	import { base } from '$app/paths';
	import CoverageMap from '$lib/components/CoverageMap.svelte';
	import Find from '$lib/components/Find.svelte';
	import SiteNav from '$lib/components/SiteNav.svelte';

	let { data } = $props();
	const totals = $derived([
		[data.stats.forms, 'words'],
		[data.stats.languages, 'languages'],
		[data.stats.dialects, 'dialects']
	] as const);
</script>

<svelte:head>
	<title>Jambu — an etymological dictionary of South Asian languages</title>
	<meta
		name="description"
		content="Jambu is a modern online etymological dictionary of the South Asian languages — Indo-Aryan, Dravidian, Munda, and more."
	/>
</svelte:head>

<div class="front">
	<h1>Jambu</h1>
	<p class="subtitle">An etymological dictionary of South Asia</p>
	<Find large />
	<SiteNav />
	<dl aria-label="Size of Jambu">
		{#each totals as [count, name] (name)}
			<div><dt>{name}</dt><dd>{count.toLocaleString('en')}</dd></div>
		{/each}
	</dl>
	<CoverageMap />
	<p class="foot"><a href="{base}/about">About Jambu and how to cite it</a></p>
</div>

<style>
	.front {
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
		padding-top: 58px;
		text-align: center;
	}
	h1 {
		margin: 0;
		font-size: 3.75rem;
		font-weight: 400;
		line-height: 68px;
		letter-spacing: -0.01em;
	}
	.subtitle {
		margin: 0 0 1.5rem;
		color: var(--muted);
		font-size: 1.12rem;
	}
	.front > :global(nav) {
		justify-content: center;
		gap: 1.75rem;
		padding-top: 0.9rem;
	}
	dl {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		width: min(480px, 100%);
		margin: 0 auto;
		padding: 2.1rem 0 0.6rem;
	}
	dl div {
		display: flex;
		flex-direction: column-reverse;
	}
	dt {
		color: var(--muted);
	}
	dd {
		margin: 0;
		font-size: 1.7rem;
		font-variant-numeric: lining-nums;
		line-height: 32px;
	}
	.foot {
		margin: 0;
		padding: 0.9rem 0 1.25rem;
	}
	.foot a {
		color: var(--muted);
	}
	@media (max-width: 760px) {
		.front {
			min-height: 0;
			padding-top: 40px;
		}
		h1 {
			font-size: 3.4rem;
			line-height: 62px;
		}
		.subtitle {
			margin-bottom: 1.25rem;
		}
		.front > :global(nav) {
			justify-content: space-between;
			gap: 0;
			padding-top: 0.25rem;
		}
		dl {
			padding: 1.25rem 0 0.5rem;
		}
		.foot {
			padding-bottom: 2rem;
		}
	}
</style>
