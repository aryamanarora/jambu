<script module lang="ts">
	import { land } from '$lib/coast';

	/** One map at a time, so that the page goes on to answer while there are many of them. */
	let turn: Promise<unknown> = Promise.resolve();
	const inTurn = (draw: () => void) => {
		turn = turn.then(() => new Promise((done) => requestAnimationFrame(done))).then(draw);
	};
</script>

<script lang="ts" generics="Language extends { id: string; long: number; lat: number; fill?: string }">
	// A small map of areas in a few colours with the lines between them, and nothing else on it. It is
	// drawn when it comes into sight. What it shows stands in words beside it.
	import { onMount } from 'svelte';
	import type { Box } from '$lib/areas';
	import { areasFor, linesFor, paintLand, pens, type LineBetween } from '$lib/mapPaint';

	let {
		languages,
		border,
		part
	}: {
		languages: Language[];
		border: LineBetween<Language>;
		/** the part of the map that is shown, in the units of coast.ts */
		part: Box;
	} = $props();

	let canvas: HTMLCanvasElement;
	let ground = $state.raw<Path2D>();
	let width = $state(0);
	let seen = $state(false);
	/** goes up when the colours of the page change */
	let theme = $state(0);
	const [left, top, right, bottom] = $derived(part);

	onMount(() => {
		const sight = new IntersectionObserver(([{ isIntersecting }]) => (seen ||= isIntersecting), { rootMargin: '300px' });
		sight.observe(canvas);
		const change = new MutationObserver(() => theme++);
		change.observe(document.documentElement, { attributeFilter: ['data-theme'] });
		land().then((path) => (ground = path)).catch(() => {});
		return () => (sight.disconnect(), change.disconnect());
	});
	$effect(() => {
		void [languages, border, part, theme];
		if (seen && ground && width) inTurn(draw);
	});

	function draw() {
		if (!canvas || !ground) return;
		const density = Math.min(3, window.devicePixelRatio || 1);
		const scale = width / (right - left);
		canvas.width = Math.round(width * density);
		canvas.height = Math.round((bottom - top) * scale * density);
		const colour = pens(canvas);
		const pen = canvas.getContext('2d')!;
		pen.scale(density * scale, density * scale);
		pen.translate(-left, -top);
		pen.lineJoin = 'round';
		const areas = areasFor(languages).flatMap((area, i) => (languages[i].fill ? [{ area, fill: languages[i].fill! }] : []));
		paintLand(pen, { ground, areas, lines: linesFor(languages, border), scale, thin: 0.6, colour });
	}
</script>

<canvas bind:this={canvas} bind:clientWidth={width} style:aspect-ratio="{right - left} / {bottom - top}" aria-hidden="true"></canvas>

<style>
	canvas {
		display: block;
		width: 100%;
	}
</style>
