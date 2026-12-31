<script module lang="ts">
	// How many rows are drawn. Kept here, so that going back to the list finds the same place.
	const STEP = 200;
	let lastShown = STEP;
</script>

<script lang="ts">
	import type { Action } from 'svelte/action';
	import { base } from '$app/paths';
	import { etymonSlotColor } from '$lib/etyma';
	import { unpackConceptRow } from '$lib/conceptPack';
	import { highlightText } from '$lib/render';
	import { unicodeSearchIncludes } from '$lib/unicodeSearch';
	import type { ConceptBarGroup, ConceptRow } from '$lib/types';
	import ListToolbar from '$lib/components/ListToolbar.svelte';
	import SearchMatchToggle from '$lib/components/SearchMatchToggle.svelte';

	let { data } = $props();
	const concepts = data.concepts.map(unpackConceptRow);

	let search = $state('');
	let relaxed = $state(false);
	let category = $state('all');
	let sort = $state('etyma');
	let splitByReflexFamily = $state(false);

	// Every row has a bar of up to 18 links, so all 3,400 at once would keep the browser busy for
	// seconds. The list starts with the first rows and grows as it is scrolled.
	let shown = $state(lastShown);
	$effect(() => { lastShown = shown; });
	const restart = () => (shown = STEP);
	const growWhenNear: Action = (node) => {
		const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && (shown += STEP), { rootMargin: '2000px' });
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	};

	const categories = $derived(['all', ...new Set(concepts.map((c) => c.category).filter(Boolean))]);
	const numericSearch = (value: number, query: string) =>
		[value.toString(), value.toLocaleString()].some((text) => text.toLocaleLowerCase().includes(query));
	const numericHighlight = (value: number) => {
		const formatted = value.toLocaleString();
		const query = search.trim();
		return formatted.toLocaleLowerCase().includes(query.toLocaleLowerCase())
			? query
			: (query && value.toString().includes(query.replaceAll(',', '')) ? formatted : '');
	};

	const filtered = $derived.by(() => {
		const q = search.trim();
		let rows = concepts.filter(
			(c) =>
				(category === 'all' || c.category === category) &&
				(!q ||
					[c.name, c.category].some((value) => unicodeSearchIncludes(value, q, relaxed)) ||
					numericSearch(c.etyma_count, q) ||
					numericSearch(c.lang_count, q))
		);
		const key = sort as keyof ConceptRow;
		rows = [...rows].sort((a, b) =>
			sort === 'name'
				? a.name.localeCompare(b.name)
				: (Number(b[key]) || 0) - (Number(a[key]) || 0)
		);
		return rows;
	});

	// total forms behind a concept's shown bar (segments + remainder + unetymologised), for widths
	const barTotal = (c: ConceptRow) =>
		Math.max(1, (c.bars ?? []).reduce((s, b) => s + b.n, 0) + (c.rest ?? 0) + (c.unetym_count ?? 0));
	const groupTotal = (group: ConceptBarGroup) =>
		group.bars.reduce((sum, bar) => sum + bar.n, 0) + group.rest + group.unetym_count;
</script>

<svelte:head>
	<title>Meanings — Jambu</title>
	<meta
		name="description"
		content="Browse {concepts.length} meanings from Concepticon and see which etymological sources across languages express each one."
	/>
</svelte:head>

<h1>Meanings</h1>
<p class="lede">
	{concepts.length.toLocaleString()} meanings from Concepticon, mapped from glosses. For each, see the etyma
	— and their dictionary sources — used across the languages of Jambu to express it.
</p>

