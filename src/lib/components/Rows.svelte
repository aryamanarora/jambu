<script lang="ts" generics="Row">
	// A long list of which only the lines on the screen exist. It scrolls with whatever it stands in.
	import type { Snippet } from 'svelte';

	let {
		rows,
		children,
		at = -1
	}: {
		rows: Row[];
		/** one line, exactly one `line-height` high */
		children: Snippet<[Row]>;
		/** the line to keep in sight; without one, new rows are shown from the top */
		at?: number;
	} = $props();

	const AHEAD = 12;
	let box: HTMLDivElement;
	let height = $state(24);
	let from = $state(0);
	let to = $state(AHEAD * 4);

	function look() {
		if (!box?.clientWidth) return;
		height = parseFloat(getComputedStyle(box).lineHeight);
		const { top } = box.getBoundingClientRect();
		from = Math.max(0, Math.floor(-top / height) - AHEAD);
		to = Math.ceil((window.innerHeight - top) / height) + AHEAD;
	}
	$effect(() => {
		look();
		// in the capture phase, to hear of a list that scrolls inside the page too
		window.addEventListener('scroll', look, { capture: true, passive: true });
		window.addEventListener('resize', look);
		return () => {
			window.removeEventListener('scroll', look, { capture: true });
			window.removeEventListener('resize', look);
		};
	});
	$effect(() => {
		const scroller = rows && box.closest<HTMLElement>('[data-scrolls]');
		if (!scroller || scroller.scrollHeight <= scroller.clientHeight) return;
		if (at < 0) {
			scroller.scrollTop = 0;
			return;
		}
		const own = scroller.getBoundingClientRect();
		const top = box.getBoundingClientRect().top - own.top + at * height;
		if (top < 40 || top > own.height - 40) scroller.scrollTop += top - own.height / 3;
	});
</script>

<div class="rows" bind:this={box} style:height="{rows.length}lh">
	<div style:transform="translateY({from}lh)">
		{#each rows.slice(from, to) as row}{@render children(row)}{/each}
	</div>
</div>

<style>
	.rows {
		overflow: hidden;
	}
</style>
