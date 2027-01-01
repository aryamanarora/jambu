<script lang="ts">
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import type { BlogChart } from '$lib/blog/charts';
	import { researchFile } from '$lib/blog/files';
	import BlogEvidenceMap from './BlogEvidenceMap.svelte';
	let { chart }: { chart: BlogChart } = $props();
	let viewIndex = $state(0);
	let mode = $state<'share' | 'count'>('share');
	let interactive = $state(false);
	let showOther = $state(false);
	let familyMode = $state<'head' | 'entry'>('entry');
	let hasModes = $derived(chart.views.some((v) => v.familyMode));
	let availableViews = $derived(chart.views.map((view, index) => ({ view, index })).filter(({ view }) => !view.familyMode || view.familyMode === familyMode));
	$effect(() => {
		if (hasModes && chart.views[viewIndex]?.familyMode !== familyMode) {
			const label = chart.views[viewIndex]?.label;
			viewIndex = availableViews.find(({ view }) => view.label === label)?.index ?? availableViews[0]?.index ?? 0;
		}
	});
	onMount(() => { interactive = true; });
	let view = $derived(chart.views[viewIndex]);
	const total = (values: number[]) => values.reduce((a, b) => a + b, 0);
	let maximum = $derived(Math.max(1, ...view.rows.map((row) => total(row.values))));
	const colors = ['#346e69', '#a8542c', '#756296', '#51687f', '#7d681e', '#88546a', '#627565', '#706f74'];
	const categoryColor = (category: string, i: number) => /no included|no resolved/i.test(category) ? '#85858c' : colors[i % colors.length];
	const percentage = (n: number, denominator: number) => denominator ? (100 * n / denominator).toFixed(1) : '0.0';
	const display = (n: number) => Number(n.toFixed(2)).toLocaleString('en', { maximumFractionDigits: 2 });
</script>

