<script lang="ts">
	// When a post was written and by whom, a human or an AI.
	import { postDate, type BlogPost } from '$lib/blog';

	let { authors, date }: { authors: BlogPost['authors']; date: string } = $props();
	const KIND = { agent: 'AI-written', human: 'Human-written' };
</script>

<p class="muted">
	<time datetime={date}>{postDate(date)}</time>{#each authors as { name, kind } (name)}<span class="author">{name}, {KIND[kind]}</span>{/each}
</p>

<style>
	p {
		margin: 0;
	}
	.author {
		margin-left: 1.1rem;
	}
</style>
