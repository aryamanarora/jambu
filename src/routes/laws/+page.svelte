<script lang="ts">
	// The lab of sound laws, for every family whose laws are in the data. The address names the
	// language and the law that is open, and going back leads to the same place in the lists.
	import { browser } from '$app/environment';
	import { replaceState } from '$app/navigation';
	import { base } from '$app/paths';
	import { page } from '$app/state';
	import SoundLaws from '$lib/components/laws/SoundLaws.svelte';
	import type { Snapshot } from '$lib/laws/labState.svelte';
	import { lawHref, sources } from '$lib/laws/site';
	import { languageOf } from '$lib/laws/testWords';

	const from = new Intl.ListFormat('en-GB').format(sources.map((s) => s.from));
	const asked = (name: string) => (browser ? (page.url.searchParams.get(name) ?? '') : '');
	const languages = sources.flatMap((s) => s.languages.map((l) => l.id));
	const many = new Set(sources.flatMap((s) => s.languages.map(languageOf))).size;
	const lang = languages.includes(asked('lang')) ? asked('lang') : 'H';
	const law = asked('law');
	let before = $state.raw<Partial<Snapshot> | undefined>(law ? { view: 'laws', open: law } : undefined);

	let take: (() => Snapshot) | undefined;
	let visit = $state(0);
	export const snapshot = {
		capture: () => take?.(),
		restore(was?: Snapshot) {
			if (!was?.lang) return;
			before = was;
			visit++;
		}
	};
	let place = lawHref(lang, law);
	function onplace(lang: string, law: string) {
		const next = lawHref(lang, law);
		if (next !== place) replaceState((place = next), page.state);
	}
</script>

<svelte:head>
	<title>Sound laws — Jambu</title>
	<meta
		name="description"
		content="Sound laws that run on every word of Jambu, from {from} to {many} later languages, with every exception listed. Change a law or write one and see what it does."
	/>
</svelte:head>

{#key visit}
	<SoundLaws {sources} lang={before?.lang ?? lang} {before} hold={(how) => (take = how)} {onplace} />
{/key}

<p class="muted">
	The laws and the reasons for exceptions are files in <a href="https://github.com/moli-mandala/data/tree/main/sound_laws">Jambu’s data</a>. A
	<a href="{base}/correspondences">table of sound correspondences</a> counts, without any laws, which sounds of two languages stand for each other.
</p>
