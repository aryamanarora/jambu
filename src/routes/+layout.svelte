<script lang="ts">
	import '../app.css';
	import { base } from '$app/paths';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import * as env from '$env/static/public';
	import { onMount } from 'svelte';
	import DbBanner from '$lib/components/DbBanner.svelte';
	import EntryPeek from '$lib/components/EntryPeek.svelte';
	import Find from '$lib/components/Find.svelte';
	import SiteNav from '$lib/components/SiteNav.svelte';
	import { loadFavorites } from '$lib/prefs.svelte';
	import { preloadDb } from '$lib/db.svelte';

	let { children } = $props();

	const gaMeasurementId = ((env as Record<string, string>).PUBLIC_GA_MEASUREMENT_ID ?? '').trim();
	const hasGoogleAnalytics = /^G-[A-Z0-9]+$/i.test(gaMeasurementId);
	let trackPageView: (() => void) | undefined;

	afterNavigate(() => trackPageView?.());

	onMount(() => {
		loadFavorites();
		preloadDb(); // start the database thread before the first question

		if (!hasGoogleAnalytics) return;

		const analyticsWindow = window as Window & { dataLayer?: unknown[][] };
		const dataLayer = (analyticsWindow.dataLayer ??= []);
		const gtag = (...args: unknown[]) => dataLayer.push(args);
		gtag('js', new Date());
		gtag('config', gaMeasurementId, { send_page_view: false });

		trackPageView = () => {
			const pathname = window.location.pathname;
			const routePath =
				base && (pathname === base || pathname.startsWith(`${base}/`))
					? pathname.slice(base.length)
					: pathname;
			const analyticsPath = `/jambu${routePath.startsWith('/') ? routePath : `/${routePath}`}`;
			const analyticsLocation = new URL(window.location.href);
			analyticsLocation.pathname = analyticsPath;

			gtag('event', 'page_view', {
				page_location: analyticsLocation.href,
				page_path: analyticsPath,
				page_title: document.title
			});
		};
		trackPageView();

		const script = document.createElement('script');
		script.async = true;
		script.src = `https://www.googletagmanager.com/gtag/js?id=${gaMeasurementId}`;
		document.head.append(script);
	});

	// Pages with a large map or a timeline use the whole width of the window. The isogloss map also
	// keeps to its height: it does not scroll, and has its panels floating above it.
	const WIDE_ROUTES = ['/concepts', '/concepts/[id]', '/changes', '/languages', '/languages/[lang1]', '/languages/[lang1]/[lang2]', '/texts', '/texts/[text]', '/entries', '/entries/[entry]', '/reflexes', '/references', '/references/[ref]'];
	const wide = $derived(WIDE_ROUTES.includes(page.route.id ?? ''));
	const fullBleed = $derived(page.route.id === '/isoglosses');
</script>

<a class="skip-link" href="#main-content">Skip to content</a>
<!-- the front page has the search and the pages in its middle -->
{#if page.route.id !== '/'}
	<header>
		<a class="brand" href="{base}/">Jambu</a>
		<SiteNav />
		<Find />
	</header>
{/if}

<DbBanner />

<main class="content" class:wide class:full-bleed={fullBleed} id="main-content">
	{@render children()}
</main>

<EntryPeek />

<style>
	header {
		position: sticky;
		top: 0;
		z-index: 1000;
		display: flex;
		align-items: baseline;
		gap: 0 1.6rem;
		height: var(--bar);
		padding: 10px var(--side) 0;
		border-bottom: 1px solid var(--border);
		background: var(--paper);
	}
	header :global(.find) {
		margin-left: auto;
	}
	.brand {
		color: var(--ink);
		font-size: 1.5rem;
		font-weight: 600;
		line-height: 30px;
		letter-spacing: -0.005em;
		text-decoration: none;
	}
	@media (max-width: 1000px) {
		header {
			gap: 0 1.1rem;
		}
	}
	/* name and search on the first line, the pages on the second */
	@media (max-width: 760px) {
		header {
			position: static;
			flex-wrap: wrap;
			height: auto;
			padding-top: 8px;
		}
		header :global(nav) {
			order: 1;
			flex-basis: 100%;
		}
	}
</style>
