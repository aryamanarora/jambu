<script lang="ts">
	// The map of the sound correspondences: in the area of each language what became of the sound in most
	// of its words, or, for one outcome, in how many percent of them it did.
	import { goto } from '$app/navigation';
	import { cladeTitle } from '$lib/branches';
	import { outcomeMarks } from '$lib/outcomeMarks';
	import type { SoundSummary } from '$lib/soundExplorer';
	import { categoryLabel } from '$lib/soundStudy';
	import type { SoundsView } from '$lib/soundsView.svelte';
	import type { StudyState } from '$lib/soundStudy';
	import AreaMap from './AreaMap.svelte';
	import CountMap from './CountMap.svelte';

	let { view, find }: { view: SoundsView; find: (search: StudyState) => void } = $props();

	const number = (n: number) => n.toLocaleString('en');
	const SHOWN = 9;
	/** what else is usual has to be found in so many percent of the words */
	const ALSO = 100 / 3;
	const one = $derived(view.search.r);
	const own = $derived(view.search.detail && view.search.detail !== '*' ? view.search.detail : undefined);

	const drawn = $derived(
		outcomeMarks(
			view.onMap.map((language) => {
				const [most, ...others] = language.cell.outcomes;
				const has = [most, ...others.filter(({ percent }) => percent >= ALSO)].map(({ sound }) => categoryLabel(sound));
				return { ...language, has, group: view.rank(most.sound), ...view.colours(most.sound) };
			}),
			({ ink }) => ink
		)
	);
	const shares = $derived(
		new Map(
			view.onMap.flatMap(({ id, cell }): [string, number][] => {
				const percent = cell.outcomes.find(({ sound }) => sound === one)?.percent ?? 0;
				return percent ? [[id, Math.max(1, Math.round(percent))]] : [];
			})
		)
	);
	const cells = $derived(new Map(view.onMap.map(({ id, cell }) => [id, cell])));
	const all = $derived(view.onMap.map(({ id }) => id));
	const usual = $derived(view.usual.slice(0, SHOWN));
	/** the one that is chosen has a place among them in any case */
	const listed = $derived(one && !usual.some(({ sound }) => sound === one) ? [...usual, { sound: one, languages: 0 }] : usual);

	const inPercent = (percent: number) => (percent < 1 ? '<1%' : `${Math.round(percent)}%`);
	const shareOf = (id: string) => {
		const cell = cells.get(id);
		const found = cell?.outcomes.find(({ sound }) => sound === one);
		return cell ? `${found ? inPercent(found.percent) : 'None'} of ${number(cell.total)}` : '';
	};
	const open = (id: string) => goto(view.link({ detail: id, cellInput: view.column === 'all' ? '' : view.column, view: 'table' }));
</script>

{#snippet what({ total, outcomes }: SoundSummary)}
	{#each outcomes.slice(0, 5) as { sound, percent }, i (sound)}{i ? ', ' : ''}<span class="word-text">{categoryLabel(sound)}</span>{' '}{inPercent(percent)}{/each}{' '}of {number(total)}
{/snippet}

<header>
	<h2>
		{#if one}How often it became <span class="word-text">{categoryLabel(one)}</span>, in percent{:else if view.onMap.length}What is usual in each of {number(view.onMap.length)} languages{:else}What is usual in each language{/if}
	</h2>
	{#if view.columns.length > 1}
		<label>
			<span class="muted">for</span>
			<select value={view.column} onchange={(event) => find(view.with({ mapGroup: event.currentTarget.value }))}>
				{#each view.columns as column (column)}<option value={column}>{view.columnName(column)}</option>{/each}
			</select>
		</label>
	{/if}
</header>
<p class="usual">
	{#each listed as { sound, languages } (sound)}
		<button
			aria-pressed={one === sound}
			title={one === sound ? 'Show what is usual again' : 'Show how often it is found in each language'}
			onclick={() => find(view.with({ r: one === sound ? '' : sound }))}
			><i style:background="var({view.colours(sound).fill})"></i><span class="word-text" style:color="var({view.colours(sound).ink})"
				>{categoryLabel(sound)}</span
			>{#if languages}<span class="n">{number(languages)}</span>{/if}</button
		>
	{/each}
	{#if view.usual.length > SHOWN}<span class="muted">and {view.usual.length - SHOWN} others</span>{/if}
</p>
{#if one}
	<CountMap
		languages={view.onMap.map(({ language }) => language)}
		counts={shares}
		unit="%"
		{own}
		label="Map of how often the sound became the chosen one, in percent of the words of each language. The table has the same numbers."
		says={(_, id) => shareOf(id)}
		again="Tap again to see the words"
		onpick={([id]) => open(id)}
	/>
{:else}
	<div class="plate">
		<AreaMap
			marks={drawn.marks}
			names
			regions={drawn.regions}
			border={(a, b) => (a.group === b.group ? null : { colour: '--ink', width: 1.4 })}
			focus={all.length && all.length < 40 ? all : undefined}
			{own}
			label="Map of what became of the sound in most words of each language. The table has the same as text."
			bind:hot={view.hot}
			onpick={({ id }) => open(id)}
		>
			{#snippet tip({ language: [, name, clade], cell })}
				{@const title = cladeTitle(clade, name)}
				<div>{name}{#if title}<span class="muted">, {title}</span>{/if}</div>
				<div class="muted">{@render what(cell)}</div>
				<div class="again">Tap again to see the words</div>
			{/snippet}
		</AreaMap>
	</div>
{/if}

<style>
	header {
		display: flex;
		flex: none;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.7rem;
	}
	h2 {
		margin: 0;
		font-size: 1.15rem;
		font-weight: 600;
		line-height: 26px;
	}
	select {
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
	.usual {
		display: flex;
		flex: none;
		flex-wrap: wrap;
		gap: 0 1.1rem;
		min-height: 30px;
		margin: 0;
		padding-bottom: 0.3rem;
		line-height: 28px;
	}
	button {
		display: inline-flex;
		align-items: baseline;
		gap: 6px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		cursor: pointer;
	}
	button .word-text {
		font-size: 1.1rem;
	}
	button:hover .word-text,
	[aria-pressed='true'] .word-text {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	i {
		display: inline-block;
		width: 13px;
		height: 13px;
		border-radius: 2px;
		transform: translateY(1.5px);
	}
	.n {
		color: var(--muted);
		font-variant-numeric: lining-nums tabular-nums;
	}
	.plate {
		position: relative;
		flex: 1;
		min-height: 300px;
	}
	@media (max-width: 960px) {
		.plate {
			flex: none;
			height: min(120vw, 70dvh);
		}
	}
</style>
