<script lang="ts">
	// The sound laws that lead to the words of a language, or from them to those of its descendants. They can
	// be changed and run right on its page.
	import { onDestroy } from 'svelte';
	import { base } from '$app/paths';
	import type { LanguageView } from '$lib/languageView.svelte';
	import QueryError from './QueryError.svelte';

	let {
		view,
		laws
	}: {
		view: LanguageView;
		/** the language at which the page of all sound laws opens */
		laws: string;
	} = $props();

	// nobody else has to wait for the laws and what runs them
	const lab = Promise.all([import('$lib/laws/site'), import('./laws/SoundLaws.svelte')]);
	onDestroy(() => (view.lab = null));
</script>

{#await lab}
	<p class="muted" aria-busy="true">Fetching the sound laws…</p>
{:then [{ lawsAbout }, { default: SoundLaws }]}
	{@const families = lawsAbout(view.page.language.id)}
	{@const before = view.labBefore}
	{#key before}
		<SoundLaws
			sources={families.map(({ source }) => source)}
			only={families.flatMap(({ languages }) => languages)}
			lang={before?.lang ?? laws}
			{before}
			hold={(take) => (view.lab = take)}
		/>
	{/key}
	<p class="muted all"><a href="{base}/laws?lang={encodeURIComponent(laws)}">The sound laws of all languages</a></p>
{:catch error}
	<QueryError {error} />
{/await}

<style>
	p {
		min-height: 60dvh;
		margin: 0;
	}
	.all {
		min-height: 0;
		margin-top: 1.4rem;
	}
</style>
