<script lang="ts">
	// The changes of a family by their times, each with the languages that have it and the number of words
	// on which it can be seen there. A change leads to its map.
	import { base } from '$app/paths';
	import type { IsoglossView } from '$lib/isoglossView.svelte';

	let { view }: { view: IsoglossView } = $props();

	/** at first only those that set languages of today apart */
	const apart = $derived(new Set(view.lines.map(({ feature }) => feature)));
	const parts = $derived(
		view.stages
			.map(({ name, date, features }) => ({ name, date, changes: view.everyLaw ? features : features.filter((feature) => apart.has(feature)) }))
			.filter(({ changes }) => changes.length)
	);
	const more = $derived(view.features.length - parts.reduce((sum, { changes }) => sum + changes.length, 0));
	const number = (n: number) => n.toLocaleString('en');
</script>

<section class="map-below" id="laws">
	<header>
		<h2>Which languages have which change</h2>
		<p class="muted">
			And on how many of their words it can be seen. Where a number has another colour, the change has other conditions. Choose a change for
			its map and its laws.
		</p>
	</header>
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<td></td>
					{#each view.compared as { id, language } (id)}
						<th scope="col"><a href="{base}/languages/{encodeURIComponent(id)}">{language[1]}</a></th>
					{/each}
				</tr>
			</thead>
			{#each parts as { name, date, changes } (name)}
				<tbody>
					<tr class="stage"><th scope="colgroup" colspan={view.compared.length + 1}><span>{name}{#if date}{' '}<span class="muted">{date}</span>{/if}</span></th></tr>
					{#each changes as feature (feature.id)}
						{@const coloursOf = view.coloursOf(feature)}
						<tr>
							<th scope="row"><a href={view.link({ law: feature.id })} aria-current={feature === view.feature}>{feature.name}</a></th>
							{#each view.compared as { id, place } (id)}
								{@const { outcome, words } = feature.cells[place]!}
								{@const law = feature.outcomes[outcome]}
								<td title={law.id && law.id !== feature.id ? law.word : undefined} style:color="var({coloursOf(outcome).ink})">{law.id ? number(words) : ''}</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			{/each}
		</table>
	</div>
	{#if more > 0}<button class="more" onclick={() => (view.everyLaw = true)}>Show {number(more)} more, which are rare or the same everywhere</button>{/if}
</section>

<style>
	header p {
		flex-basis: 100%;
	}
	/* on a phone the languages move below the names of the changes */
	.scroll {
		overflow-x: auto;
	}
	table {
		border-collapse: collapse;
	}
	th {
		font-weight: 400;
		text-align: left;
	}
	thead th {
		padding: 0 0 6px;
		vertical-align: bottom;
	}
	thead a {
		display: block;
		margin: 0 auto;
		line-height: 1.2;
		white-space: nowrap;
		writing-mode: vertical-rl;
		transform: rotate(180deg);
	}
	thead a:not(:hover) {
		color: var(--ink);
	}
	tr > :first-child {
		position: sticky;
		left: 0;
		z-index: 1;
		background: var(--paper);
	}
	.stage th {
		padding: 14px 0 3px;
		color: var(--accent);
	}
	.stage span {
		position: sticky;
		left: 0;
	}
	tbody th[scope='row'] {
		min-width: 300px;
		max-width: 460px;
		padding: 3px 18px 3px 0;
		line-height: 1.35;
	}
	tbody tr:not(.stage) > * {
		border-top: 1px solid var(--border);
	}
	th[scope='row'] a:not(:hover, [aria-current='true']) {
		color: var(--ink);
	}
	tbody td {
		min-width: 38px;
		padding: 0 3px;
		font-size: 0.92rem;
		font-variant-numeric: lining-nums tabular-nums;
		text-align: center;
	}
	.more {
		margin-top: 0.5rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		line-height: 32px;
		cursor: pointer;
	}
	@media (max-width: 760px) {
		tbody th[scope='row'] {
			min-width: 158px;
			max-width: 158px;
			padding-right: 10px;
		}
	}
</style>
