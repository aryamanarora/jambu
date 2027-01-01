<script lang="ts">
	// A page with a list and, beside it, a map that stays in sight. On a phone there is room for one of
	// them.
	import type { Snippet } from 'svelte';

	let {
		search,
		head,
		about,
		children,
		map,
		listed = 'List',
		shows = $bindable('list')
	}: {
		/** the frame with the fields of the search */
		search: Snippet;
		/** the title and how much there is */
		head: Snippet;
		/** what else stands above the list */
		about: Snippet;
		children: Snippet;
		/** without it the list has all the room */
		map?: Snippet;
		/** what the choice between the two calls the list */
		listed?: string;
		/** which of them a phone shows */
		shows?: 'list' | 'map';
	} = $props();
</script>

<div class="page-strip">{@render search()}</div>
<article class:mapped={map && shows === 'map'} class:alone={!map}>
	<div class="list" data-sveltekit-preload-data="tap">
		<header>
			{@render head()}
			{#if map}
				<p class="choice" role="group" aria-label="What is shown">
					<button aria-pressed={shows === 'list'} onclick={() => (shows = 'list')}>{listed}</button>
					<button aria-pressed={shows === 'map'} onclick={() => (shows = 'map')}>Map</button>
				</p>
			{/if}
		</header>
		<div class="about">{@render about()}</div>
		<div class="items">{@render children()}</div>
	</div>
	{#if map}<aside>{@render map()}</aside>{/if}
</article>

<style>
	article {
		display: grid;
		grid-template-columns: minmax(0, 1fr) clamp(380px, var(--map-width, 40vw), 760px);
		align-items: start;
		gap: 0 2.25rem;
		padding: 0 var(--side);
	}
	.alone {
		grid-template-columns: minmax(0, 1fr);
	}
	.list {
		padding-bottom: 4rem;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.9rem;
		padding-top: 0.9rem;
	}
	.about {
		padding-bottom: 0.4rem;
	}
	.list :global(:is(h1, .about p, header p)) {
		margin: 0;
	}
	.choice {
		display: none;
		margin-left: auto;
	}
	button {
		margin-right: 0.9rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--muted);
		font: inherit;
		line-height: 36px;
	}
	[aria-pressed='true'] {
		color: var(--accent);
	}
	aside {
		position: sticky;
		top: calc(var(--bar) + var(--strip));
		display: flex;
		flex-direction: column;
		height: calc(100dvh - var(--bar) - var(--strip));
		padding-top: 1.1rem;
	}
	@media (max-width: 960px) {
		article {
			display: block;
		}
		header .choice {
			display: block;
		}
		/* below the title, which the choice stands beside */
		header > :global(p:not(.choice)) {
			flex-basis: 100%;
			order: 1;
		}
		aside,
		.mapped :is(.items, .about) {
			display: none;
		}
		.mapped .list {
			padding: 0;
		}
		.mapped aside {
			position: static;
			display: flex;
			height: auto;
			padding-top: 0;
		}
	}
</style>
