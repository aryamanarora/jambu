<script lang="ts">
	// The short name of a source on one line. Without enough room the author is cut, and the year stays.
	let { name }: { name: string } = $props();
	const [author, year] = $derived(/ \d{4}$/.test(name) ? [name.slice(0, -5), name.slice(-5)] : [name, '']);
</script>

<span class="source-name"><span class="author">{author}</span><span class="year">{year}</span></span>

<style>
	.source-name {
		display: inline-flex;
		max-width: 100%;
		vertical-align: bottom;
	}
	.author {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.year {
		flex: none;
		white-space: pre;
	}
</style>
