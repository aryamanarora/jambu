<script lang="ts">
	import { base } from '$app/paths';
	import { changelog } from '$lib/changelog';

	let { data } = $props();
</script>

<svelte:head>
	<title>About — Jambu</title>
	<meta
		name="description"
		content="What Jambu is, how to cite it, whom it builds on, and what has been added to it lately."
	/>
</svelte:head>

<div class="about">
	<section>
		<h1>About Jambu</h1>
		<p>
			Jambu brings together what is known about the history of the words of South Asia:
			{data.stats.entries.toLocaleString('en')} old words, and what each one became in the languages of today.
		</p>
		<p>
			The project seeks to modernise and consolidate previous work on the historical and comparative
			lexicography of the South Asian languages—including the Indo-Aryan, Dravidian, Munda, and
			Sino-Tibetan language families. It is a spiritual continuation of the print dictionaries by Turner
			(<em>CDIAL</em>) and Burrow and Emeneau (<em>DEDR</em>), as well as the more recent online attempts at
			such a resource by the <a href="http://www.aa.tufs.ac.jp/sarva/">SARVA project</a> and
			<a href="http://kolichala.com/DEDR/">Suresh Kolichala’s <em>DEDR</em> search interface</a>.
		</p>

		<h2>How to cite</h2>
		<p>
			Aryaman Arora, Adam Farris, Samopriya Basu, and Suresh Kolichala. 2023.
			“<a href="https://arxiv.org/abs/2306.02514">Jambu: A historical linguistic database for South Asian
				languages</a>.” <em>SIGMORPHON</em>.
		</p>

		<h2>The name</h2>
		<p>
			<a class="word-text" href="{base}/entries/5131">jambú</a> is the Indian blackberry,
			<em>Syzygium cumini</em>. India was historically referred to as
			<a class="word-text" href="{base}/entries/5134">jambudvīpa</a>.
		</p>

		<h2>Credits</h2>
		<p>
			Meanings, their topics and their definitions follow
			<a href="https://concepticon.clld.org">Concepticon</a>
			(<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>). The coasts on the maps are from
			<a href="https://www.naturalearthdata.com">Natural Earth</a>. Words are set in Charis and all other text in
			Gentium, both by <a href="https://software.sil.org/fonts/">SIL</a>. Every word names
			<a href="{base}/references">its source</a>.
		</p>
	</section>

	<section aria-labelledby="new">
		<h2 id="new">What is new</h2>
		{#each changelog as entry, i (entry.date)}
			<details open={i === 0}>
				<summary><time datetime={entry.date}>{entry.label}</time> <span>{entry.title}</span></summary>
				<ul>
					{#each entry.changes as change (change)}<li>{change}</li>{/each}
				</ul>
				{#if entry.ingested}
					{#each [['Languages', 'languages', entry.ingested.languages], ['Sources', 'references', entry.ingested.sources]] as const as [title, path, links] (path)}
						{#if links.length}
							<p>
								<em>{title}</em>
								{#each links as { id, label }, k (id)}{k ? ', ' : ' '}<a href="{base}/{path}/{id}">{label}</a>{/each}
							</p>
						{/if}
					{/each}
				{/if}
			</details>
		{/each}
	</section>
</div>

<style>
	.about {
		display: grid;
		grid-template-columns: minmax(0, 25rem) minmax(0, 1fr);
		gap: 0 4rem;
		padding-top: 0.6rem;
	}
	h2 {
		margin: 1.5rem 0 0.3rem;
		font-size: 1.12rem;
	}
	section > h2:first-child {
		margin-top: 0.85rem;
	}
	p {
		margin: 0.4rem 0;
	}
	details {
		border-top: 1px solid var(--border);
	}
	details:last-child {
		border-bottom: 1px solid var(--border);
	}
	summary {
		display: grid;
		grid-template-columns: auto 9.5rem minmax(0, 1fr);
		align-items: baseline;
		padding: 0.4rem 0;
		cursor: pointer;
	}
	summary:hover {
		color: var(--accent);
	}
	time {
		color: var(--muted);
		font-variant-numeric: lining-nums;
	}
	ul {
		margin: 0;
		padding: 0 0 0.6rem 1.2rem;
	}
	li + li {
		margin-top: 0.3rem;
	}
	details p {
		padding-bottom: 0.5rem;
	}
	em {
		color: var(--accent);
	}
	section:first-child em {
		color: inherit;
	}
	@media (max-width: 860px) {
		.about {
			display: block;
		}
		summary {
			grid-template-columns: auto minmax(0, 1fr);
		}
		summary span {
			grid-column: 2;
		}
	}
</style>
