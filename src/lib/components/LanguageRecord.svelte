<script lang="ts">
	// Who recorded a language, where, and in which texts: its dialects, sources and texts, each with the
	// number of its words. Codes and coordinates stand at the end, for those who need them.
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import { languageAlone } from '$lib/branches';
	import { placeOf } from '$lib/language';
	import type { LanguageView } from '$lib/languageView.svelte';
	import { yearsText } from '$lib/texts';
	import ReferenceLink from './ReferenceLink.svelte';

	let { view }: { view: LanguageView } = $props();
	const { language, dialects, sources, texts } = $derived(view.page);

	let few = $state(60);
	onMount(() => {
		if (matchMedia('(max-width: 760px)').matches) few = 20;
	});
	let all = $state({ dialects: false, sources: false, texts: false });
	const part = <T,>(list: T[], whole: boolean): T[] => (whole || list.length <= few * 1.2 ? list : list.slice(0, few));

	const number = (n: number) => n.toLocaleString('en');
	const words = (n: number) => `${number(n)} ${n === 1 ? 'word' : 'words'}`;
	const glottolog = (code: string) => `https://glottolog.org/resource/languoid/id/${code}`;
	const place = ({ long, lat }: { long: number | null; lat: number | null }) =>
		long === null || lat === null
			? ''
			: `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(long).toFixed(2)}° ${long < 0 ? 'W' : 'E'}`;
</script>

{#snippet more(list: 'dialects' | 'sources' | 'texts', length: number)}
	{#if part(Array(length), all[list]).length < length}
		<button class="more" onclick={() => (all[list] = true)}>Show all {number(length)} {list}</button>
	{/if}
{/snippet}

{#if dialects.length}
	<section class="map-below" id="dialects">
		<header>
			<h2>Dialects and places</h2>
			<p class="muted">With the words that a source gives for this place alone. Choose one to see them.</p>
		</header>
		<div class="columns">
			{#each part(dialects, all.dialects) as dialect (dialect.token)}
				<a
					class="line"
					class:hot={view.hot === dialect.token}
					href={view.link({ dialect: dialect.token })}
					onpointerenter={() => (view.hot = dialect.token)}
					onpointerleave={() => (view.hot = null)}
					><span class="text">{dialect.name}<span class="muted">{` ${placeOf(dialect)}`}</span></span><span class="n">{number(dialect.words)}</span></a
				>
			{/each}
		</div>
		{@render more('dialects', dialects.length)}
	</section>
{/if}

{#if texts.length}
	<section class="map-below" id="texts">
		<header>
			<h2>Texts that its words are cited from</h2>
			<p class="muted">The oldest first, with the number of words.</p>
		</header>
		<div class="columns">
			{#each part(texts, all.texts) as { id, title, words, ...years } (id)}
				<a class="line" href="{base}/texts/{id}"
					><span class="text">{title}<span class="muted">{` ${yearsText(years, 'c.')}`}</span></span><span class="n">{number(words)}</span></a
				>
			{/each}
		</div>
		{@render more('texts', texts.length)}
	</section>
{/if}

{#if sources.length}
	<section class="map-below" id="sources">
		<header>
			<h2>Where these words were recorded</h2>
			{#if sources.length > 1}<p class="muted">Choose a number for the words of that source.</p>{/if}
		</header>
		<div class="columns">
			{#each part(sources, all.sources) as source (source.id)}
				<div class="line">
					<ReferenceLink reference={source} />
					{#if sources.length > 1}
						<a class="n" href={view.link({ source: source.id })} aria-label="List {words(source.words)}">{number(source.words)}</a>
					{:else}<span class="n">{number(source.words)}</span>{/if}
				</div>
			{/each}
		</div>
		{@render more('sources', sources.length)}
	</section>
{/if}

<footer class="map-below">
	{#if dialects.length}
		<details>
			<summary>Codes and coordinates of the dialects</summary>
			<div class="table">
				<table>
					<thead>
						<tr><th>Dialect</th><th>Place</th><th>Code in Jambu</th><th>Glottolog</th><th>Coordinates</th><th>Quality of the source</th></tr>
					</thead>
					<tbody>
						{#each dialects as dialect (dialect.token)}
							<tr>
								<td>{dialect.name}</td>
								<td>{dialect.location}</td>
								<td>{dialect.id}</td>
								<td>{#if dialect.glottocode}<a href={glottolog(dialect.glottocode)} rel="noreferrer">{dialect.glottocode}</a>{/if}</td>
								<td>{place(dialect)}</td>
								<td>{dialect.quality}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</details>
	{/if}
	<p class="muted">
		Code in Jambu: {language.id}{#if language.glottocode}. Glottolog: <a href={glottolog(language.glottocode)} rel="noreferrer"
				>{language.glottocode}</a
			>{/if}{#if place(language)}. Coordinates: {place(language)}{/if}.
		<a href="{base}/reflexes?language={encodeURIComponent(languageAlone(language))}">All its words as a table</a>
	</p>
</footer>

<style>
	p {
		margin: 0;
	}
	.columns {
		columns: 250px auto;
		column-gap: 36px;
	}
	.line {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 14px;
		break-inside: avoid;
		color: var(--ink);
		line-height: 23px;
	}
	.text {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.n {
		color: var(--muted);
		font-variant-numeric: lining-nums tabular-nums;
	}
	a.line:hover,
	a.line:hover .n,
	.line.hot,
	.line.hot .n,
	a.n:hover {
		color: var(--accent);
	}
	.more {
		margin-top: 0.4rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		line-height: 32px;
		cursor: pointer;
	}
	footer {
		margin-top: 1.6rem;
		border-top: 1px solid var(--border);
	}
	footer.map-below {
		margin-inline: var(--side);
		padding: 0.8rem 0 0;
	}
	summary {
		color: var(--accent);
		line-height: 28px;
		cursor: pointer;
	}
	.table {
		overflow-x: auto;
		padding-bottom: 0.8rem;
	}
	table {
		border-collapse: collapse;
		line-height: 24px;
		white-space: nowrap;
	}
	th {
		color: var(--muted);
		font-weight: 400;
		text-align: left;
	}
	th,
	td {
		padding: 0 1.75rem 0 0;
	}
	@media (max-width: 760px) {
		.line {
			line-height: 32px;
		}
	}
</style>
