<script module lang="ts">
	/** A word on the line, over the years in which it was written, or a whole language. */
	export interface Dated {
		from: number;
		to: number;
		word?: string;
		/** its language or text */
		name: string;
		gloss?: string;
		/** of a language */
		words?: number;
		href?: string;
		/** the word that the page is about */
		own?: boolean;
		/** Those of a group stand together below its name. The groups come one after the other. */
		group?: string;
		/** the name of a colour for its line */
		colour?: string;
		/** the text that it is from, where `name` does not say it */
		cited?: string;
	}

	/** The years in which something was written. */
	export const years = (from: number, to: number): string => {
		const year = (n: number) => (n < 0 ? `${-n} BCE` : n < 1000 ? `${n} CE` : String(n));
		if (from === to) return year(from);
		if (to < 0) return `${-from}–${-to} BCE`;
		return from < 0 ? `${year(from)}–${year(to)}` : `${from}–${to}${from < 1000 ? ' CE' : ''}`;
	};
</script>

<script lang="ts">
	// Dated words or languages over one scale. It keeps its size where the window is narrower, and
	// scrolls sideways. With `head`, which draws the name of a group, each word takes a single line: only
	// a phone has to scroll, and the names stand in a column of their own where there is room for it.
	import { onMount, type Snippet } from 'svelte';

	interface Props {
		items: Dated[];
		/** how many languages have the word today */
		today?: number;
		head?: Snippet<[group: string]>;
		/** what the numbers behind those names count */
		numbers?: string;
	}
	let { items, today, head, numbers }: Props = $props();

	const NARROWEST = 1160;
	const PHONE = 700;
	const COLUMN = 225;
	const HEADING = 30;
	const END = 2030; // a little room before the line of today
	const TICKS = [-1500, -1000, -500, 1, 500, 1000, 1500];

	let box: HTMLDivElement;
	let room = $state(0);
	let atStart = $state(true);
	let atEnd = $state(true);
	let fonts = $state(0);

	const languages = $derived(!items.some(({ word }) => word));
	/** a word takes two lines, a language one */
	const line = $derived(head ? 27 : languages ? 34 : 52);
	const start = $derived(Math.min(-1500, ...items.map((item) => item.from)));
	/** the room for the names of the groups beside them */
	const aside = $derived(head && room >= 4 * COLUMN ? COLUMN : 0);
	const width = $derived(head && room > PHONE ? room : Math.max(NARROWEST, room));
	const x = $derived((year: number) => aside + 1 + ((year - start) / (END - start)) * (width - aside - 2));
	const short = (gloss = '') => (gloss.length > 34 ? `${gloss.slice(0, 32).trimEnd()}…` : gloss);
	const count = (words = 0) => words.toLocaleString('en');

	/** each of them in the first row where nothing stands in its way */
	const chart = $derived.by(() => {
		void fonts;
		if (!room) return { rows: [], groups: [], height: 0 };
		const pen = document.createElement('canvas').getContext('2d')!;
		const style = getComputedStyle(box);
		const measure = (text: string, size: number, font: string) => {
			pen.font = `${size}px ${style.getPropertyValue(font)}`;
			return pen.measureText(text).width;
		};
		const textOf = ({ name, gloss, words }: Dated) => name + (gloss ? ` ‘${short(gloss)}’` : words ? ` ${count(words)}` : '');
		const size = languages ? 16 : 14.5;
		let top = 26;
		const groups: { name: string; top: number }[] = [];
		const rows = [...new Set(items.map(({ group = '' }) => group))].flatMap((name) => {
			if (name) {
				groups.push({ name, top });
				top += aside ? 4 : HEADING;
			}
			const first = top;
			const ends: number[] = [];
			const placed = items
				.filter(({ group = '' }) => group === name)
				.sort((a, b) => a.from - b.from || a.to - b.to)
				.map((item) => {
					const [word, name] = [measure(item.word ?? '', 17, '--font-serif'), measure(textOf(item), size, '--font-text')];
					const wide = (head ? word + name + 5 : Math.max(word, name)) + 16;
					const [left, right] = [x(item.from), Math.max(x(item.from) + 3, x(item.to))];
					const at = Math.min(left, width - wide);
					let row = 0;
					while (ends[row] > at) row++;
					ends[row] = Math.max(at + wide, right + 10);
					return { item, top: first + row * line, at, wide: Math.max(wide, right - at), left, length: right - left };
				});
			top += ends.length * line + (aside ? 5 : name ? 12 : 0);
			return placed;
		});
		return { rows, groups, height: top + 4 };
	});
	const { rows, groups, height } = $derived(chart);

	const edge = () => {
		atStart = box.scrollLeft < 8;
		atEnd = box.scrollLeft + box.clientWidth > box.scrollWidth - 8;
	};
	onMount(() => {
		void document.fonts?.ready.then(() => fonts++);
	});
	// begin at the first word, and with languages or groups where a phone shows the most of them
	const beginning = () => {
		const starts = rows.map(({ at }) => at).sort((a, b) => a - b);
		if ((!languages && !head) || room > PHONE) return starts[0];
		const shown = (from: number) => starts.filter((at) => at >= from && at < from + room - 120).length;
		return starts.reduce((best, from) => (shown(from) > shown(best) ? from : best));
	};
	let begun = false;
	$effect(() => {
		if (!rows.length) return;
		if (!begun) box.scrollLeft = Math.max(0, beginning() - 24);
		begun = true;
		edge();
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (it scrolls) -->
<div
	class="timeline"
	class:before={!atStart}
	class:after={!atEnd}
	class:languages
	class:single={head}
	bind:this={box}
	bind:clientWidth={room}
	onscroll={edge}
	role="group"
	aria-label="Timeline"
	tabindex="0"
>
	<div class="scale" style:width="{width}px" style:height="{height}px">
		{#each TICKS.filter((year) => year >= start) as year (year)}
			<span class="tick" style:left="{x(year)}px">{year === 1 ? '1 CE' : year < 0 ? `${-year} BCE` : year}</span>
		{/each}
		<span class="tick today" style:left="{x(END)}px">{today ? `${today} ${today === 1 ? 'language' : 'languages'} today` : 'Today'}</span>
		{#if aside && numbers}<span class="tick numbers" style:width="{aside - 20}px">{numbers}</span>{/if}
		{#each groups as { name, top } (name)}
			<div class="group" style:top="{top}px">
				{#if head}<h3 style:width={aside ? `${aside - 20}px` : undefined}>{@render head(name)}</h3>{:else}<h3>{name}</h3>{/if}
			</div>
		{/each}
		{#each rows as { item, top, at, wide, left, length } (item)}
			<svelte:element
				this={item.href ? 'a' : 'span'}
				class="item"
				class:own={item.own}
				href={item.href}
				title="{item.cited ? `${item.name}: ${item.cited}` : item.name}, {years(item.from, item.to)}"
				style:left="{at}px"
				style:top="{top}px"
				style:width="{wide}px"
			>
				<i style:left="{left - at}px" style:width="{length}px" style:background={item.colour && `var(${item.colour})`}></i>
				<span class="label">
					{#if item.word}<span class="word-text">{item.word}</span>{/if}
					<span class="name"
						>{item.name}{#if item.gloss}{' '}‘{short(item.gloss)}’{:else if item.words}<span class="muted">{` ${count(item.words)}`}</span>{/if}</span
					>
				</span>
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
	.tick.numbers {
		padding: 0;
		border: 0;
		text-align: right;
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
	/* The lines of the years stop at a word, and it stays in sight as long as its own line does. */
	.label {
		position: sticky;
		left: 0;
		display: block;
		width: fit-content;
		padding-right: 3px;
		background: var(--paper);
	}
	.item .word-text,
	.item .name {
		display: block;
		width: fit-content;
	}
	.single .item .word-text,
	.single .item .name {
		display: inline;
	}
	.single .item {
		padding-top: 4px;
		line-height: 20px;
	}
	.single .group {
		border-top: 1px solid var(--border);
	}
	.item .word-text {
		font-size: 17px;
		line-height: 20px;
	}
	.item .name {
		color: var(--muted);
		font-size: 14.5px;
	}
	.languages .name {
		color: var(--ink);
		font-size: 1rem;
		line-height: 20px;
	}
	.languages .item {
		padding-top: 5px;
	}
	.group {
		position: absolute;
		right: 0;
		left: 0;
	}
	/* the name of a group stays in sight */
	h3 {
		position: sticky;
		left: 0;
		width: fit-content;
		margin: 0;
		padding-right: 6px;
		background: var(--paper);
		color: var(--accent);
		font-size: 1rem;
		font-weight: 400;
		line-height: 24px;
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
	}
	/* it fades out where there is more to see */
	.before,
	.after {
		--from: #000;
		--to: #000;
		mask-image: linear-gradient(90deg, var(--from), #000 24px calc(100% - 40px), var(--to));
	}
	.before {
		--from: transparent;
	}
	.after {
		--to: transparent;
	}
</style>
