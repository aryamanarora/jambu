<script lang="ts">
	// What Jambu covers: a dot for every language and dialect, all of the same size. The names of the
	// families below the map pick out the dots of one of them.
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import { goto } from '$app/navigation';
	import { coastline, project, REGION_HEIGHT } from '$lib/coast';
	import type { Coverage, CoveragePlace } from '$lib/types';

	const FAR_WEST = 'Iranian'; // the one family that reaches far beyond South Asia

	let data = $state.raw<Coverage | null>(null);
	let family = $state(-1);
	let hot = $state.raw<CoveragePlace | null>(null);
	let pointer = $state({ x: 0, y: 0 });
	let coast: Path2D | undefined;
	let box = $state<HTMLDivElement>()!;
	let canvas: HTMLCanvasElement;
	/** where each place is drawn */
	let dots: [x: number, y: number][] = [];

	onMount(() => {
		fetch(`${base}/coverage.json`)
			.then((response) => response.json())
			.then((loaded: Coverage) => {
				data = loaded;
				draw();
			})
			.catch(() => {}); // the page is complete without its map
		coastline().then((path) => ((coast = path), draw())).catch(() => {});
		const size = new ResizeObserver(draw);
		size.observe(box);
		const theme = new MutationObserver(draw);
		theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
		return () => (size.disconnect(), theme.disconnect());
	});

	function draw() {
		if (!data || !box.clientWidth) return;
		const { clientWidth: width, clientHeight: height } = box;
		const wide = width > 760;
		// A wide map has room for Iran beside India; on a phone it moves there only when asked to.
		const west = !wide && data.families[family]?.name === FAR_WEST ? 43.6 : 61;
		const [left, top] = project(west, 39.2);
		const [right, bottom] = project(97.6, 5.4);
		const middle = wide ? project(79.5, 0)[0] : (left + right) / 2;
		const scale = Math.min(width / (right - left), height / (bottom - top));
		const dx = width / 2 - middle * scale;
		const dy = height / 2 - ((top + bottom) / 2) * scale;

		const density = Math.min(3, window.devicePixelRatio || 1);
		canvas.width = width * density;
		canvas.height = height * density;
		const colour = getComputedStyle(canvas);
		const pen = canvas.getContext('2d')!;
		pen.scale(density, density);
		if (coast) {
			const from = project(61.4, 0)[0];
			const to = project(94.6, 0)[0];
			pen.save();
			pen.translate(dx, dy);
			pen.scale(scale, scale);
			pen.beginPath();
			pen.rect(from, 0, to - from, REGION_HEIGHT);
			pen.clip();
			pen.lineJoin = 'round';
			pen.lineWidth = 0.9 / scale;
			pen.strokeStyle = colour.getPropertyValue('--border');
			pen.stroke(coast);
			pen.restore();
		}
		dots = data.places.map(([long, lat]) => {
			if (long < 44.4 || long > 98) return [-99, -99];
			const [x, y] = project(long, lat);
			return [x * scale + dx, y * scale + dy];
		});
		const radius = Math.max(1.2, Math.min(1.9, scale * 4.8));
		for (const chosen of [false, true]) {
			pen.beginPath();
			data.places.forEach((place, i) => {
				if (isShown(place) !== chosen) return;
				const [x, y] = dots[i];
				pen.moveTo(x + radius, y);
				pen.arc(x, y, radius, 0, 7);
			});
			pen.fillStyle = colour.getPropertyValue(chosen ? '--accent' : '--border-strong');
			pen.fill();
		}
		if (hot) {
			const [x, y] = dots[data.places.indexOf(hot)];
			pen.beginPath();
			pen.arc(x, y, 6, 0, 7);
			pen.lineWidth = 1.4;
			pen.strokeStyle = colour.getPropertyValue('--accent');
			pen.stroke();
		}
	}

	const isShown = (place: CoveragePlace) => family < 0 || place[2] === family;

	function nearest(event: PointerEvent | MouseEvent, reach: number) {
		const { left, top } = canvas.getBoundingClientRect();
		let found: CoveragePlace | null = null;
		dots.forEach(([x, y], i) => {
			const distance = Math.hypot(x - event.clientX + left, y - event.clientY + top);
			if (distance >= reach || !isShown(data!.places[i])) return;
			reach = distance;
			found = data!.places[i];
		});
		return found;
	}

	function show(place: CoveragePlace | null, event?: MouseEvent) {
		if (event) {
			const { left, top } = box.getBoundingClientRect();
			pointer = { x: event.clientX - left, y: event.clientY - top };
		}
		if (place === hot) return;
		hot = place;
		draw();
	}

	function onclick(event: MouseEvent) {
		const mouse = (event as PointerEvent).pointerType === 'mouse';
		const place = nearest(event, mouse ? 9 : 22);
		// a finger first asks for the name, and opens the language with a second tap
		if (place && (mouse || place === hot)) open(place);
		else show(place, event);
	}

	function open([, , , , language, name, id]: CoveragePlace) {
		const [languageId] = data!.languages[language];
		const dialect = name && `?dialect=dialect:${[languageId, id, name].map(encode).join(':')}#lexicon`;
		goto(`${base}/languages/${languageId}${dialect ?? ''}`);
	}

	/** the way dialects are written in the database, encoded once more for the address */
	const encode = (text: string) =>
		encodeURIComponent(encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`));

	function pick(i: number) {
		family = family === i ? -1 : i;
		hot = null;
		draw();
	}
</script>

<div class="cover" bind:this={box} role="img" aria-label="Map with a dot for each language and dialect in Jambu">
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the Languages page lists the same places as links) -->
	<canvas
		bind:this={canvas}
		class:pointing={hot}
		onpointermove={(event) => event.pointerType === 'mouse' && show(nearest(event, 9), event)}
		onpointerleave={(event) => event.pointerType === 'mouse' && show(null)}
		{onclick}
	></canvas>
	{#if hot && data}
		<p class="name" style:left="{pointer.x}px" style:top="{pointer.y}px" class:before={pointer.x > box.clientWidth / 2}>
			{hot[5] ? `${hot[5]}, ` : ''}{data.languages[hot[4]][1]}
			<span>{hot[3].toLocaleString('en')} {hot[3] === 1 ? 'word' : 'words'}</span>
		</p>
	{/if}
</div>
<div class="families" role="group" aria-label="Show one family on the map">
	{#each data?.families ?? [] as { name, languages }, i (name)}
		<button aria-pressed={family === i} onclick={() => pick(i)}>
			{name}{#if languages > 2}&nbsp;<span>{languages}</span>{/if}
		</button>
	{/each}
</div>

<style>
	.cover {
		position: relative;
		flex: 1;
		min-height: 420px;
	}
	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
	.pointing {
		cursor: pointer;
	}
	.name {
		position: absolute;
		z-index: 1;
		margin: 14px 0 0 12px;
		padding: 0.3rem 0.65rem;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--paper);
		text-align: left;
		white-space: nowrap;
		pointer-events: none;
	}
	.before {
		margin-left: -12px;
		transform: translateX(-100%);
	}
	.name span {
		display: block;
		color: var(--muted);
	}
	.families {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0 1.5rem;
		min-height: 1.5rem;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		cursor: pointer;
	}
	button span {
		color: var(--muted);
		font-variant-numeric: lining-nums;
	}
	button:hover,
	button[aria-pressed='true'],
	button[aria-pressed='true'] span {
		color: var(--accent);
	}
	@media (max-width: 760px) {
		.cover {
			flex: none;
			min-height: 0;
			margin: 0 calc(-1 * var(--side));
			aspect-ratio: 1 / 1.06;
		}
		.families {
			gap: 0 1.25rem;
			min-height: 102px;
			line-height: 34px;
		}
	}
</style>
