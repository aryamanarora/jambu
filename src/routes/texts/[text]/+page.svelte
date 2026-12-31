<script lang="ts">
	import TextView from '$lib/components/TextView.svelte';
	import { yearsText } from '$lib/texts';

	let { data } = $props();
	const { title, author, ...text } = $derived(data.text);
	const name = $derived(author && !title.includes(author) ? `${title} by ${author}` : title);
	const years = $derived(yearsText(text));
</script>

<svelte:head>
	<title>{name} — Jambu</title>
	<meta name="description" content="The words that dictionaries cite from {name}{years && ` (${years})`}, with their meanings and origins." />
</svelte:head>

{#key data.text.id}<TextView text={data.text} />{/key}
