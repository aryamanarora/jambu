<script lang="ts">
	import Meaning from '$lib/components/Meaning.svelte';

	let { data } = $props();
</script>

<svelte:head>
	<title>Meanings — Jambu</title>
	<meta
		name="description"
		content="Maps of the words for more than 3,000 meanings in the languages of South Asia, coloured by the older words that they come from."
	/>
</svelte:head>

<Meaning data={data.meaning} />
