<script module lang="ts">
	/** A word on the line, over the years in which it was written. */
	export interface Dated {
		from: number;
		to: number;
		word: string;
		/** its language or text */
		name: string;
		gloss?: string;
		href?: string;
		/** the word that the page is about */
		own?: boolean;
	}
</script>

<script lang="ts">
	// Dated words over one scale. It keeps its size where the window is narrower, and scrolls sideways.
	import { onMount } from 'svelte';

	let { items, today }: { items: Dated[]; /** how many languages have the word today */ today?: number } = $props();

	const NARROWEST = 1160;
	const ROW = 52;
	const END = 2030; // a little room before the line of today
	const TICKS = [-1500, -1000, -500, 1, 500, 1000, 1500];

	let box: HTMLDivElement;
	let room = $state(0);
	let atEnd = $state(true);
	let fonts = $state(0);

	const start = $derived(Math.min(-1500, ...items.map((item) => item.from)));
	const width = $derived(Math.max(NARROWEST, room));
	const x = $derived((year: number) => 1 + ((year - start) / (END - start)) * (width - 2));
	const years = (from: number, to: number) => {
		const year = (n: number) => (n < 0 ? `${-n} BCE` : n < 1000 ? `${n} CE` : String(n));
		return from === to ? year(from) : from < 0 && to < 0 ? `${-from}–${-to} BCE` : `${year(from)}–${year(to)}`;
	};
	const short = (gloss = '') => (gloss.length > 34 ? `${gloss.slice(0, 32).trimEnd()}…` : gloss);

	/** each word in the first row where nothing stands in its way */
	const rows = $derived.by(() => {
		void fonts;
		if (!room) return [];
		const pen = document.createElement('canvas').getContext('2d')!;
		const style = getComputedStyle(box);
		const measure = (text: string, size: number, font: string) => {
			pen.font = `${size}px ${style.getPropertyValue(font)}`;
			return pen.measureText(text).width;
		};
		const ends: number[] = [];
		return [...items]
			.sort((a, b) => a.from - b.from || a.to - b.to)
			.map((item) => {
				const line = item.name + (item.gloss ? ` ‘${short(item.gloss)}’` : '');
				const wide = Math.max(measure(item.word, 17, '--font-serif'), measure(line, 14.5, '--font-text')) + 16;
				const [left, right] = [x(item.from), Math.max(x(item.from) + 3, x(item.to))];
				const at = Math.min(left, width - wide);
				let row = 0;
				while (ends[row] > at) row++;
				ends[row] = Math.max(at + wide, right + 10);
				return { item, row, at, left, length: right - left };
			});
	});
	const height = $derived((Math.max(0, ...rows.map(({ row }) => row)) + 1) * ROW);

	const edge = () => (atEnd = box.scrollLeft + box.clientWidth > box.scrollWidth - 8);
	onMount(() => {
		void document.fonts?.ready.then(() => fonts++);
	});
	// begin at the first word instead of an empty stretch
	let begun = false;
	$effect(() => {
		if (!rows.length) return;
		if (!begun) box.scrollLeft = Math.max(0, Math.min(...rows.map(({ at }) => at)) - 16);
		begun = true;
		edge();
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (it scrolls) -->
<div class="timeline" class:more={!atEnd} bind:this={box} bind:clientWidth={room} onscroll={edge} role="group" aria-label="Timeline" tabindex="0">
	<div class="scale" style:width="{width}px" style:height="{height + 30}px">
		{#each TICKS.filter((year) => year >= start) as year (year)}
			<span class="tick" style:left="{x(year)}px">{year === 1 ? '1 CE' : year < 0 ? `${-year} BCE` : year}</span>
		{/each}
		<span class="tick today" style:left="{x(END)}px">{today ? `${today} ${today === 1 ? 'language' : 'languages'} today` : 'Today'}</span>
		{#each rows as { item, row, at, left, length } (item)}
			<svelte:element
				this={item.href ? 'a' : 'span'}
				class="item"
				class:own={item.own}
				href={item.href}
				title="{item.name}, {years(item.from, item.to)}"
				style:left="{at}px"
				style:top="{26 + row * ROW}px"
			>
				<i style:left="{left - at}px" style:width="{length}px"></i>
				<span class="word-text">{item.word}</span>
				<span class="name">{item.name}{#if item.gloss}{' '}‘{short(item.gloss)}’{/if}</span>
			</svelte:element>
		{/each}
	</div>
</div>

<style>
	.timeline {
		overflow-x: auto;
		overscroll-behavior-x: contain;
		padding-bottom: 6px;
		scrollbar-width: thin;
		scrollbar-color: var(--border-strong) transparent;
	}
	.scale {
		position: relative;
	}
	.tick {
		position: absolute;
		top: 0;
		bottom: 0;
		padding-left: 5px;
		border-left: 1px solid var(--border);
		color: var(--muted);
		font-size: 0.9rem;
		line-height: 18px;
		white-space: nowrap;
	}
	.tick.today {
		padding: 0 5px 0 0;
		border-right: 1px solid var(--coast);
		border-left: 0;
		text-align: right;
		transform: translateX(-100%);
	}
	.item {
		position: absolute;
		padding-top: 6px;
		color: var(--ink);
		line-height: 17px;
		white-space: nowrap;
	}
	.item i {
		position: absolute;
		top: 0;
		height: 3px;
		background: var(--border-strong);
	}
	.own i {
		background: var(--accent);
	}
	/* the lines of the years stop at a word */
	.item .word-text,
	.item .name {
		display: block;
		width: fit-content;
		padding-right: 3px;
		background: var(--paper);
	}
	.item .word-text {
		font-size: 17px;
		line-height: 20px;
	}
	.item .name {
		color: var(--muted);
		font-size: 14.5px;
	}
	a.item:hover {
		text-decoration: none;
	}
	a.item:hover .name {
		color: var(--accent);
	}
	@media (max-width: 760px) {
		.timeline {
			margin-inline: calc(-1 * var(--side));
			padding-left: var(--side);
		}
		.timeline.more {
			mask-image: linear-gradient(90deg, #000 calc(100% - 40px), transparent);
		}
	}
</style>
