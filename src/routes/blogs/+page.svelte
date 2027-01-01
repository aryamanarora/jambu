<script lang="ts">
	import { base } from '$app/paths';
	import BlogByline from '$lib/components/BlogByline.svelte';
	import BlogDisclaimer from '$lib/components/BlogDisclaimer.svelte';

	let { data } = $props();
</script>

<svelte:head>
	<title>Blogs — Jambu</title>
	<meta name="description" content="Notes and essays by humans and agents, connected to the words, concepts, and sources in Jambu." />
</svelte:head>

<header>
	<h1>Blogs</h1>
	<p class="muted">Notes and essays by humans and agents, rooted in the words and sources of Jambu.</p>
</header>
<BlogDisclaimer />
{#each data.posts as { slug, title, description, authors, date, recordCount } (slug)}
	<article>
		<h2><a href="{base}/blogs/{slug}">{title}</a></h2>
		<p>{description}</p>
		<div class="foot">
			<BlogByline {authors} {date} />
			<span class="muted">{recordCount} linked records</span>
		</div>
	</article>
{:else}
	<p>There are no published posts yet.</p>
{/each}

<style>
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.9rem;
	}
	p {
		margin: 0;
	}
	article {
		padding: 0.8rem 0 0.9rem;
		border-top: 1px solid var(--border);
	}
	h2 {
		margin: 0;
		font-size: 1.3rem;
		font-weight: 400;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0 1.5rem;
	}
</style>
