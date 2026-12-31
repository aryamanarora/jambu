<script lang="ts">
	// How meanings change: what old words meant and what they mean now, by the topic of the new meaning.
	import { base } from '$app/paths';
	import FieldSearch, { type Field } from '$lib/components/FieldSearch.svelte';
	import { startsWord } from '$lib/match';
	import type { ChangeList, ChangeListRow } from '$lib/meaning';

	let { data } = $props();

	const nothing = { old: '', now: '', topic: '' };
	let search = $state({ ...nothing });
	const searching = $derived(Object.values(search).some((value) => value.trim()));
	const fields = $derived<(Field & { key: keyof typeof nothing })[]>([
		{ key: 'old', label: 'Old meaning', hint: 'ox' },
		{ key: 'now', label: 'New meaning', hint: 'cow' },
		{
			key: 'topic',
			label: 'Topic of the new meaning',
			choices: [
				{ value: '', text: 'Every topic' },
				...data.topics.map(({ topic, name }) => ({ value: String(topic), text: name })).sort((a, b) => a.text.localeCompare(b.text))
			]
		}
	]);

	// the page has the first of each topic; all of them come when somebody looks for more
	let list = $state.raw<ChangeListRow[] | null>(null);
	let failed = $state(false);
	$effect(() => {
		if (!searching || list || failed) return;
		fetch(`${base}/changes/list.json`)
			.then((answer) => (answer.ok ? (answer.json() as Promise<ChangeList>) : Promise.reject(new Error(answer.statusText))))
			.then(({ changes }) => (list = changes))
			.catch(() => (failed = true));
	});

	const PART = 240;
	let parts = $state(1);
	$effect.pre(() => {
		void search;
		parts = 1;
	});
	const found = $derived.by(() => {
		if (!searching || !list) return [];
		const old = search.old.trim() && startsWord(search.old);
		const now = search.now.trim() && startsWord(search.now);
		return list.filter((row) => (!search.topic || row[3] === +search.topic) && (!old || old(row[0])) && (!now || now(row[2])));
	});
	const most = $derived(Math.max(...data.topics.map(({ first }) => first[0][4])));
	const count = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'change' : 'changes'}`;
</script>

<svelte:head>
	<title>How meanings change — Jambu</title>
	<meta
		name="description"
		content="{count(data.count)} of meaning in the languages of South Asia, from old words to those of today: ‘ox’ became ‘cow’, and ‘rain’ became ‘year’."
	/>
</svelte:head>

{#snippet row([old, id, name, , languages, was]: ChangeListRow)}
	<a class="row" href="{base}/concepts/{id}?was={was}" title="‘{old}’ became ‘{name}’ in {languages} languages">
		<span class="old">{old}</span>
		<i style:--size={languages / most}></i>
		<span class="now">{name}</span>
		<span class="n">{languages}</span>
	</a>
{/snippet}

<div class="page-strip">
	<FieldSearch label="Search the changes of meaning" {fields} bind:values={search} />
</div>

<article>
	<div class="map-head">
		<h1>How meanings change</h1>
		<p class="facts">{count(data.count)}</p>
		<p class="definition">
			What old words meant, and what their descendants mean now. The number says in how many languages of today. Choose a change to see
			it on the map.
		</p>
	</div>

	{#if searching}
		<section class="found">
			<h2>
				{#if list}{count(found.length)}{:else if failed}The list could not be loaded. Is there a connection?{:else}…{/if}
			</h2>
			<div class="columns">
				{#each found.slice(0, parts * PART) as change (`${change[1]} ${change[5]}`)}{@render row(change)}{/each}
			</div>
			{#if found.length > parts * PART}<button onclick={() => parts++}>Show more</button>{/if}
		</section>
	{:else}
		<div class="topics">
			{#each data.topics as { topic, name, count, first } (topic)}
				<section>
					<h2>{name} <span class="n">{count}</span></h2>
					{#each first as change (`${change[1]} ${change[5]}`)}{@render row(change)}{/each}
					{#if count > first.length}<button onclick={() => (search = { ...nothing, topic: String(topic) })}>All {count}</button>{/if}
				</section>
			{/each}
		</div>
	{/if}
</article>

<style>
	article {
		padding-bottom: 4rem;
	}
	.topics {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
		gap: 1.6rem 3rem;
		padding: 1rem var(--side) 0;
	}
	.found {
		padding: 0.6rem var(--side) 0;
	}
	.columns {
		columns: 330px auto;
		column-gap: 3rem;
	}
	h2 {
		margin: 0;
		color: var(--accent);
		font-size: 1rem;
		font-style: italic;
		font-weight: 400;
		line-height: 26px;
	}
	.n {
		color: var(--muted);
		font-style: normal;
		font-variant-numeric: lining-nums tabular-nums;
	}
	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 30px minmax(0, 1.1fr) 1.8em;
		align-items: center;
		gap: 9px;
		break-inside: avoid;
		color: var(--ink);
		line-height: 23px;
	}
	.row:hover {
		color: var(--accent);
		text-decoration: none;
	}
	.row > span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.old,
	.row .n {
		text-align: right;
	}
	i {
		height: calc(2px + var(--size) * 13px);
		background: var(--band);
		clip-path: polygon(0 0, 100% 50%, 0 100%);
	}
	button {
		display: block;
		margin-left: auto;
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		line-height: 23px;
		cursor: pointer;
	}
	.found button {
		margin: 0.5rem auto 0;
	}
	@media (max-width: 760px) {
		.topics {
			grid-template-columns: minmax(0, 1fr);
		}
		.row,
		button {
			line-height: 34px;
		}
	}
</style>
