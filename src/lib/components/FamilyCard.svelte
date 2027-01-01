<script lang="ts">
	// Words of one language that come from the same older word, with all that Jambu knows about them.
	import { base } from '$app/paths';
	import type { FamilyWord } from '$lib/family';
	import { cognatesetParts, md, safe } from '$lib/render';
	import type { TextDates } from '$lib/types';
	import type { Laws } from '$lib/wordLaws';
	import type { PageLanguage } from '$lib/wordPage';
	import Card from './Card.svelte';
	import EarliestText from './EarliestText.svelte';
	import FormWord from './FormWord.svelte';
	import ReferenceLink from './ReferenceLink.svelte';
	import Tags from './Tags.svelte';

	let {
		words,
		language,
		place,
		laws,
		texts,
		anchor,
		onclose
	}: {
		words: FamilyWord[];
		language: PageLanguage;
		/** the name of a dialect, if they are the words of one */
		place?: string;
		/** how sound laws lead to these words, if they can */
		laws?: Promise<Laws>;
		/** the texts that old words are cited from, by the ids of the words */
		texts?: Map<string, TextDates> | null;
		anchor: HTMLElement;
		onclose: () => void;
	} = $props();

	const KINDS = {
		inherited: '',
		loan: 'a loan',
		alternate: 'most sources give it another origin',
		compound: 'a compound',
		derivative: 'built on the older word'
	};
</script>

<Card label="{language.name}: {words[0].word}" {anchor} {onclose}>
	{#snippet title()}
		<span>
			<a href="{base}/languages/{language.id}">{language.name}</a>{#if place && place !== language.name}<span class="place">, {place}</span>{/if}
		</span>
	{/snippet}
	<ul>
		{#each words as { lemma, kind } (lemma.id)}
			{@const { code, label } = cognatesetParts(lemma.cognateset)}
			<li>
				<a class="lemma" href="{base}/entries/{lemma.id}"><FormWord word={lemma.word} references={lemma.references} ocr={lemma.ocr} /></a>
				{#if lemma.native}<span class="muted">{lemma.native}</span>{/if}
				{#if lemma.phonemic}<span class="phon muted">/{lemma.phonemic}/</span>{/if}
				{#if lemma.gloss}<span>{@html safe(lemma.gloss)}</span>{/if}
				<Tags tags={lemma.tags} />
				{#if lemma.variants?.length}
					<div>
						also {#each lemma.variants as variant, i (variant.id)}{i ? ', ' : ''}<a class="lemma-word" href="{base}/entries/{variant.id}"
								><FormWord word={variant.word} references={variant.references} /></a
							>{/each}
					</div>
				{/if}
				{#await laws then laws}
					{@const tested = laws?.lab?.of(lemma.id) ?? []}
					{#if laws && tested.length}<laws.WordSteps {tested} />{/if}
				{:catch}{/await}
				{#if lemma.notes}<div class="markdown notes">{@html md(lemma.notes)}</div>{/if}
				{#if texts?.get(lemma.id)?.texts[0].to != null}
					<div><span class="muted">Earliest text cited:</span> <EarliestText dates={texts.get(lemma.id)} /></div>
				{/if}
				<div class="muted">
					{#if KINDS[kind]}{KINDS[kind]}.{' '}{/if}{#each lemma.references ?? [] as reference, i (reference.id)}{i ? ', ' : ''}<ReferenceLink
							{reference}
						/>{#if reference.locator}{' '}{reference.locator}{/if}{/each}{#if code}, § <span title={label || undefined}>{code}</span>{/if}
				</div>
				{#if lemma.reflex_sub_count || lemma.sub_count}
					<a href="{base}/entries/{lemma.id}">
						{[
							lemma.reflex_sub_count ? `${lemma.reflex_sub_count} later ${lemma.reflex_sub_count === 1 ? 'word' : 'words'} from it` : '',
							lemma.sub_count ? `borrowed ${lemma.sub_count === 1 ? 'once' : `${lemma.sub_count} times`} by other languages` : ''
						]
							.filter(Boolean)
							.join(', ')}
					</a>
				{/if}
			</li>
		{/each}
	</ul>
</Card>

<style>
	.place {
		font-weight: 400;
	}
	.notes {
		color: var(--muted);
		font-size: 0.95rem;
	}
</style>
