<script lang="ts">
	// How an old word became the words of several languages: under its headword and, where the data gives it
	// another form beside that, under this one. Takes what DerivationTable takes.
	import type { ComponentProps } from 'svelte';
	import type { Column } from '$lib/laws/derive';
	import { alsoWord, stageOf, type Head } from '$lib/laws/language';
	import { author, inBrackets, quotes } from '$lib/laws/verdict';
	import DerivationTable from './DerivationTable.svelte';

	let { cols, head, from, begin = from, ...more }: ComponentProps<typeof DerivationTable> = $props();

	const own = $derived(cols.filter((c) => !c.also));
	const theirs = $derived(cols.filter((c) => c.also));
	const also = $derived(theirs[0]?.also);
	const other = $derived<Head>(theirs[0]?.words[0].word.head ?? head);
	/** the languages that get a word right */
	const right = (cols: Column[]) => new Set(cols.filter((c) => c.words.some((x) => x.r.ok)).map((c) => c.lang));
	const gained = $derived([...right(theirs)].filter((lang) => !right(own).has(lang)).length);
</script>

{#if own.length}<DerivationTable cols={own} {head} {from} {begin} {...more} />{/if}
{#if also}
	<p class:first={!own.length}>
		From <span class="word-text">{alsoWord(also)}</span>{#if also.about?.change}{' '}({inBrackets(also.about.change)}){/if} the laws give
		{#if gained}the words of {gained} {own.length ? 'more ' : ''}{gained === 1 ? 'language' : 'languages'}.{:else}more words.{/if}
		<span class="muted">{also.about?.attested ? `The form stands in a text or dictionary: ${quotes(also.about.attested)}.` : 'No text has this form.'}{#if also.about}{' '}Suggested by {author(also.about.by)}.{/if}</span>
	</p>
	<DerivationTable cols={theirs} head={other} from={stageOf(also) ?? from} begin={stageOf(also) ?? begin} {...more} />
{/if}

<style>
	p { max-width: 46rem; margin: 1.6rem 0 0.6rem; }
	.first { margin-top: 0; }
</style>
