<script lang="ts">
	// How a meaning changed: what its words used to mean and what its old words mean now, as one stream
	// through the meaning of the page. A choice shows the words that changed, on a phone right under it.
	import { base } from '$app/paths';
	import { changeKey, type ChangedWord, type MeaningChange } from '$lib/meaning';
	import { bandsAcross, bandsDown, bandsTotal, bandWidths, type Band } from '$lib/stream';

	let { name, before, after }: { name: string; before: MeaningChange[]; after: MeaningChange[] } = $props();

	const SHOWN = 8;
	const WORDS = 24;
	// sizes in pixels: a row, and on a phone a row, a title and the meaning in the middle
	const [ROW, TALL, TITLE, MIDDLE] = [27, 34, 30, 50];
	const [ACROSS, BESIDE] = [112, 46];
	const SIDES = ['before', 'after'];

	let all = $state([false, false]);
	let picked = $state.raw<MeaningChange | null>(null);
	let hot = $state.raw<MeaningChange | null>(null);
	/** old words of which every language is shown */
	let whole = $state.raw<ChangedWord[]>([]);
	/** the height of the words under a row on a phone */
	let under = $state(0);

	const both = $derived([before, after]);
	const lists = $derived(both.map((changes, i) => (all[i] || changes.length <= SHOWN + 1 ? changes : changes.slice(0, SHOWN))));
	const left = $derived(both.map((changes, i) => changes.length - lists[i].length));
	const numbers = $derived(lists.map((list) => list.map(({ languages }) => languages)));
	/** where there is room beside the words, those of the most widespread change are shown at first */
	const shown = $derived(picked ?? [...before, ...after].reduce((a, b) => (b.languages > a.languages ? b : a)));

	const wide = $derived.by(() => {
		const lines = lists.map((list, i) => list.length + (left[i] ? 1 : 0));
		const height = Math.max(3, ...lines) * ROW;
		const widths = bandWidths(numbers, 22, Math.min(190, height));
		return widths.map((own, i) => {
			const rows = own.map((_, n) => (height - lines[i] * ROW) / 2 + (n + 0.5) * ROW);
			return { height, bands: bandsAcross(own, rows, height / 2, ACROSS, i === 1), gate: bandsTotal(own) / 2 };
		});
	});
	const tall = $derived.by(() => {
		const widths = bandWidths(numbers, 12, 34);
		let y = 0;
		const rows = lists.map((list, i) => {
			if (i) y += MIDDLE;
			if (list.length) y += TITLE;
			const own = list.map((change) => {
				y += TALL + (change === picked ? under : 0);
				return y - (change === picked ? under : 0) - TALL / 2;
			});
			if (left[i]) y += TALL;
			return { own, end: y };
		});
		const middle = rows[0].end + MIDDLE / 2;
		const bands = widths.map((own, i) => bandsDown(own, rows[i].own, middle, BESIDE, i === 1));
		return { height: y, middle, bands, gate: Math.max(...widths.map(bandsTotal)) };
	});

	const pick = (change: MeaningChange) => (picked = picked === change ? null : change);
	const point = (change: MeaningChange | null) => (event: PointerEvent) => {
		if (event.pointerType === 'mouse') hot = change;
	};
</script>

