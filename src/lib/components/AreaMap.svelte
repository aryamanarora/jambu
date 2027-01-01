<script module lang="ts">
	/** Something that stands on the map: a language, with a word or its name. */
	export interface MapMark {
		id: string;
		long: number;
		lat: number;
		text: string;
		/** the language, below its word where only a few are on the map */
		name?: string;
		/** how many words the language has: those with many get a place for their text first */
		words: number;
		/** height of the letters in pixels */
		size: number;
		/** colour of the text and the dot, as a variable of app.css */
		ink: string;
		/** colour of the area; without one its land stays white */
		fill?: string;
		/** grey text that gives way to the rest */
		quiet?: boolean;
		/** an open dot */
		open?: boolean;
		/** Not what the map is about: a light dot, with a name only where the map has moved in on others. */
		aside?: boolean;
		/** the text in three parts, of which the middle one has a colour of its own */
		parts?: [before: string, middle: string, after: string] | null;
		accent?: string;
	}
	/** West, east, south and north. */
	export type Bounds = [west: number, east: number, south: number, north: number];

	export const SOUTH_ASIA: Bounds = [60, 98, 5.4, 39.3];
	/** An area reaches no further than this from the place of its language. */
	const REACH_KM = 260;
	const CLOSEST = 5; // pixels a unit
	/** With so many languages in sight, their names stand below their words. */
	const FEW = 24;
	const NAME_SIZE = 12.5;

	/** The areas of the last sets of languages, which stay the same whatever their colours are. */
	const cut = new Map<string, Area[]>();
	function areasFor(marks: MapMark[]): Area[] {
		const key = marks.map((mark) => mark.id).join();
		let areas = cut.get(key);
		if (!areas) {
			areas = areasOf(
				marks.map(({ long, lat }) => {
					const [x, y] = project(long, lat);
					return { x, y, reach: REACH_KM * unitsPerKm(lat) };
				})
			);
			cut.set(key, areas);
			if (cut.size > 12) cut.delete(cut.keys().next().value!);
		}
		return areas;
	}
</script>

