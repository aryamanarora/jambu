<script module lang="ts">
	import { base } from '$app/paths';
	import { spellingStart, type MeaningList, type MeaningsBySpelling } from '$lib/meaning';

	const kept = new Map<string, Promise<unknown>>();
	/** A file of this section, fetched once. */
	function file<T>(name: string): Promise<T> {
		const url = `${base}/concepts/${name}`;
		if (!kept.has(url))
			kept.set(
				url,
				fetch(url)
					.then((response) => (response.ok ? response.json() : Promise.reject(new Error(`${response.status}`))))
					.catch((error) => (kept.delete(url), Promise.reject(error)))
			);
		return kept.get(url) as Promise<T>;
	}
	export const allMeanings = () => file<MeaningList>('list.json');

	export interface MeaningSearch extends Record<string, string> {
		meaning: string;
		word: string;
		topic: string;
		kind: string;
	}
	export const noSearch: MeaningSearch = { meaning: '', word: '', topic: '', kind: '' };
</script>

<script lang="ts">
	// Every meaning with the number of languages that have a word for it, filtered by the fields above.
	import { startsWord } from '$lib/match';
	import { typedSpellings } from '$lib/spelling';
	import { meaningName } from '$lib/suggest';
	import Rows from './Rows.svelte';

	let {
		list,
		search,
		current,
		first = $bindable()
	}: {
		list: MeaningList | null;
		search: MeaningSearch;
		/** the meaning whose page is open */
		current: number | null;
		/** the best match */
		first?: number;
	} = $props();

	let sorted = $state<'languages' | 'name'>('languages');
	const all = $derived((list?.meanings ?? []).map(([id, name, topic, kind, languages]) => ({ id, name: meaningName(name), topic, kind, languages })));

	/** The meanings of the typed word and how good a match each is, once their file has come. */
	let meant = $state.raw<Map<number, number> | null>(null);
	$effect(() => {
		const spellings = typedSpellings(search.word);
		let current = true;
		const show = (found: Map<number, number> | null) => current && (meant = found);
		const wordsLike = (spelling: string) =>
			file<MeaningsBySpelling>(`words/${spellingStart(spelling)}.json`).catch((): MeaningsBySpelling => ({}));
		if (!spellings.length) show(null);
		else Promise.all(spellings.map(wordsLike)).then((files) => show(meaningsOf(files, spellings)));
		return () => (current = false);
	});
	function meaningsOf(files: MeaningsBySpelling[], spellings: string[]) {
		const found = new Map<number, number>();
		spellings.forEach((spelling, i) => {
			for (const [other, meanings] of Object.entries(files[i])) {
				if (other !== spelling && (spelling.length < 3 || !other.startsWith(spelling))) continue;
				for (let j = 0; j < meanings.length; j += 2)
					found.set(meanings[j], (found.get(meanings[j]) ?? 0) + meanings[j + 1] * (other === spelling ? 100 : 1));
			}
		});
		return found;
	}

	const rows = $derived.by(() => {
		const { meaning, topic, kind } = search;
		const typed = meaning.trim().toLowerCase();
		const fits = typed ? startsWord(typed) : () => true;
		const found = all.filter(
			(row) =>
				fits(row.name) && (!topic || row.topic === +topic) && (!kind || row.kind === kind) && (!search.word.trim() || !meant || meant.has(row.id))
		);
		if (sorted === 'name') found.sort((a, b) => a.name.localeCompare(b.name));
		// what fits best comes first, and otherwise the order stays
		const same = (row: (typeof found)[number]) => (row.name === typed ? 2 : row.name.startsWith(`${typed} (`) ? 1 : 0);
		if (typed) found.sort((a, b) => same(b) - same(a));
		if (search.word.trim() && meant) found.sort((a, b) => meant!.get(b.id)! - meant!.get(a.id)!);
		return found;
	});
	$effect(() => {
		first = rows[0]?.id;
	});
	const count = (n: number) => n.toLocaleString('en');
</script>

<p class="count" aria-live="polite">
	{#if list}{rows.length < all.length ? `${count(rows.length)} of ` : ''}{count(all.length)} meanings{:else}&nbsp;{/if}
</p>
<p class="order">
	<button aria-pressed={sorted === 'languages'} onclick={() => (sorted = 'languages')}>Most languages</button>
	<button aria-pressed={sorted === 'name'} onclick={() => (sorted = 'name')}>A to Z</button>
</p>
<Rows {rows} at={rows.findIndex((row) => row.id === current)}>
	{#snippet children(row)}
		<a href="{base}/concepts/{row.id}" aria-current={row.id === current ? 'page' : undefined}>
			<span>{row.name}</span><span class="n">{row.languages}</span>
		</a>
	{/snippet}
</Rows>

<style>
	p {
		margin: 0;
	}
	.count,
	.n,
	.order button {
		color: var(--muted);
	}
	.order {
		display: flex;
		gap: 1rem;
		padding: 0.25rem 0 0.45rem;
	}
	.order button {
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		cursor: pointer;
	}
	.order button[aria-pressed='true'],
	.order button:hover {
		color: var(--accent);
	}
	a {
		display: flex;
		justify-content: space-between;
		gap: 0.75rem;
		height: 1lh;
		color: var(--ink);
		white-space: nowrap;
	}
	a > :first-child {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	a:hover,
	a[aria-current],
	a:hover .n,
	a[aria-current] .n {
		color: var(--accent);
		text-decoration: none;
	}
	.n {
		font-variant-numeric: lining-nums tabular-nums;
	}
</style>
