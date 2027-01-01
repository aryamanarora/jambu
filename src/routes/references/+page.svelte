<script lang="ts">
	// All sources, with a field for each part of a citation. Beside the list, a map shows the languages of
	// the source that is pointed at, or how many of the listed sources have words of each language.
	import { base } from '$app/paths';
	import { addressedSearch } from '$lib/addressedSearch.svelte';
	import CountMap from '$lib/components/CountMap.svelte';
	import FieldSearch from '$lib/components/FieldSearch.svelte';
	import ListAndMap from '$lib/components/ListAndMap.svelte';
	import SortedBy from '$lib/components/SortedBy.svelte';
	import SourceName from '$lib/components/SourceName.svelte';
	import { ENTERED, PERIODS, type SourceOrder, type SourceRow } from '$lib/sources';
	import { SourcesView } from '$lib/sourcesView.svelte';

	let { data } = $props();

	const view = $derived(new SourcesView(data));
	$effect(() => void view.load());
	const { find, snapshot: kept } = addressedSearch(() => view);
	export const snapshot = kept;

	const number = (n: number) => n.toLocaleString('en');
	const count = (n: number, one: string) => `${number(n)} ${one}${n === 1 ? '' : 's'}`;
	const ORDERS: [SourceOrder, string][] = [
		['words', 'number of words'],
		['languages', 'number of languages'],
		['name', 'author'],
		['year', 'year']
	];
	const periodName = (years: string) => years.replace('–1899', 'Before 1900').replace(/^(\d+)–$/, 'Since $1');
	/** whose words are counted */
	const counted = $derived.by(() => {
		const asked = view.found.languages;
		return !asked ? 'Words' : asked.size === 1 ? `${data.languages[[...asked][0]].name} words` : 'Words found';
	});
	/** What a source has, with its main language, which is not on the map if nobody speaks it today. */
	function contents({ words, languages, texts }: SourceRow): string {
		if (!words) return texts ? `gives the dates of ${count(texts, 'text')}` : 'has no words here';
		const main = languages[0] && data.languages[languages[0][0]].name;
		return languages.length > 1 ? `has ${count(words, 'word')} from ${languages.length} languages, the most from ${main}` : `has ${count(words, 'word')} of ${main}`;
	}
	const choose = (key: 'language' | 'year' | 'entered', value: string) =>
		find({ ...view.search, [key]: view.search[key] === value ? '' : value });
</script>

<svelte:head>
	<title>Sources — Jambu</title>
	<meta
		name="description"
		content="The {number(data.sources.length)} dictionaries, word lists and studies behind the Jambu etymological dictionary of South Asian languages, with the languages that each has words of."
	/>
</svelte:head>

