<script lang="ts">
	// The pages of Jambu on one line and a menu with the rest. It stands in the top line of every
	// page, and on the front page below the search field.
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import { dev } from '$app/environment';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import DbStatusMenu from './DbStatusMenu.svelte';
	import Favorites from './Favorites.svelte';

	/** `wide` ones stand in the More menu instead where the line is too short for them all; `brief` is the name on a phone. */
	const tabs = [
		{ href: '/entries', label: 'Words' },
		{ href: '/concepts', label: 'Meanings' },
		{ href: '/changes', label: 'Changes', wide: true },
		{ href: '/languages', label: 'Languages' },
		{ href: '/laws', label: 'Sound laws', brief: 'Laws' },
		{ href: '/texts', label: 'Texts', wide: true },
		{ href: '/references', label: 'Sources' }
	];
	const more = [
		{ href: '/reflexes', label: 'All words' },
		{ href: '/isoglosses', label: 'Isoglosses' },
		{ href: '/transcription', label: 'Transcription' },
		{ href: '/blogs', label: 'Blog' },
		{ href: '/about', label: 'About Jambu' }
	];
	const workshop = [
		{ href: '/dev/etymologies', label: 'Etymology lab' },
		{ href: '/dev/ocr', label: 'OCR lab' }
	];

	let menu: HTMLDetailsElement;
	let open = $state(false);
	let dark = $state(false);
	/**
	 * The page's scripts run. Before that the menu stays empty, because its rows would stand in all
	 * 60,000 pages. Only the front page holds its links, so that search engines find them.
	 */
	let running = $state(false);

	onMount(() => {
		dark = document.documentElement.dataset.theme === 'dark';
		running = true;
	});
	afterNavigate(() => (open = false));

	// by the route, because `base` is another path while the finished pages are written
	const isCurrent = (href: string) => page.route.id === href || !!page.route.id?.startsWith(href + '/');

	function switchTheme() {
		dark = !dark;
		document.documentElement.dataset.theme = dark ? 'dark' : '';
		try {
			localStorage.setItem('jambu-theme', dark ? 'dark' : 'light');
		} catch {
			/* a private window keeps no settings */
		}
	}
</script>

<svelte:window
	onpointerdown={(event) => {
		if (open && !menu.contains(event.target as Node)) open = false;
	}}
	onkeydown={(event) => {
		if (open && event.key === 'Escape') {
			open = false;
			menu.querySelector('summary')?.focus();
		}
	}}
/>

<nav aria-label="Pages">
	{#each tabs as tab (tab.href)}
		<a href="{base}{tab.href}" class:wide={tab.wide} data-brief={tab.brief} aria-current={isCurrent(tab.href) ? 'page' : undefined}>{tab.label}</a>
	{/each}
	<details class="more-menu" bind:open bind:this={menu}>
		<summary class:current={more.some((item) => isCurrent(item.href))} class:holds={tabs.some((tab) => tab.wide && isCurrent(tab.href))}>
			More
		</summary>
		<div class="more-panel">
			{#if running || page.route.id === '/'}
				{#each tabs.filter((tab) => tab.wide) as tab (tab.href)}
					<a class="menu-row short" href="{base}{tab.href}" aria-current={isCurrent(tab.href) ? 'page' : undefined}>{tab.label}</a>
				{/each}
				{#each more as item (item.href)}
					<a class="menu-row" href="{base}{item.href}" aria-current={isCurrent(item.href) ? 'page' : undefined}>{item.label}</a>
				{/each}
				{#if running}
					<hr />
					<Favorites />
					<DbStatusMenu />
					<button class="menu-row" onclick={switchTheme}>Appearance <small>{dark ? 'Dark' : 'White'}</small></button>
					{#if dev}
						<hr />
						{#each workshop as item (item.href)}
							<a class="menu-row" href="{base}{item.href}">{item.label}</a>
						{/each}
					{/if}
				{/if}
			{/if}
		</div>
	</details>
</nav>

<style>
	nav {
		display: flex;
		align-items: baseline;
		gap: 1.3rem;
		white-space: nowrap;
	}
	nav > a,
	summary {
		color: var(--ink);
	}
	nav > a:hover,
	nav > a[aria-current='page'],
	summary:hover,
	summary.current,
	details[open] > summary {
		color: var(--plum-2);
		text-decoration: none;
	}
	details {
		position: relative;
	}
	summary {
		cursor: pointer;
	}
	.more-panel {
		position: absolute;
		top: calc(100% + 0.7rem);
		left: -0.9rem;
		z-index: 1100;
		width: 17rem;
		max-width: calc(100vw - 2 * var(--side));
		padding: 0.35rem;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--shadow-md);
		text-align: left;
		white-space: normal;
	}
	.more-panel:empty {
		display: none;
	}
	hr {
		margin: 0.35rem 0.6rem;
		border: 0;
		border-top: 1px solid var(--border);
	}
	@media (min-width: 961px) {
		.short {
			display: none;
		}
	}
	@media (max-width: 960px) {
		.wide {
			display: none;
		}
		summary.holds {
			color: var(--plum-2);
		}
	}
	@media (max-width: 760px) {
		nav {
			justify-content: space-between;
			gap: 0;
			font-size: min(1rem, 3.75vw);
		}
		nav > a,
		summary {
			line-height: 2.7;
		}
		/* a phone has no room for the whole name of every page */
		nav > a[data-brief] {
			font-size: 0;
		}
		nav > a[data-brief]::before {
			content: attr(data-brief);
			content: attr(data-brief) / '';
			font-size: min(1rem, 3.75vw);
		}
		.more-panel {
			top: 100%;
			left: auto;
			right: 0;
		}
		.more-panel :global(.menu-row) {
			min-height: 42px;
			font-size: 1rem;
		}
	}
</style>
