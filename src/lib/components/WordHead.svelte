<script lang="ts">
	// The head of a word's page: the word, sound by sound, what it means and where it comes from.
	import { base } from '$app/paths';
	import { devanagari } from '$lib/devanagari';
	import { cutWord } from '$lib/family';
	import type { FamilyView } from '$lib/familyView.svelte';
	import type { AlignSeg, AlternateEtymon, AncestorRef } from '$lib/query';
	import { entryNumber, relationLabel, safe, striptags } from '$lib/render';
	import type { TextDates } from '$lib/types';
	import type { PageEntry, PageWord } from '$lib/wordPage';
	import Alignment from './Alignment.svelte';
	import EarliestText from './EarliestText.svelte';
	import FormWord from './FormWord.svelte';
	import Tags from './Tags.svelte';

	let {
		entry,
		view,
		ancestry,
		alternates,
		variants,
		changes,
		cited
	}: {
		entry: PageEntry;
		view: FamilyView | null;
		/** what it comes from, the nearest first */
		ancestry: AncestorRef[][];
		/** other origins that somebody has proposed */
		alternates: AlternateEtymon[];
		variants: PageWord[];
		/** its own sounds beside those of the word that it comes from */
		changes: AlignSeg[];
		/** the texts that dictionaries cite it from, the earliest first */
		cited?: TextDates;
	} = $props();

	const word = $derived(striptags(entry.word));
	const starred = $derived(/^\*/.test(word));
	/** the word cut into the sounds that its descendants are compared with */
	const letters = $derived.by(() => {
		if (!view?.aligned) return null;
		const { sounds } = view.family;
		const pieces = cutWord(word.replace(/^\*/, ''), sounds.map(({ seg }) => seg.replace(/^\*/, '')));
		return pieces && pieces.map((text, i) => ({ text, idx: sounds[i].idx }));
	});
	const sanskrit = $derived(!starred && /^(Sk|Indo-Aryan)$/.test(entry.language_id) ? devanagari(word) : null);
	const number = $derived(entryNumber(entry.id));
	const label = $derived(relationLabel(entry).replace('Reflex of', 'From'));
	/** a language is named where it is not that of the word before */
	const origins = $derived.by(() => {
		let last = entry.language?.name;
		return ancestry.map((level) =>
			level.map((from, j) => {
				const named = from.lang && from.lang !== last ? `${from.lang} ` : '';
				last = from.lang ?? last;
				return { ...from, before: (j ? ' and ' : '') + named };
			})
		);
	});
	const bare = (gloss: string | null | undefined) => striptags(gloss ?? '').replace(/^[\s'"‘“]+|[\s'"’”]+$/g, '');
	/** each other form once, with what it means if that is something else */
	const others = $derived.by(() => {
		const forms = new Map<string, { variant: PageWord; gloss: string }>();
		for (const variant of variants) {
			const gloss = bare(variant.gloss);
			if (!forms.has(variant.word)) forms.set(variant.word, { variant, gloss: gloss === bare(entry.gloss) ? '' : gloss });
		}
		return [...forms.values()];
	});
	const SHOWN = 6;
	let allOthers = $state(false);
	const listed = $derived(allOthers || others.length <= SHOWN + 2 ? others : others.slice(0, SHOWN));
	/** the other texts, or all of them if none has a date */
	const texts = $derived(cited?.texts.slice(cited.texts[0].to === null ? 0 : 1) ?? []);
	let allTexts = $state(false);
	const listedTexts = $derived(allTexts || texts.length <= 5 ? texts : texts.slice(0, 3));
	// the stored numbers leave out the loans
	const languages = $derived(view ? view.languages.length : (entry.lang_count ?? 0));
	const words = $derived(view ? view.family.words.length : (entry.reflex_count ?? 0));
</script>

<div class="map-head">
	<h1 class="headword">
		{#if letters}{#if starred}*{/if}{#each letters as { text, idx } (idx)}{#if text}<button
						aria-pressed={view?.by === 'sound' && view.sound === idx}
						title="What became of this sound"
						onclick={() => view?.press(idx)}>{text}</button
					>{/if}{/each}{#if entry.ocr}<FormWord word="" ocr />{/if}{:else if !word}<span class="none">No headword</span>{:else}<FormWord word={entry.word} ocr={entry.ocr} />{/if}{#if entry.native || sanskrit}<span class="script" lang={sanskrit ? 'sa' : undefined}
				>{entry.native || sanskrit}</span
			>{/if}
	</h1>
	{#if languages}
		<p class="facts">{languages} {languages === 1 ? 'language' : 'languages'}, {words.toLocaleString('en')} {words === 1 ? 'word' : 'words'}</p>
	{/if}
	<div class="definition">
		{#if entry.gloss}<p class="gloss">‘{@html safe(entry.gloss)}’</p>{/if}
		<p>
			{#if entry.language}<a class="language" href="{base}/languages/{entry.language.id}">{entry.language.name}</a>{/if}{#if number}{' '}<span class="id-tag"
					>[{number}]</span
				>{/if}
			{#if entry.phonemic}<span class="phon">/{entry.phonemic}/</span>{/if}
			{#if entry.tags}<Tags tags={entry.tags} />{/if}
		</p>
		{#if origins.length || alternates.length}
			<p>
				{#each origins as level, i (i)}{i ? ', from ' : `${label} `}{#each level as from (from.id)}{from.before}<a
							class="eref"
							data-eref={from.id}
							href="{base}/entries/{from.id}"><FormWord word={from.word || from.id} ocr={from.ocr} /></a
						>{/each}{/each}{#if alternates.length}{origins.length ? '. ' : ''}Also proposed:
					{#each alternates as other, i (other.id + i)}{i ? ', ' : ''}from {other.lang ?? ''}
						<a class="eref" data-eref={other.id} href="{base}/entries/{other.id}"><FormWord word={other.word || other.id} /></a
						>{#if other.note?.startsWith('review:')}{' '}<span title="Sorted automatically, and not checked yet">(?)</span>{/if}{/each}{/if}
			</p>
		{/if}
		{#if others.length}
			<p>
				Also
				{#each listed as { variant, gloss }, i (variant.id)}{i ? ', ' : ''}<a class="eref" data-eref={variant.id} href="{base}/entries/{variant.id}"
						><FormWord word={variant.word} references={variant.references} /></a
					>{#if gloss}{' '}‘{gloss}’{/if}{/each}
				{#if listed.length < others.length}<button class="more" onclick={() => (allOthers = true)}>and {others.length - listed.length} more</button>{/if}
			</p>
		{/if}
		{#if cited}
			<p>
				{#if cited.texts[0].to === null}Cited from{' '}{:else}Earliest text cited: <EarliestText dates={cited} />{texts.length ? ', then ' : ''}{/if}{#each listedTexts as text, i (text.id)}{i
						? ', '
						: ''}<a href="{base}/texts/{text.id}" title={text.author || undefined}>{text.title}</a>{/each}
				{#if listedTexts.length < texts.length}<button class="more" onclick={() => (allTexts = true)}>and {texts.length - listedTexts.length} more</button>{/if}
			</p>
		{/if}
		{#if changes.length}<Alignment segs={changes} />{/if}
	</div>
</div>

<style>
	.headword {
		font-size: 2.9rem;
		line-height: 1.25;
		letter-spacing: 0;
		overflow-wrap: anywhere;
	}
	.headword button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		cursor: pointer;
	}
	.headword button:hover,
	.headword button[aria-pressed='true'] {
		color: var(--accent);
	}
	.headword :global(.ocr-badge) {
		font-size: 1rem;
	}
	.none {
		color: var(--muted);
		font-family: var(--font-text);
		font-size: 1.6rem;
	}
	.more {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	.script {
		margin-left: 1rem;
		color: var(--muted);
		font-size: 1.6rem;
	}
	.definition {
		max-width: 60rem;
	}
	.definition p {
		margin: 0;
	}
	.definition .gloss {
		color: var(--ink);
		font-size: 1.2rem;
		line-height: 1.45;
	}
	.definition a[href*='/texts/'] {
		color: inherit;
	}
	.definition a[href*='/texts/']:hover {
		color: var(--accent);
	}
	.language {
		color: var(--muted);
	}
	.language:hover {
		color: var(--accent);
	}
	/* the tags run on behind the language like the words of a line */
	.map-head :global(.tags) {
		display: inline;
	}
	.map-head :global(.tag) {
		display: inline-block;
		margin-right: 0.6em;
	}
	@media (max-width: 760px) {
		.headword {
			font-size: 2.4rem;
		}
	}
</style>