{#snippet filters()}
	<SearchMatchToggle {relaxed} onToggle={(value) => (relaxed = value)} />
	<label class="filter-control">
		<span>Category</span>
		<select bind:value={category} onchange={restart}>
			{#each categories as c}
				<option value={c}>{c === 'all' ? 'All categories' : c}</option>
			{/each}
		</select>
	</label>
	<label class="filter-control">
		<span>Sort results</span>
		<select bind:value={sort} onchange={restart}>
			<option value="etyma">Most etyma</option>
			<option value="lang">Most languages</option>
			<option value="form">Most forms</option>
			<option value="name">Name</option>
		</select>
	</label>
	<label class="toggle">
		<input type="checkbox" bind:checked={splitByReflexFamily} />
		Split distributions by language family
	</label>
{/snippet}

<ListToolbar
	value={search}
	placeholder="Search all columns…"
	searchLabel="Search all shown columns"
	resultLabel={`${filtered.length.toLocaleString()} meanings`}
	filterCount={(category !== 'all' ? 1 : 0) + (splitByReflexFamily ? 1 : 0) + (relaxed ? 1 : 0)}
	onSearch={(value) => { search = value; restart(); }}
	{filters}
/>

<div class="table-wrap">
	<table class="data mobile-cards">
		<thead>
			<tr>
				<th>Meaning</th>
				<th>Category</th>
				<th class="numeric">Etyma</th>
				<th class="numeric">Langs</th>
				<th class="dist-col">
					Distribution of forms
					{#if splitByReflexFamily}
						<span class="family-headings" aria-hidden="true">
							<span>Indo-Iranian</span><span>Dravidian</span><span>Other</span>
						</span>
					{/if}
				</th>
			</tr>
		</thead>
		<tbody>
			{#each filtered.slice(0, shown) as c (c.id)}
				<tr>
					<td class="name-cell"><a href="{base}/concepts/{c.id}">{@html highlightText(c.name, search, relaxed)}</a></td>
					<td class="muted" data-label="Category">{@html highlightText(c.category, [search, category !== 'all' ? category : ''], relaxed)}</td>
					<td class="numeric" data-label="Etyma">{@html highlightText(c.etyma_count.toLocaleString(), numericHighlight(c.etyma_count))}</td>
					<td class="numeric" data-label="Languages">{@html highlightText(c.lang_count.toLocaleString(), numericHighlight(c.lang_count))}</td>
					<td class="dist-col" data-label="Distribution">
						{#if splitByReflexFamily && c.reflex_family_bars}
							<div class="family-bars">
								{#each c.reflex_family_bars as group (group.family)}
									{@const total = groupTotal(group)}
									<div
										class="cbar family-track"
										title="{group.family}: {total.toLocaleString()} reflex forms"
									>
										{#if total}
											<div class="family-fill">
												{#each group.bars as b, i (b.etymon)}
													<a
														class="eref cseg"
														data-eref={b.etymon}
														href="{base}/entries/{b.etymon}"
														style="width: {(100 * b.n) / total}%; background: {etymonSlotColor(i)}"
														aria-label="{b.etymon}: {b.n} {group.family} reflex forms"
													></a>
												{/each}
												{#if group.rest}
													<span
														class="cseg rest"
														style="width: {(100 * group.rest) / total}%"
														title="{group.rest} more"
													></span>
												{/if}
												{#if group.unetym_count}
													<span
														class="cseg unetym"
														style="width: {(100 * group.unetym_count) / total}%"
														title="{group.unetym_count} unetymologised"
													></span>
												{/if}
											</div>
										{/if}
									</div>
								{/each}
							</div>
						{:else if c.bars?.length}
							{@const total = barTotal(c)}
							<div class="cbar">
								{#each c.bars as b, i (b.etymon)}
									<a
										class="eref cseg"
										data-eref={b.etymon}
										href="{base}/entries/{b.etymon}"
										style="width: {(100 * b.n) / total}%; background: {etymonSlotColor(i)}"
										aria-label="{b.etymon} ({b.n})"
									></a>
								{/each}
								{#if c.rest}
									<span
										class="cseg rest"
										style="width: {(100 * c.rest) / total}%"
										title="{c.rest} more"
									></span>
								{/if}
								{#if c.unetym_count}
									<span
										class="cseg unetym"
										style="width: {(100 * c.unetym_count) / total}%"
										title="{c.unetym_count} unetymologised"
									></span>
								{/if}
							</div>
						{/if}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
{#if shown < filtered.length}
	<p class="more" use:growWhenNear>
		<button type="button" onclick={() => (shown = filtered.length)}>Show all {filtered.length.toLocaleString()} concepts</button>
	</p>
{/if}

<style>
	.more { margin: 1rem 0; text-align: center; }
	.more button { padding: 0.4rem 0.9rem; border: 1px solid var(--border-strong); border-radius: 4px; background: var(--surface-2); color: var(--ink); font: inherit; font-size: 0.85rem; cursor: pointer; }
	.more button:focus-visible { outline: 2px solid var(--plum-2); outline-offset: 2px; }
	.lede {
		color: var(--muted);
		max-width: 60ch;
		margin: 0.4rem 0 1.2rem;
	}
	.filter-control {
		display: grid;
		gap: 0.3rem;
		color: var(--muted);
		font-size: 0.9rem;
		font-weight: 600;
	}
	.filter-control select {
		width: 100%;
		min-height: 38px;
		padding: 0.45rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: inherit;
	}
	.toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		white-space: nowrap;
		font-size: 0.98rem;
	}
	.toggle input {
		margin: 0;
	}
	.table-wrap {
		overflow-x: auto;
	}
	/* the distribution header runs to two lines; bottom-align so every label in the row sits
	   just above the cells it names */
	thead th {
		vertical-align: bottom;
	}
	.name-cell a {
		font-weight: 600;
	}
	.dist-col {
		width: 40%;
		min-width: 14rem;
	}
	.family-headings,
	.family-bars {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 5px;
	}
	.family-headings {
		margin-top: 0.3rem;
		font-size: 0.85rem;
		font-weight: 500;
		color: var(--muted);
		text-align: center;
	}
	.cbar {
		display: flex;
		height: 15px;
		border-radius: 3px;
		overflow: hidden;
		background: var(--border);
	}
	.family-track {
		min-width: 0;
	}
	.family-fill {
		display: flex;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.cseg {
		display: block;
		height: 100%;
		min-width: 2px;
	}
	.cseg:hover {
		filter: brightness(1.12);
		outline: 1px solid rgba(0, 0, 0, 0.35);
		outline-offset: -1px;
	}
	.cseg.rest {
		background: repeating-linear-gradient(
			45deg,
			var(--muted, #9a958c),
			var(--muted, #9a958c) 3px,
			transparent 3px,
			transparent 6px
		);
	}
	/* forms with this meaning that aren't linked to an etymon — solid neutral, matching the
	   unetymologised markers on the per-concept map */
	.cseg.unetym {
		background: #9a958c;
	}
	@media (max-width: 640px) {
		.toggle {
			min-height: 42px;
			white-space: normal;
		}
		.cbar {
			height: 28px;
		}
		.family-bars {
			gap: 8px;
		}
	}
</style>
