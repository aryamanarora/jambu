<script lang="ts">
	// What became of an old sound in each language: a line with a bar, in which each outcome has as much
	// room as it has words, in the colour that it has on the map. If the old words are divided, each group
	// of them has a column.
	import { groupColours } from '$lib/branches';
	import { categoryLabel } from '$lib/soundStudy';
	import type { SoundSummary } from '$lib/soundExplorer';
	import { COLUMNS, type Line, type SoundsView } from '$lib/soundsView.svelte';
	import type { StudyState } from '$lib/soundStudy';
	import SortedBy from './SortedBy.svelte';

	let { view, find }: { view: SoundsView; find: (search: StudyState) => void } = $props();

	const number = (n: number) => n.toLocaleString('en');
	const UNITS = { forms: 'words', occurrences: 'places', families: 'old words' } as const;
	/** parts of a bar that are narrower than this, in percent, are put together */
	const NARROW = 3;
	const NAME = 168;
	const NUMBER = 46;
	const NARROWEST = 96;

	let width = $state(0);
	const columns = $derived(view.columns.slice(0, view.columnsShown));
	const several = $derived(view.columns.length > 1);
	/** of a bar, in pixels */
	const room = $derived(Math.max(NARROWEST, (width - NAME) / Math.max(1, columns.length) - NUMBER - 14));
	/** about how wide a letter is in a bar */
	const widthOf = (letter: string) => (/\p{M}/u.test(letter) ? 0 : 'ʰʱʲʷ'.includes(letter) ? 6 : '∅ʦʣmw+'.includes(letter) ? 14 : 9);
	const fits = (text: string, percent: number) => [...text.normalize('NFD')].reduce((sum, letter) => sum + widthOf(letter), 7) <= (percent / 100) * room;

	interface Part {
		sound: string;
		percent: number;
		fill: string;
		ink: string;
		text: string;
		/** what several outcomes are together */
		rest?: number;
	}
	function partsOf({ outcomes }: SoundSummary): Part[] {
		const wide = outcomes.filter(({ percent }, i) => percent >= NARROW || i < 2);
		const rest = outcomes.length - wide.length;
		const parts = wide.map(({ sound, percent }): Part => {
			const text = categoryLabel(sound);
			return { sound, percent, ...view.colours(sound), text: fits(text, percent) ? text : '' };
		});
		if (rest) {
			const percent = 100 - parts.reduce((sum, part) => sum + part.percent, 0);
			const text = `+${rest}`;
			parts.push({ sound: '', percent, ...groupColours(-1), text: fits(text, percent) ? text : '', rest });
		}
		return parts;
	}
	const inPercent = (percent: number) => (percent < 1 ? '<1%' : `${Math.round(percent)}%`);
	const saying = ({ total, outcomes }: SoundSummary) =>
		`${outcomes.slice(0, 5).map(({ sound, percent }) => `${categoryLabel(sound)} ${inPercent(percent)}`).join(', ')}, of ${number(total)} ${UNITS[view.search.unit]}`;
	const open = (line: Line, column: string) => view.link({ detail: line.id, cellInput: column === 'all' ? '' : column, view: 'table', r: '' });
	/** A click on a part of a bar opens the words in which the sound became this. */
	function choose(event: MouseEvent & { currentTarget: HTMLAnchorElement }, line: Line, column: string) {
		const sound = (event.target as HTMLElement).dataset.sound;
		if (sound) event.currentTarget.href = view.link({ detail: line.id, cellInput: column === 'all' ? '' : column, view: 'table', r: sound });
	}
</script>