<script lang="ts" generics="Mark extends MapMark">
	// A white map on which every language has the land around it in the colour of its group, and its
	// word in it. Words that find no room are dots, and appear when the map is enlarged. The page
	// around it lists the same as text, because a canvas says nothing to a screen reader.
	import { onMount, type Snippet } from 'svelte';
	import { areasOf, holds, NARROW, placeLabels, spreadOut, type Area, type Box, type PlacedLabel } from '$lib/areas';
	import { land, project, REGION, rivers, unitsPerKm } from '$lib/coast';

	let {
		marks,
		label,
		tip,
		names = false,
		region = SOUTH_ASIA,
		focus,
		own,
		hot = $bindable(null),
		onpick
	}: {
		marks: Mark[];
		/** what the map shows, for those who do not see it */
		label: string;
		/** what is said about the language under the pointer */
		tip: Snippet<[Mark]>;
		/** the texts are names of languages, not words */
		names?: boolean;
		region?: Bounds;
		/** move in on these languages */
		focus?: string[];
		/** the language that the page is about, with a line around its area, or both of them, each with
		 *  a line in the colour of its text */
		own?: string | string[];
		/** the language that is pointed at, here or in a list beside the map */
		hot?: string | null;
		/** a click, or a second tap, at this point of the map */
		onpick?: (mark: Mark, x: number, y: number) => void;
	} = $props();

	let box: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let ground: Path2D | undefined;
	let water: Path2D | undefined;
	let tipAt = $state<{ x: number; y: number } | null>(null);
	let zoomed = $state(false);
	let ready = $state(false);

	// the part of the map that is shown: a place (x, y) is drawn at x * scale + left, y * scale + top
	const view = { scale: 0, left: 0, top: 0, whole: 0, width: 0, height: 0, movedIn: false };
	let drawn: { mark: Mark; x: number; y: number }[] = [];
	let labels: PlacedLabel<Text>[] = [];
	type Text = { mark: Mark; x: number; y: number; text: string; size: number; quiet?: boolean; first?: boolean; area?: Area };

	const order = $derived(
		spreadOut(
			marks.map(({ long, lat, words }) => {
				const [x, y] = project(long, lat);
				return { x, y, words };
			})
		).map((i) => marks[i])
	);
	const areas = $derived.by(() => {
		const list = areasFor(marks);
		return new Map(marks.map((mark, i) => [mark.id, list[i]]));
	});
	const hotMark = $derived(marks.find((mark) => mark.id === hot) ?? null);
	const isOwn = ({ id }: Mark) => (typeof own === 'string' ? id === own : !!own?.includes(id));

	onMount(() => {
		const family = `${getComputedStyle(canvas).getPropertyValue(names ? '--font-text' : '--font-serif')}`;
		land().then((path) => ((ground = path), draw())).catch(() => {});
		rivers().then((path) => ((water = path), draw())).catch(() => {});
		// the letters on the map are not in the page, so nothing else asks for their font
		document.fonts.load(`16px ${family}`, marks.map((mark) => mark.text).join('')).then(draw, draw);
		const size = new ResizeObserver(resize);
		size.observe(box);
		const theme = new MutationObserver(draw);
		theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
		ready = true;
		return () => (size.disconnect(), theme.disconnect(), cancelAnimationFrame(frame));
	});

	let frame = 0;
	function soon() {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(draw);
	}
	$effect(() => {
		void [marks, hot, own, ready];
		soon();
	});
	let shown = '';
	$effect(() => {
		const next = JSON.stringify([focus?.filter((id) => areas.has(id)), region]);
		if (!ready || next === shown) return;
		shown = next;
		whole();
	});

	// ---- the part that is shown ------------------------------------------------

	function resize() {
		const { clientWidth: width, clientHeight: height } = box;
		if (!width || !height || (width === view.width && height === view.height)) return;
		const before = { ...view };
		Object.assign(view, { width, height });
		home();
		if (before.scale > before.whole * 1.02) {
			// keep what the reader has moved to
			const [x, y] = [before.width / 2 - before.left, before.height / 2 - before.top].map((d) => d / before.scale);
			view.scale = (view.whole * before.scale) / before.whole;
			view.left = width / 2 - x * view.scale;
			view.top = height / 2 - y * view.scale;
			keepIn();
		}
		draw();
	}

	/** Everything that the page is about. */
	function home() {
		const { width, height } = view;
		const part = around();
		const [x1, y1, x2, y2] = part ?? corners(region);
		view.movedIn = !!part;
		view.scale = Math.max(Math.min(width / (x2 - x1), height / (y2 - y1)), width / REGION.width, height / REGION.height);
		view.whole = view.scale;
		view.left = width / 2 - ((x1 + x2) / 2) * view.scale;
		view.top = height / 2 - ((y1 + y2) / 2) * view.scale;
		keepIn();
	}
	function corners([west, east, south, north]: Bounds): Box {
		return [...project(west, north), ...project(east, south)];
	}
	/** The part with the languages in focus, never closer than a fair-sized region. */
	function around(): Box | null {
		const shapes = marks.filter((mark) => focus?.includes(mark.id)).map((mark) => areas.get(mark.id)!.shape);
		if (!shapes.length) return null;
		const all = corners(region);
		const least = 0.26;
		const side = (axis: 0 | 1): [number, number] => {
			const values = shapes.map((shape) => shape.map((point) => point[axis]));
			const cutOff = shapes.length > 12 ? Math.min(2, Math.floor(shapes.length * 0.02)) : 0; // a few far away
			const lows = values.map((value) => Math.min(...value)).sort((a, b) => a - b);
			const highs = values.map((value) => Math.max(...value)).sort((a, b) => b - a);
			let [from, to] = [lows[cutOff] - 8, highs[cutOff] + 8];
			const [low, high] = [all[axis], all[axis + 2]];
			const missing = (high - low) * least - (to - from);
			if (missing > 0) [from, to] = [from - missing / 2, to + missing / 2];
			return [Math.max(0, from), Math.min(axis ? REGION.height : REGION.width, to)];
		};
		const [[x1, x2], [y1, y2]] = [side(0), side(1)];
		return x2 - x1 > (all[2] - all[0]) * 0.75 || y2 - y1 > (all[3] - all[1]) * 0.75 ? null : [x1, y1, x2, y2];
	}
	function keepIn() {
		view.left = Math.min(0, Math.max(view.width - REGION.width * view.scale, view.left));
		view.top = Math.min(0, Math.max(view.height - REGION.height * view.scale, view.top));
		zoomed = view.scale > view.whole * 1.02;
	}
	function whole() {
		if (!view.width) return;
		home();
		soon();
	}
	function zoom(factor: number, x = view.width / 2, y = view.height / 2) {
		const least = Math.max(view.whole * 0.7, view.width / REGION.width, view.height / REGION.height);
		const scale = Math.max(least, Math.min(CLOSEST, view.scale * factor));
		view.left = x - (x - view.left) * (scale / view.scale);
		view.top = y - (y - view.top) * (scale / view.scale);
		view.scale = scale;
		keepIn();
		soon();
	}
	function move(dx: number, dy: number) {
		view.left += dx;
		view.top += dy;
		keepIn();
		soon();
	}

	// ---- drawing -----------------------------------------------------------------

	function draw() {
		const { width, height, scale, left, top } = view;
		if (!width || !canvas) return;
		const density = Math.min(3, window.devicePixelRatio || 1);
		if (canvas.width !== Math.round(width * density) || canvas.height !== Math.round(height * density)) {
			canvas.width = Math.round(width * density);
			canvas.height = Math.round(height * density);
		}
		const style = getComputedStyle(canvas);
		const colours = new Map<string, string>();
		const colour = (name: string) => {
			if (!colours.has(name)) colours.set(name, style.getPropertyValue(name));
			return colours.get(name)!;
		};
		const pen = canvas.getContext('2d')!;
		const small = width < NARROW;
		const outline = (area: Area) => {
			const path = new Path2D();
			area.shape.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
			path.closePath();
			return path;
		};
		pen.setTransform(density, 0, 0, density, 0, 0);
		pen.fillStyle = colour('--paper');
		pen.fillRect(0, 0, width, height);
		pen.lineJoin = 'round';
		if (ground) {
			pen.save();
			pen.translate(left, top);
			pen.scale(scale, scale);
			if (water) {
				pen.strokeStyle = colour('--river');
				pen.lineWidth = (small ? 0.8 : 1.1) / scale;
				pen.stroke(water);
			}
			pen.save();
			pen.clip(ground);
			const filled = marks.filter((mark) => mark.fill).map((mark) => ({ mark, path: outline(areas.get(mark.id)!) }));
			for (const { mark, path } of filled) {
				pen.fillStyle = colour(mark.fill!);
				pen.fill(path);
			}
			pen.strokeStyle = colour('--paper');
			pen.lineWidth = (small ? 0.8 : 1.1) / scale;
			for (const { path } of filled) pen.stroke(path);
			pen.restore();
			pen.strokeStyle = colour('--coast');
			pen.lineWidth = 0.9 / scale;
			pen.stroke(ground);
			for (const mark of [...marks.filter(isOwn), hotMark]) {
				if (!mark) continue;
				pen.save();
				pen.clip(ground);
				pen.strokeStyle = colour(mark === hotMark ? (mark.accent ?? mark.ink) : typeof own === 'string' ? '--accent' : mark.ink);
				pen.lineWidth = 2.6 / scale;
				pen.stroke(outline(areas.get(mark.id)!));
				pen.restore();
			}
			pen.restore();
		}

		const near = scale / view.whole > 1.8;
		const dot = small ? 2 : 2.2;
		const family = colour(names ? '--font-text' : '--font-serif');
		const font = (size: number) => (pen.font = `${size}px ${family}`);
		const longest = names ? 26 : 16;
		drawn = [];
		const texts: Text[] = [];
		const first = (mark: Mark) => mark === hotMark || isOwn(mark);
		for (const mark of [...order.filter(first), ...order.filter((mark) => !first(mark))]) {
			const area = areas.get(mark.id)!;
			const [x, y] = [area.x * scale + left, area.y * scale + top];
			if (x < -4 || y < -4 || x > width + 4 || y > height + 4) continue;
			drawn.push({ mark, x, y });
			if (!mark.text || (mark.aside && !view.movedIn)) continue;
			const screen = ([a, b]: [number, number]): [number, number] => [a * scale + left, b * scale + top];
			texts.push({
				mark, x, y,
				text: mark.text.length > longest ? `${mark.text.slice(0, longest - 1).trimEnd()}…` : mark.text,
				size: mark.size + (near ? 1 : 0) - (small ? 0.5 : 0),
				quiet: mark.quiet && mark !== hotMark,
				first: isOwn(mark),
				area: { ...area, shape: area.shape.map(screen), middle: screen(area.middle) }
			}); // prettier-ignore
		}
		labels = placeLabels(texts, {
			width,
			height,
			dot,
			taken: [[width - 40, 0, width, zoomed ? 118 : 84]], // the buttons
			measure: (text, size) => (font(size), pen.measureText(text).width)
		});
		const placed = new Map(labels.map((item) => [item.label.mark, item]));
		const below = drawn.length <= FEW ? namesBelow(pen, `${NAME_SIZE}px ${colour('--font-text')}`) : [];

		pen.lineWidth = 0.6;
		pen.globalAlpha = 0.45;
		for (const { label, line } of labels) {
			if (!line) continue;
			pen.strokeStyle = colour(label.mark.ink);
			pen.beginPath();
			pen.moveTo(line[0], line[1]);
			pen.lineTo(line[2], line[3]);
			pen.stroke();
		}
		pen.globalAlpha = 1;
		for (const quiet of [true, false])
			for (const { mark, x, y } of drawn) {
				const text = placed.get(mark);
				if (!!mark.quiet !== quiet || text?.inside) continue;
				pen.beginPath();
				pen.arc(x, y, text ? dot : 1.5, 0, 7);
				pen.fillStyle = colour(mark.open ? '--paper' : mark.aside && !view.movedIn ? '--a0' : mark.ink);
				pen.fill();
				if (!mark.open) continue;
				pen.lineWidth = 1;
				pen.strokeStyle = colour(mark.ink);
				pen.stroke();
			}
		pen.textBaseline = 'middle';
		pen.lineWidth = 3;
		pen.strokeStyle = colour('--paper');
		for (const { label, x, y, size, inside } of labels) {
			if (inside) continue;
			font(size);
			pen.strokeText(label.text, x, y);
		}
		for (const { label, x, y, size } of labels) {
			font(size);
			pen.fillStyle = colour(label.mark.ink);
			const { parts, accent, text } = label.mark;
			if (!parts || !accent || label.text !== text) {
				pen.fillText(label.text, x, y);
				continue;
			}
			const [before, middle, after] = parts;
			const width = (text: string) => pen.measureText(text).width;
			pen.fillText(before, x, y);
			pen.fillText(after, x + width(before + middle), y);
			pen.fillStyle = colour(accent);
			pen.fillText(middle, x + width(before), y);
		}
		pen.font = `${NAME_SIZE}px ${colour('--font-text')}`;
		pen.fillStyle = colour('--muted');
		for (const { text, x, y, inside } of below) {
			if (!inside) pen.strokeText(text, x, y);
			pen.fillText(text, x, y);
		}
	}

	/** The names of the languages below their words, as far as nothing else is there. */
	function namesBelow(pen: CanvasRenderingContext2D, font: string): { text: string; x: number; y: number; inside: boolean }[] {
		pen.font = font;
		const taken = labels.map(({ box }) => box);
		return labels.flatMap(({ label: { mark }, x, y, size, box, inside }) => {
			if (!mark.name) return [];
			const wide = pen.measureText(mark.name).width;
			const left = x + (box[2] - box[0] - 3) / 2 - wide / 2;
			const middle = y + size / 2 + NAME_SIZE / 2 + 1;
			const own: Box = [left - 2, middle - NAME_SIZE / 2, left + wide + 2, middle + NAME_SIZE / 2 + 2];
			const free =
				own[0] > 1 && own[2] < view.width - 1 && own[3] < view.height - 1 &&
				!taken.some((other) => own[0] < other[2] && own[2] > other[0] && own[1] < other[3] && own[3] > other[1]) &&
				!drawn.some((dot) => dot.mark !== mark && dot.x > own[0] && dot.x < own[2] && dot.y > own[1] && dot.y < own[3]); // prettier-ignore
			if (!free) return [];
			taken.push(own);
			return [{ text: mark.name, x: left, y: middle, inside }];
		});
	}

	// ---- pointing ----------------------------------------------------------------

	/** The language at this point: one whose word or dot is there, or else the one whose land it is. */
	function find(x: number, y: number, coarse: boolean): Mark | null {
		const text = labels.find(({ box: [x1, y1, x2, y2] }) => x >= x1 && x <= x2 && y >= y1 && y <= y2);
		if (text) return text.label.mark;
		let [best, distance]: [Mark | null, number] = [null, coarse ? 14 : 7];
		for (const { mark, x: dotX, y: dotY } of drawn) {
			const away = Math.hypot(dotX - x, dotY - y);
			if (away < distance) [best, distance] = [mark, away];
		}
		if (best) return best;
		const [u, v] = [(x - view.left) / view.scale, (y - view.top) / view.scale];
		return marks.find((mark) => holds(areas.get(mark.id)!.shape, [u, v, u, v])) ?? null;
	}
	const at = (event: PointerEvent | WheelEvent): [number, number] => {
		const { left, top } = canvas.getBoundingClientRect();
		return [event.clientX - left, event.clientY - top];
	};
	function point(mark: Mark | null, x = 0, y = 0) {
		hot = mark?.id ?? null;
		tipAt = mark ? { x, y } : null;
	}

	const fingers = new Map<number, [number, number]>();
	let moved = 0;
	let lastTap = 0;
	function onpointerdown(event: PointerEvent) {
		fingers.set(event.pointerId, at(event));
		moved = 0;
		if (event.pointerType === 'mouse') canvas.setPointerCapture(event.pointerId);
	}
	function onpointermove(event: PointerEvent) {
		const [x, y] = at(event);
		const before = fingers.get(event.pointerId);
		if (!before) {
			if (event.pointerType === 'mouse') point(find(x, y, false), x, y);
			return;
		}
		const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1];
		moved += Math.hypot(x - before[0], y - before[1]);
		if (other) {
			const [was, now] = [Math.hypot(before[0] - other[0], before[1] - other[1]), Math.hypot(x - other[0], y - other[1])];
			move((x - before[0]) / 2, (y - before[1]) / 2);
			if (was > 8) zoom(now / was, (x + other[0]) / 2, (y + other[1]) / 2);
			tipAt = null;
		} else if (moved > 4 && (zoomed || event.pointerType === 'mouse')) {
			move(x - before[0], y - before[1]);
			tipAt = null;
		}
		fingers.set(event.pointerId, [x, y]);
	}
	function onpointerup(event: PointerEvent) {
		const single = fingers.size === 1;
		if (!fingers.delete(event.pointerId) || !single || moved > 6) return;
		const [x, y] = at(event);
		const mouse = event.pointerType === 'mouse';
		const mark = find(x, y, !mouse);
		const [again, now] = [mark && mark.id === hot, performance.now()];
		const pick = () => {
			tipAt = null;
			onpick?.(mark!, x, y);
		};
		if (mouse) {
			if (mark) pick();
			return;
		}
		// a finger first asks what is there; the second tap opens it, or enlarges the empty map
		const quick = now - lastTap < 300;
		lastTap = now;
		if (again && tipAt) pick();
		else if (quick && !mark) zoom(1.9, x, y);
		else point(mark, x, y);
	}
	function onpointercancel(event: PointerEvent) {
		fingers.delete(event.pointerId);
	}
	function onpointerleave(event: PointerEvent) {
		// on a touch screen this follows every tap
		if (event.pointerType === 'mouse' && !fingers.size) point(null);
	}
	function onwheel(event: WheelEvent) {
		if (!event.ctrlKey && !event.metaKey) return; // the page scrolls
		event.preventDefault();
		zoom(Math.exp(-event.deltaY * 0.01), ...at(event));
	}
