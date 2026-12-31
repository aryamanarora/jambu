<script lang="ts">
	import ConceptAtlas from '$lib/components/ConceptAtlas.svelte';
	import { unpackConcept } from '$lib/conceptPack';

	let { data } = $props();
	const detail = $derived(unpackConcept(data));
	const concept = $derived(detail.concept);
</script>

<svelte:head>
	<title>Meanings — Jambu</title>
	<meta
		name="description"
		content="Map the etyma expressing a meaning across the languages of South Asia, starting from {concept.name}."
	/>
</svelte:head>

<ConceptAtlas {detail} />
