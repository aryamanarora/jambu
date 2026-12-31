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

	const tabs = [
		{ href: '/entries', label: 'Words' },
		{ href: '/concepts', label: 'Meanings' },
		{ href: '/languages', label: 'Languages' },
		{ href: '/laws', label: 'Sound laws', brief: 'Laws' },
		{ href: '/references', label: 'Sources' }
	];
	const more = [
		{ href: '/reflexes', label: 'All forms' },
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

	onMount(() => (dark = document.documentElement.dataset.theme === 'dark'));
	afterNavigate(() => (open = false));

	const isCurrent = (href: string) => {
		const path = page.url.pathname.slice(base.length);
		return path === href || path.startsWith(href + '/');
	};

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
		<a href="{base}{tab.href}" aria-current={isCurrent(tab.href) ? 'page' : undefined}
			>{#if tab.brief}<span class="full">{tab.label}</span><span class="brief">{tab.brief}</span>{:else}{tab.label}{/if}</a
		>
	{/each}
	<details class="more-menu" bind:open bind:this={menu}>
		<summary class:current={more.some((item) => isCurrent(item.href))}>More</summary>
		<div class="more-panel">
			{#each more as item (item.href)}
				<a class="menu-row" href="{base}{item.href}" aria-current={isCurrent(item.href) ? 'page' : undefined}>{item.label}</a>
			{/each}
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
	.brief {
		display: none;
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
	hr {
		margin: 0.35rem 0.6rem;
		border: 0;
		border-top: 1px solid var(--border);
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
		.full {
			display: none;
		}
		.brief {
			display: inline;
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