{#snippet column(title: string, key: 'year' | 'entered', values: string[], counts: number[], name = (value: string) => value)}
	<section>
		<h2>{title}</h2>
		{#each values as value, i (value)}
			<button class="row" aria-pressed={view.search[key] === value} onclick={() => choose(key, value)}
				><span class="text">{name(value)}</span><span class="n">{number(counts[i])}</span></button
			>
		{/each}
	</section>
{/snippet}

<ListAndMap>
	{#snippet search()}
		<FieldSearch
			label="Search the sources"
			bind:values={() => view.search, find}
			fields={[
				{ key: 'author', label: 'Author', hint: 'Turner' },
				{ key: 'title', label: 'Title', hint: 'dictionary' },
				{ key: 'language', label: 'Language', hint: 'Marathi, or Dardic' },
				{ key: 'year', label: 'Year', hint: '1962, or 1900–1949', more: true },
				{ key: 'entered', label: 'Entered', choices: [{ value: '', text: 'Any' }, ...ENTERED.map((text) => ({ value: text, text }))], more: true }
			]}
		/>
	{/snippet}
	{#snippet head()}
		<h1>Sources</h1>
		<p class="muted" aria-live="polite">
			{view.searching ? `${number(view.listed.length)} of ` : ''}{number(data.sources.length)} dictionaries, word lists and studies
		</p>
	{/snippet}
	{#snippet about()}
		<SortedBy orders={ORDERS} order={view.order} onchoose={(order) => (view.order = order)} />
	{/snippet}

	<table onpointerleave={() => (view.pointed = null)}>
		<colgroup><col class="name" /><col /><col class="spoken" /><col class="count" /></colgroup>
		<thead>
			<tr><th>Source</th><th>Title</th><th>Languages</th><th class="n"><span>{counted}</span></th></tr>
		</thead>
		<tbody>
			{#each view.listed as { source, words } (source.id)}
				{@const { id, name, title, published, languages, texts } = source}
				<tr class:pointed={view.pointed === source} onpointerenter={(event) => event.pointerType === 'mouse' && (view.pointed = source)}>
					<td class="name"><a href="{base}/references/{encodeURIComponent(id)}" onfocus={() => (view.pointed = source)}><SourceName {name} /></a></td>
					<td class="title" title="{title}. {published}">{title}{#if published}<span class="muted">. {published}</span>{/if}</td>
					<td class="spoken muted">
						{#if languages.length === 1}{data.languages[languages[0][0]].name}{:else if languages.length}{number(languages.length)} languages{:else if texts}dates {count(texts, 'text')}{/if}
					</td>
					<td class="n">{words ? number(words) : ''}</td>
				</tr>
			{:else}
				<tr><td colspan="4" class="muted">No such source.</td></tr>
			{/each}
		</tbody>
	</table>

	{#snippet map()}
		<p class="shown" aria-live="off">
			{#if view.pointed}
				{view.pointed.name}
				<span class="muted">{contents(view.pointed)}</span>
			{:else}
				<span class="muted">How many of the {view.searching ? 'found' : ''} sources have words of each language</span>
			{/if}
		</p>
		<CountMap
			languages={view.languages}
			counts={view.counts}
			label="Map of the languages that the listed sources have words of."
			says={(n) => (n ? count(n, view.pointed ? 'word' : 'source') : view.pointed ? 'None of its words' : 'None of these sources')}
			again="Tap again to list its sources"
			onpick={([, name]) => choose('language', name)}
		/>
		<div class="map-key">
			{@render column('How much is entered', 'entered', ENTERED, view.found.entered)}
			{@render column('When it came out', 'year', PERIODS, view.found.periods, periodName)}
		</div>
	{/snippet}
</ListAndMap>

<style>
	p {
		margin: 0;
	}
	table {
		width: 100%;
		margin-top: 0.3rem;
		border-spacing: 0;
		table-layout: fixed;
		line-height: 24px;
	}
	col.name {
		width: 27%;
	}
	col.spoken {
		width: 18%;
	}
	col.count {
		width: 5.6rem;
	}
	th {
		color: var(--muted);
		font-weight: 400;
		text-align: left;
	}
	:is(th, td) {
		overflow: hidden;
		padding: 1px 1rem 1px 0;
		border-bottom: 1px solid var(--border);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.n {
		padding-right: 0;
		font-variant-numeric: lining-nums tabular-nums;
		text-align: right;
	}
	/* a long name goes on to the left, where there is room */
	th.n {
		overflow: visible;
	}
	th.n span {
		float: right;
	}
	.pointed .n {
		color: var(--accent);
	}
	.shown {
		overflow: hidden;
		line-height: 28px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.map-key {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0 2rem;
		padding: 0.4rem 0 0.8rem;
	}
	.map-key .row {
		grid-template-columns: minmax(0, 1fr) auto;
	}
	.map-key button.row:hover .text {
		color: var(--accent);
	}
	@media (max-width: 960px) {
		.shown {
			white-space: normal;
		}
		.map-key {
			padding-inline: 0;
			columns: auto;
		}
	}
	/* name and number above the title */
	@media (max-width: 760px) {
		thead {
			display: none;
		}
		table,
		tbody {
			display: block;
		}
		tr {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) auto;
			gap: 0 0.7rem;
			padding: 6px 0;
			border-bottom: 1px solid var(--border);
			line-height: 22px;
		}
		:is(th, td) {
			padding: 0;
			border: 0;
		}
		.title {
			grid-row: 2;
			grid-column: 1 / -1;
		}
	}
</style>