{#snippet stream(bands: Band[], changes: MeaningChange[], on: MeaningChange | null)}
	{#each bands as { path, width }, i (changes[i])}
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the button of its row does the same) -->
		<path
			d={path}
			stroke-width={width}
			class:on={changes[i] === on || changes[i] === hot}
			onpointerenter={point(changes[i])}
			onpointerleave={point(null)}
			onclick={() => (picked = changes[i])}
		/>
	{/each}
{/snippet}

{#snippet linked(id: number, text: string)}{#if id}<a class="plain" href="{base}/concepts/{id}">‘{text}’</a>{:else}‘{text}’{/if}{/snippet}

{#snippet words(change: MeaningChange)}
	{@const away = after.includes(change)}
	<p>
		{@render linked(away ? 0 : change.id, away ? name : change.name)}
		<span class="muted">became</span>
		{@render linked(away ? change.id : 0, away ? change.name : name)}
		<span class="muted">in {change.languages} languages.</span>
		<a href={away ? `${base}/concepts/${change.id}?was=${change.words[0].id}` : `?was=${changeKey(before, change)}`} class="show">Show on the map</a>
	</p>
	{#each change.words as old (old)}
		{@const some = whole.includes(old) || old.now.length <= WORDS + 3 ? old.now : old.now.slice(0, WORDS)}
		<p>
			<a class="plain word-text" href="{base}/entries/{old.id}">{old.word}</a>
			{#if old.gloss}<span class="muted">‘{old.gloss}’:</span>{/if}
			{#each some as { language, name, word }, i (language)}
				<span class="pair"><a class="muted" href="{base}/languages/{language}">{name}</a> <span class="word-text">{word}</span>{i < some.length - 1 ? ',' : ''}</span>{' '}
			{/each}
			{#if some.length < old.now.length}
				<button class="link" onclick={() => (whole = [...whole, old])}>and {old.now.length - some.length} more</button>
			{/if}
		</p>
	{/each}
{/snippet}

<section class="map-below">
	<header>
		<h2>How the meaning changed</h2>
		<p class="muted">
			Choose a meaning to see its words. A band is as wide as the number of languages. <a href="{base}/changes">All changes</a>
		</p>
	</header>

	<div class="stream" class:from={before.length} class:to={after.length} style:--height="{wide[0].height}px">
		{#each lists as list, i}
			{#if list.length}
				<h3 class={SIDES[i]}>{i ? 'What its old words mean now' : 'What these words used to mean'}</h3>
				<ul class={SIDES[i]}>
					{#each list as change (change)}
						<li>
							<button
								class="row"
								class:shown={change === shown}
								class:picked={change === picked}
								class:hot={change === hot}
								aria-pressed={change === picked}
								onclick={() => pick(change)}
								onpointerenter={point(change)}
								onpointerleave={point(null)}
							>
								<span class="name">‘{change.name}’</span>
								<span class="old"
									><span class="word-text">{change.words.slice(0, 3).map(({ word }) => word).join(', ')}</span>{#if change.words.length > 3}{' '}<span
											class="muted">+ {change.words.length - 3}</span
										>{/if}</span
								>
								<span class="n">{change.languages}</span>
							</button>
							{#if change === picked}<div class="under"><div class="words" bind:clientHeight={under}>{@render words(change)}</div></div>{/if}
						</li>
					{/each}
					{#if left[i]}<li><button class="link more" onclick={() => (all[i] = true)}>{left[i]} more</button></li>{/if}
				</ul>
				<svg class="across {SIDES[i]}" width={ACROSS} height={wide[i].height} aria-hidden="true">
					{@render stream(wide[i].bands, list, shown)}
					<path class="gate" d="M{i ? 1 : ACROSS - 1} {wide[i].height / 2 - wide[i].gate}v{2 * wide[i].gate}" />
				</svg>
			{/if}
			{#if !i}<p class="middle">‘{name}’</p>{/if}
		{/each}
		<svg class="down" width={BESIDE} height={tall.height} aria-hidden="true">
			{#each lists as list, i}{@render stream(tall.bands[i], list, picked)}{/each}
			<path class="gate" d="M0 {tall.middle}h{tall.gate}" />
		</svg>
	</div>
	<div class="words beside">{@render words(shown)}</div>
</section>

<style>
	h3,
	ul,
	p {
		margin: 0;
		padding: 0;
	}
	h3 {
		color: var(--accent);
		font-size: 1rem;
		font-weight: 400;
		font-style: italic;
		line-height: 24px;
	}
	ul {
		list-style: none;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		cursor: pointer;
	}
	.link {
		color: var(--accent);
	}
	.plain {
		color: inherit;
	}
	.plain:hover {
		color: var(--accent);
	}
	.n {
		color: var(--muted);
		font-variant-numeric: lining-nums tabular-nums;
	}

	.stream {
		display: grid;
		grid-template-rows: 30px var(--height);
		align-items: center;
		justify-content: start;
	}
	.stream.from {
		grid-template-columns: minmax(0, auto) 112px auto;
	}
	.stream.to {
		grid-template-columns: auto 112px minmax(0, auto);
	}
	.stream.from.to {
		grid-template-columns: minmax(0, auto) 112px auto 112px minmax(0, auto);
	}
	h3 {
		align-self: start;
	}
	.stream > :not(h3, .down) {
		grid-row: 2;
	}
	.before {
		text-align: right;
	}
	.middle {
		padding: 0 14px;
		color: var(--accent);
		font-size: 1.5rem;
		white-space: nowrap;
	}
	/* the lists come before their bands in the text, and stand outside of them */
	svg.before,
	.to:not(.from) svg.after {
		grid-column: 2;
	}
	.from .middle {
		grid-column: 3;
	}
	.from svg.after {
		grid-column: 4;
	}
	.from .after:not(svg) {
		grid-column: 5;
	}
	.to:not(.from) .after:not(svg) {
		grid-column: 3;
	}
	li {
		height: 27px;
		line-height: 27px;
		white-space: nowrap;
	}
	.row {
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
		width: 100%;
	}
	.row .old {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.row .n {
		min-width: 1.4em;
	}
	.before .row {
		justify-content: flex-end;
		padding-right: 8px;
	}
	.before .old {
		order: -1;
	}
	.before .more {
		padding-right: calc(8px + 1.4em + 0.6rem);
	}
	.after .row {
		padding-left: 8px;
	}
	.after .n {
		order: -1;
		text-align: right;
	}
	.after .more {
		padding-left: calc(8px + 1.4em + 0.6rem);
	}
	.row.hot .name,
	.row.shown .name {
		color: var(--accent);
	}

	svg {
		display: block;
		overflow: visible;
	}
	path {
		fill: none;
		stroke: var(--a1);
		cursor: pointer;
	}
	path.on {
		stroke: var(--band);
	}
	.gate {
		stroke: var(--accent);
		stroke-width: 2;
		pointer-events: none;
	}
	.down,
	.under {
		display: none;
	}

	.words {
		max-width: 105ch;
		line-height: 1.5;
	}
	.words p + p {
		margin-top: 0.25rem;
	}
	.beside {
		padding-top: 1rem;
	}
	.pair {
		display: inline-block;
		max-width: 100%;
	}
	.show {
		white-space: nowrap;
	}

	@media (max-width: 900px) {
		.stream,
		.stream.from,
		.stream.to {
			position: relative;
			display: block;
			padding-left: 54px;
		}
		.across,
		.beside {
			display: none;
		}
		.down {
			position: absolute;
			top: 0;
			left: 0;
			display: block;
		}
		h3 {
			height: 30px;
			line-height: 30px;
		}
		.before {
			text-align: left;
		}
		.middle {
			height: 50px;
			padding: 0;
			overflow: hidden;
			line-height: 50px;
			text-overflow: ellipsis;
		}
		li {
			height: auto;
		}
		li button {
			height: 34px;
			line-height: 34px;
		}
		.before .row,
		.after .row,
		.before .more,
		.after .more {
			padding: 0;
		}
		.row .old,
		.row .n {
			order: 0;
		}
		.row .n {
			margin-left: auto;
			text-align: right;
		}
		.row.shown:not(.picked) .name {
			color: inherit;
		}
		.under {
			display: block;
			white-space: normal;
		}
		.under .words {
			padding: 0 0 12px;
		}
	}
</style>
