<script lang="ts">
	import Meaning from '$lib/components/Meaning.svelte';
	import { meaningName } from '$lib/meaning';

	let { data } = $props();
	const name = $derived(meaningName(data.meaning.name));
</script>

<svelte:head>
	<title>Words for ‘{name}’ — Jambu</title>
	<meta name="description" content="Map of the words for ‘{name}’ in the languages of South Asia, and where they come from." />
</svelte:head>

<Meaning data={data.meaning} />
