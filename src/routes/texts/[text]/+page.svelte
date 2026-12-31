<script lang="ts">
	import TextView from '$lib/components/TextView.svelte';
	import { yearsText } from '$lib/texts';

	let { data } = $props();
	const { title, author, words, ...text } = $derived(data.text);
	const from = $derived([author && ` by ${author}`, yearsText(text) && ` (${yearsText(text)})`].filter(Boolean).join(''));
</script>

<svelte:head>
	<title>{title} — Jambu</title>
	<meta name="description" content="The {words.toLocaleString('en')} words that dictionaries cite from {title}{from}, with their meanings and origins." />
</svelte:head>

{#key data.text.id}<TextView text={data.text} />{/key}