<div class="controls">
	<SortedBy
		orders={[
			['branch', 'branch'],
			['words', 'words'],
			['name', 'name']
		]}
		order={view.order}
		onchoose={(order) => (view.order = order)}
	/>
	<SortedBy
		label="Counted in"
		orders={Object.entries(UNITS) as [keyof typeof UNITS, string][]}
		order={view.search.unit}
		onchoose={(unit) => find(view.with({ unit }))}
	/>
	<label class="least">
		<span class="muted">At least</span>
		<select value={view.search.outcomeMin} onchange={(event) => find(view.with({ outcomeMin: event.currentTarget.value }))}>
			{#each [...new Set(['', '3', '10', '30', '100', view.search.outcomeMin])] as least (least)}<option value={least}>{least || '1'}</option>{/each}
		</select>
		<span class="muted">a language</span>
	</label>
</div>

<div class="scroll" bind:clientWidth={width}>
	<table style:min-width={several ? `${NAME + columns.length * (NARROWEST + NUMBER)}px` : undefined}>
		<caption class="visually-hidden">What became of the sound in each language, in {UNITS[view.search.unit]}</caption>
		<colgroup><col style:width="{NAME}px" />{#each columns as column (column)}<col />{/each}</colgroup>
		{#if several}
			<thead>
				<tr>
					<td></td>
					{#each columns as column (column)}
						<th scope="col">
							<button
								aria-pressed={view.column === column}
								title="Show on the map"
								onclick={() => find(view.with({ mapGroup: column }))}><span class="word-text">{view.columnName(column)}</span></button
							>
						</th>
					{/each}
				</tr>
			</thead>
		{/if}
		{#each view.groups as { title, lines } (title)}
			<tbody>
				{#if title}<tr class="branch"><th colspan={columns.length + 1} scope="rowgroup">{title}</th></tr>{/if}
				{#each lines as line (line.id)}
					<tr
						class:hot={view.hot === line.id}
						onpointerenter={(event) => event.pointerType === 'mouse' && (view.hot = line.id)}
						onpointerleave={() => (view.hot = null)}
					>
						<th scope="row"><a href={view.link({ detail: line.id, cellInput: '', view: 'table', r: '' })}>{line.name}</a></th>
						{#each columns as column (column)}
							{@const cell = line.cells.get(column)}
							<td>
								{#if cell}
									<a class="cell" href={open(line, column)} aria-label="{line.name}: {saying(cell)}" onclick={(event) => choose(event, line, column)}>
										<span class="n">{number(cell.total)}</span>
										<span class="bar">
											{#each partsOf(cell) as { sound, percent, fill, ink, text, rest } (sound)}
												<span
													class:pale={view.search.r && view.search.r !== sound}
													data-sound={sound}
													title={rest ? `${rest} others: ${inPercent(percent)}` : `${categoryLabel(sound)}: ${inPercent(percent)}`}
													style:width="{percent}%"
													style:background="var({fill})"
													style:color="var({ink})">{text}</span
												>
											{/each}
										</span>
									</a>
								{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		{/each}
	</table>
</div>
{#if view.columns.length > columns.length}
	<button class="more" onclick={() => (view.columnsShown += COLUMNS)}
		>Show {Math.min(COLUMNS, view.columns.length - columns.length)} more of {number(view.columns.length)} columns</button
	>
{/if}

<style>
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.6rem;
		padding-bottom: 0.3rem;
	}
	.controls :global(.sorted-by) {
		margin: 0;
	}
	.least {
		display: flex;
		align-items: baseline;
		gap: 0.4rem;
	}
	select {
		width: 2.6rem;
		padding: 0 14px 0 0;
		border: 0;
		background:
			linear-gradient(45deg, transparent 50%, var(--muted) 50%) right 5px center / 5px 5px no-repeat,
			linear-gradient(-45deg, transparent 50%, var(--muted) 50%) right 0 center / 5px 5px no-repeat;
		color: var(--accent);
		appearance: none;
		font: inherit;
		cursor: pointer;
	}
	.scroll {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-spacing: 0;
		table-layout: fixed;
	}
	th,
	td {
		height: 25px;
		padding: 0;
		font-weight: 400;
		text-align: left;
		white-space: nowrap;
	}
	thead th {
		padding-left: 46px;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	thead button {
		color: var(--muted);
		font-size: 1.05rem;
	}
	thead button:hover,
	[aria-pressed='true'] {
		color: var(--accent);
	}
	.branch th {
		height: 34px;
		color: var(--accent);
		vertical-align: bottom;
	}
	tbody th {
		overflow: hidden;
		padding-right: 10px;
		text-overflow: ellipsis;
	}
	tbody th a {
		color: var(--ink);
	}
	a:hover {
		text-decoration: none;
	}
	tr:hover th a,
	.hot th a {
		color: var(--accent);
	}
	.cell {
		display: grid;
		grid-template-columns: 38px minmax(0, 1fr);
		align-items: center;
		gap: 8px;
		padding-right: 14px;
	}
	.n {
		color: var(--muted);
		font-size: 0.92rem;
		font-variant-numeric: lining-nums tabular-nums;
		text-align: right;
	}
	.bar {
		display: flex;
		height: 21px;
		border-radius: 2px;
		overflow: hidden;
	}
	.bar span {
		flex: none;
		overflow: hidden;
		padding-left: 4px;
		border-right: 1px solid var(--paper);
		font-family: var(--font-serif);
		line-height: 20px;
	}
	.bar span:last-child {
		border: 0;
	}
	.bar .pale {
		opacity: 0.3;
	}
	.more {
		margin-top: 0.8rem;
		line-height: 32px;
	}
	@media (max-width: 760px) {
		th,
		td {
			height: 32px;
		}
		.cell {
			padding-right: 0;
		}
		tr > :first-child:not([colspan]) {
			position: sticky;
			z-index: 1;
			left: 0;
			background: var(--paper);
		}
	}
</style>
