<script lang="ts">
	// What became of every sound of the old language, in how many languages. Each place of a sound leads
	// to its map.
	import { LOST, type IsoglossView } from '$lib/isoglossView.svelte';
	import { mainOutcomes, placedName, readPlaced, type Outcome, type Sound } from '$lib/language';
	import SoundGrid from './SoundGrid.svelte';

	let { view }: { view: IsoglossView } = $props();

	const sounds = $derived.by((): Sound[] => {
		const all = new Map<string, Sound>();
		for (const feature of view.features) {
			const { sound: name, at } = readPlaced(feature.name);
			const outcomes = view.groupsOf(feature).map(({ outcome, languages }): Outcome => ({ to: feature.outcomes[outcome].word, count: languages.length, words: [] }));
			const place = { total: outcomes.reduce((sum, { count }) => sum + count, 0), outcomes };
			const sound = all.get(name) ?? all.set(name, { name, places: [null, null, null] }).get(name)!;
			if (mainOutcomes(place).length) sound.places[at] = place;
		}
		const most = ({ places }: Sound) => Math.max(...places.map((place) => place?.total ?? 0));
		return [...all.values()].filter(({ places }) => places.some(Boolean)).sort((a, b) => most(b) - most(a));
	});
</script>

<section class="map-below" id="sounds">
	<header>
		<h2>What {view.old.name} sounds became</h2>
		<p class="muted">
			In how many of the languages on the map it is usual, at the start, in the middle and at the end of old words. Purple: the sound has
			changed in most. Choose one for its map, or a letter for its words in every language.
		</p>
	</header>
	<SoundGrid {sounds} old={view.old.id} bind:all={view.everySound}>
		{#snippet outcomes(sound, at)}
			{@const name = placedName(sound.name, at)}
			{#each mainOutcomes(sound.places[at]!) as { to, count }, rank (to)}
				<a
					class="outcome"
					class:changed={!rank && to !== sound.name}
					aria-label="{name} became {to || 'nothing'} in {count} languages"
					aria-current={view.search.sound === name}
					href={view.link({ sound: name })}><span class="word-text">{to || LOST}</span><span class="n">{count}</span></a
				>
			{/each}
		{/snippet}
	</SoundGrid>
</section>

<style>
	a:hover {
		text-decoration: none;
	}
	a[aria-current='true'] {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
</style>