<figure aria-labelledby={`chart-${chart.id}`}>
	<figcaption id={`chart-${chart.id}`}>{chart.title}</figcaption>
	{#if interactive}
		<div class="controls">
			{#if hasModes}<label>Counting <select aria-label="Counting" bind:value={familyMode}><option value="entry">Entry families (collapse subheads)</option><option value="head">Separate headwords</option></select></label>{/if}
			{#if availableViews.length > 1}
				<label>Comparison <select aria-label="Comparison" bind:value={viewIndex}>{#each availableViews as option}<option value={option.index}>{option.view.label}</option>{/each}</select></label>
			{/if}
			<div class="switch" aria-label="Chart scale">
				<button type="button" aria-pressed={mode === 'share'} onclick={() => mode = 'share'}>Proportion</button>
				<button type="button" aria-pressed={mode === 'count'} onclick={() => mode = 'count'}>{view.fractionalVotes ? 'Votes' : 'Count'}</button>
			</div>
		</div>
	{/if}
	<p class="unit">{view.unit} · {mode === 'share' ? 'Each bar totals 100%' : view.fractionalVotes ? 'Bars share a vote scale' : 'Bars share a count scale'}</p>
	<ul class="legend" aria-label="Outcomes">{#each view.categories as category, i}<li><span style:background={categoryColor(category, i)}></span>{#if category === 'Other resolved families' && view.otherFamilies}<button class="legend-detail" aria-expanded={showOther} onclick={() => { showOther = !showOther; }}>Other resolved families ({view.otherFamilies.length})</button>{:else}{category}{/if}</li>{/each}</ul>
	<div class="plot">
		{#each view.rows as row}
			<div class="chart-row">
				<div class="row-label"><span>{row.label}</span><span class="n">n = {display(total(row.values))}</span></div>
				<div class="track" role="img" aria-label={`${row.label}: ${row.values.map((n, i) => `${view.categories[i]} ${display(n)}`).join(', ')}`}>
					{#if total(row.values) === 0}<span class="no-data">No candidates in this domain</span>{/if}
					{#each row.values as n, i}{#if n > 0}
						<span class="segment" style:background={categoryColor(view.categories[i], i)} style:width={`${100 * n / (mode === 'share' ? total(row.values) : maximum)}%`} title={`${view.categories[i]}: ${display(n)}/${display(total(row.values))} (${percentage(n, total(row.values))}%)`}>
							{#if view.categories[i] === 'Other resolved families' && view.otherFamilies}<button class="segment-detail" aria-label={`Show other resolved families for ${row.label}`} onclick={() => { showOther = true; }}>{#if n / (mode === 'share' ? total(row.values) : maximum) >= .08}{mode === 'share' ? `${Math.round(100 * n / total(row.values))}%` : display(n)}{:else}<span class="detail-dot">⋯</span>{/if}</button>{:else if n / (mode === 'share' ? total(row.values) : maximum) >= .08}<span>{mode === 'share' ? `${Math.round(100 * n / total(row.values))}%` : display(n)}</span>{/if}
						</span>
					{/if}{/each}
				</div>
			</div>
		{/each}
	</div>
	{#if view.otherFamilies}
		<details class="other-families" bind:open={showOther}>
			<summary>Other resolved families: {view.otherFamilies.length} etyma</summary>
			<p class="note">Every etymon inside “Other resolved families” for {view.label}. Values are fractional language votes, followed by their share of the displayed group bar.</p>
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need access to horizontal table scrolling.) -->
			<div class="counts-scroll" role="region" aria-label="Other resolved family contributions" tabindex="0">
				<table><thead><tr><th>Family</th>{#each view.rows as row}<th>{row.label}</th>{/each}</tr></thead><tbody>
					{#each view.otherFamilies as family}<tr><th><a href={`${base}/entries/${encodeURIComponent(family.id)}`}>{family.label}</a></th>{#each view.rows as row, i}<td>{display(family.values[i])} ({percentage(family.values[i], total(row.values))}%)<small>{family.languages[i] || 'No linked attestations'}</small></td>{/each}</tr>{/each}
				</tbody></table>
			</div>
		</details>
	{/if}
	<p class="note" aria-live="polite">{view.note}</p>
	{#if view.map}
		<BlogEvidenceMap data={view.map} colors={colors} label={view.label} />
	{/if}
	<details>
		<summary>{chart.views.some((v) => v.fractionalVotes) ? 'Values and all comparison scopes (votes rounded to 2 decimals)' : 'Exact counts and all comparison scopes'}</summary>
		{#each chart.views as tableView}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (Horizontal table scrolling must be available to keyboard users.) -->
			<div class="counts-scroll" tabindex="0" role="region" aria-label={`${tableView.label} counts`}>
					<table><caption>{tableView.label}{tableView.familyMode ? ` · ${tableView.familyMode === 'entry' ? 'Entry families' : 'Separate headwords'}` : ''} · {tableView.unit}</caption><thead><tr><th scope="col">Input / group</th>{#each tableView.categories as c}<th scope="col">{c}</th>{/each}<th scope="col">Total</th></tr></thead>
					<tbody>{#each tableView.rows as row}<tr><th scope="row">{row.label}</th>{#each row.values as n}<td title={String(n)}>{display(n)}</td>{/each}<td>{display(total(row.values))}</td></tr>{/each}</tbody>
				</table>
			</div>
			<p class="note">{tableView.note}</p>
		{/each}
	</details>
	<p class="downloads">Audited data: {#each chart.sources as source, i}{#if i > 0}{', '}{/if}<a href={researchFile(`${chart.sourceBase ?? '/research/shinaic-accent/tables'}/${source}`)}>{source}</a>{/each}</p>
</figure>

<style>
	figure {
		margin: 1.6rem 0;
		padding: 0.9rem 0 1rem;
		border-block: 1px solid var(--coast);
		font-size: 1rem;
		line-height: 1.5;
	}
	figcaption {
		margin-bottom: 0.6rem;
		font-size: 1.15rem;
		font-weight: 600;
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		justify-content: space-between;
		gap: 0.6rem 1.5rem;
		margin-bottom: 0.7rem;
	}
	label {
		display: grid;
		min-width: 0;
		max-width: 100%;
		color: var(--muted);
		font-size: 0.9rem;
	}
	select {
		max-width: 100%;
		padding: 0.1rem 0;
		border: 0;
		border-bottom: 1px solid var(--coast);
		background: var(--paper);
		color: var(--ink);
		font: inherit;
		font-size: 1rem;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--muted);
		font: inherit;
		cursor: pointer;
	}
	.switch {
		display: flex;
		gap: 0.9rem;
	}
	button:hover,
	button[aria-pressed='true'],
	.legend-detail {
		color: var(--accent);
	}
	.unit,
	.note {
		color: var(--muted);
	}
	.unit {
		margin: 0 0 0.3rem !important;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.1rem;
		margin: 0 0 0.8rem;
		padding: 0;
		list-style: none;
	}
	.legend li span {
		display: inline-block;
		width: 13px;
		height: 13px;
		margin-right: 5px;
		border-radius: 2px;
		transform: translateY(1.5px);
	}
	.plot {
		display: grid;
		gap: 0.6rem;
	}
	.row-label {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.n {
		color: var(--muted);
		font-variant-numeric: lining-nums tabular-nums;
		white-space: nowrap;
	}
	.track {
		display: flex;
		gap: 2px;
		height: 1.5rem;
	}
	.segment {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 1px;
		color: white;
		font-size: 0.9rem;
		font-variant-numeric: lining-nums tabular-nums;
	}
	.segment-detail,
	.segment-detail:hover {
		width: 100%;
		height: 100%;
		color: inherit;
	}
	.no-data {
		color: var(--muted);
	}
	.note {
		margin: 0.7rem 0 !important;
	}
	details {
		padding-top: 0.5rem;
		border-top: 1px solid var(--border);
	}
	.other-families {
		margin-top: 0.8rem;
	}
	.other-families table {
		display: table;
		width: 100%;
		min-width: 540px;
		overflow-wrap: normal;
	}
	.other-families th:first-child {
		min-width: 110px;
	}
	.other-families td {
		min-width: 160px;
	}
	.other-families small {
		display: block;
		min-width: 8rem;
		color: var(--muted);
		font-size: 0.9rem;
	}
	summary {
		cursor: pointer;
	}
	.counts-scroll {
		margin: 0.6rem 0;
		overflow-x: auto;
	}
	table {
		font-size: 0.95rem !important;
		font-variant-numeric: lining-nums tabular-nums;
	}
	caption {
		margin-bottom: 0.3rem;
		font-weight: 600;
		text-align: left;
	}
	th,
	td {
		padding: 0.25rem 1rem 0.25rem 0 !important;
	}
	.downloads {
		margin: 0.5rem 0 0 !important;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	@media print {
		.controls {
			display: none;
		}
		figure {
			break-inside: avoid;
		}
	}
</style>