</script>

<div class="area-map" bind:this={box}>
	<canvas
		bind:this={canvas}
		class:zoomed
		class:pointing={hot && tipAt}
		{onpointerdown}
		{onpointermove}
		{onpointerup}
		{onpointercancel}
		{onpointerleave}
		{onwheel}>{label}</canvas
	>
	<div class="zoom">
		<button type="button" aria-label="Enlarge the map" onclick={() => zoom(1.6)}>+</button>
		<button type="button" aria-label="Make the map smaller" onclick={() => zoom(1 / 1.6)}>−</button>
		{#if zoomed}<button type="button" class="all" onclick={whole}>Whole map</button>{/if}
	</div>
	{#if tipAt && hotMark}
		{@const { x, y } = tipAt}
		<div
			class="tip"
			class:before={x > view.width / 2}
			class:above={y > view.height * 0.6}
			style:left="{x}px"
			style:top="{y}px"
			style:max-width="min(20rem, {Math.max(x, view.width - x) - 16}px)"
		>
			{@render tip(hotMark)}
		</div>
	{/if}
</div>

<style>
	.area-map {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		touch-action: pan-y pinch-zoom;
	}
	canvas.zoomed {
		touch-action: none;
		cursor: grab;
	}
	canvas.pointing {
		cursor: pointer;
	}
	.zoom {
		position: absolute;
		top: 0;
		right: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
	}
	.zoom button {
		min-width: 34px;
		height: 34px;
		padding: 0 0.6rem;
		border: 0;
		background: var(--paper);
		color: var(--muted);
		font: inherit;
		font-size: 1.2rem;
		line-height: 1;
		cursor: pointer;
	}
	.zoom .all {
		font-size: 1rem;
	}
	.zoom button:hover {
		color: var(--accent);
	}
	.tip {
		position: absolute;
		z-index: 1;
		width: max-content;
		margin: 14px 0 0 12px;
		padding: 0.35rem 0.7rem 0.4rem;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--paper);
		line-height: 1.4;
		pointer-events: none;
	}
	.tip.before {
		margin-left: -12px;
		transform: translateX(-100%);
	}
	.tip.above {
		margin-top: -12px;
		transform: translateY(-100%);
	}
	.tip.before.above {
		transform: translate(-100%, -100%);
	}
</style>
