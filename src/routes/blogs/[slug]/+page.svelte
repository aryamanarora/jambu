<script lang="ts">
	import { base } from '$app/paths';
	import BlogByline from '$lib/components/BlogByline.svelte';
	import BlogDisclaimer from '$lib/components/BlogDisclaimer.svelte';
	import BlogChart from '$lib/components/BlogChart.svelte';

	let { data } = $props();
</script>

<svelte:head>
	<title>{data.post.title} — Jambu Blogs</title>
	<meta name="description" content={data.post.description} />
	<meta name="author" content={data.post.authors.map((author) => author.name).join(', ')} />
	<meta property="og:type" content="article" />
	<meta property="og:title" content={data.post.title} />
	<meta property="og:description" content={data.post.description} />
	<meta property="article:published_time" content={`${data.post.date}T00:00:00Z`} />
</svelte:head>

<article class:research={data.post.slug === 'telugu-metathesis'}>
	<a href="{base}/blogs">‹ All posts</a>
	<h1>{data.post.title}</h1>
	<p class="deck">{data.post.description}</p>
	<BlogByline authors={data.post.authors} date={data.post.date} />
	{#if data.post.reviewedBy}<p class="muted">Reviewed by {data.post.reviewedBy}</p>{/if}
	{#if data.post.authors.some((author) => author.kind === 'agent')}<BlogDisclaimer />{/if}
	<div class="prose">{#each data.blocks as block}{#if block.kind === 'html'}{@html block.html}{:else}{#key block.chart.id}<BlogChart chart={block.chart} />{/key}{/if}{/each}</div>
	{#if data.records.length}
		<aside aria-labelledby="linked-records">
			<h2 id="linked-records">Records in this essay</h2>
			<p class="muted">Explore the dictionary evidence and its sources.</p>
			<details>
				<summary>Show all {data.records.length} linked records</summary>
				<dl>
					{#each data.records as record (`${record.kind}:${record.id}`)}
						<div>
							<dt>
								<span class="muted">{record.kind === 'ref' ? 'source' : record.kind}</span>
								<a href={record.href} class:word-text={record.kind === 'entry' || record.kind === 'form'}>{record.label}</a>
							</dt>
							<dd>
								{record.description}
								{#each record.context ?? [] as link}{' '}<a class="context" href={link.href}>{link.label}</a>{/each}
							</dd>
						</div>
					{/each}
				</dl>
			</details>
		</aside>
	{/if}
</article>

<style>
	article {
		max-width: 740px;
		margin: 1rem auto 4rem;
		overflow-wrap: anywhere;
	}
	article > :is(p, h1) {
		margin: 0;
	}
	h1 {
		padding: 0.3rem 0 0.2rem;
	}
	.deck {
		padding-bottom: 0.3rem;
		font-size: 1.1rem;
	}
	.prose {
		margin-top: 1.4rem;
		font-size: 1.06rem;
		line-height: 1.7;
	}
	.prose :global(p) {
		margin: 0 0 1.1em;
	}
	.prose :global(h2) {
		margin: 1.7em 0 0.5em;
		font-size: 1.3rem;
		scroll-margin-top: calc(var(--bar) + 1rem);
	}
	.prose :global(h3) {
		margin: 1.4em 0 0.4em;
	}
	.prose :global(a) {
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-underline-offset: 0.18em;
	}
	.prose :global(:is(.blog-link-entry, .blog-link-form)) {
		font-family: var(--font-serif);
	}
	.prose :global(blockquote) {
		margin: 1.2rem 0;
		padding: 0 1rem;
		border-left: 1px solid var(--accent);
		color: var(--muted);
	}
	.prose :global(img) {
		max-width: 100%;
		height: auto;
	}
	.prose :global(pre) {
		padding: 0.8rem 0;
		overflow-x: auto;
		border-block: 1px solid var(--border);
		font-size: 1rem;
	}
	.prose :global(table) {
		display: block;
		overflow-x: auto;
		border-collapse: collapse;
		font-size: 1rem;
		line-height: 1.5;
	}
	.prose :global(:is(th, td)) {
		padding: 0.4rem 1.2rem 0.4rem 0;
		border-bottom: 1px solid var(--border);
		text-align: left;
		vertical-align: top;
	}
	.prose :global(th) {
		color: var(--accent);
		font-weight: 400;
		vertical-align: bottom;
	}
	/* wide tables in a frame that scrolls */
	.prose :global(.blog-table) {
		max-width: 100%;
		margin: 1rem 0 1.5rem;
		overflow-x: auto;
	}
	.prose :global(.blog-table table) {
		display: table;
		width: 100%;
		min-width: 640px;
		overflow-wrap: normal;
	}
	.prose :global(.blog-table :is(th, td):first-child) {
		min-width: 7rem;
	}
	.prose :global(.blog-table :is(th, td):last-child) {
		min-width: 16rem;
	}
	.prose :global(.table-hint) {
		display: none;
	}
	.prose :global(.claim-nav) {
		padding: 0.8rem 0;
		border-block: 1px solid var(--border);
		font-size: 1rem;
	}
	.prose :global(.claim-nav p) {
		margin: 0;
	}

	/* an essay with wide tables */
	.research {
		max-width: 960px;
	}
	.research :is(h1, .deck),
	.research .prose :global(:is(p, h2)) {
		max-width: 740px;
	}
	.research .prose :global(table) {
		margin-bottom: 1.5rem;
	}
	.research .prose :global(:is(th, td):nth-child(1)) {
		min-width: 115px;
	}
	.research .prose :global(td:nth-child(2)) {
		min-width: 125px;
	}
	.research .prose :global(td:nth-child(3)) {
		min-width: 160px;
	}
	.research .prose :global(td:nth-child(4)) {
		min-width: 240px;
	}
	.research .prose :global(.research-methods) {
		padding-top: 0.8rem;
		border-top: 1px solid var(--border);
		font-size: 1rem;
	}
	summary,
	.research .prose :global(.research-methods summary) {
		cursor: pointer;
	}

	/* what the essay refers to */
	aside {
		margin-top: 2.4rem;
		border-top: 1px solid var(--border);
	}
	aside p {
		margin: 0 0 0.3rem;
	}
	dl {
		margin: 0.6rem 0 0;
		line-height: 24px;
	}
	dl > div {
		display: grid;
		grid-template-columns: 210px minmax(0, 1fr);
		gap: 0 1rem;
	}
	dt > span {
		display: inline-block;
		width: 4.6rem;
	}
	dd {
		margin: 0;
	}
	.context {
		margin-left: 0.7rem;
	}
	@media (max-width: 660px) {
		.prose :global(.table-hint) {
			display: block;
			margin: 1rem 0 -0.5rem;
			color: var(--muted);
			font-size: 1rem;
		}
		dl > div {
			display: block;
			padding: 0.3rem 0;
		}
	}
</style>
