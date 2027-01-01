<script lang="ts">
	// Words with all that a list can say about them: a line for each, in which the parts of the entries
	// stand below each other. The words of one origin can stand together below it, as in an etymological
	// dictionary.
	import { base } from '$app/paths';
	import { dialectsOf, grammarOf } from '$lib/grammar';
	import { isLoanTag } from '$lib/loans';
	import { highlightHtml, md, safe } from '$lib/render';
	import type { ListedWord } from '$lib/firstWords';
	import type { WordSearch } from '$lib/wordSearch';
	import EntryNumber from './EntryNumber.svelte';
	import FormWord from './FormWord.svelte';
	import RefList from './RefList.svelte';

	let {
		words,
		families,
		search,
		of,
		alike = false
	}: {
		words: ListedWord[];
		/** below the old word that they come from */
		families: boolean;
		/** what is typed, to be marked in the words */
		search: WordSearch;
		/** the source that all of them are from; it is not named then, but where in it a word stands is.
		 *  That it was read from a scan by computer is said once at the top of its page. */
		of?: string;
		/** all of them are from one language, which is not named then */
		alike?: boolean;
	} = $props();

	const count = (n: number, one: string) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;
	const descendants = ({ reflex_count = 0, lang_count = 0 }: Pick<ListedWord, 'reflex_count' | 'lang_count'>) =>
		`${count(reflex_count, 'word')} in ${count(lang_count, 'language')}`;
	/** Is this only another form of a word that comes from nothing? */
	const adrift = ({ relation, origin_lemma }: ListedWord) => relation === 'variant' && origin_lemma?.relation === 'unlinked';
	/** the old word that a word comes from, or that it is itself */
	const oldWord = (word: ListedWord) => (adrift(word) ? null : (word.origin_lemma ?? (word.relation ? null : word)));
	const listed = $derived(new Set(words.map(({ id }) => id)));
	const isLoan = (word: ListedWord) => word.relation === 'borrowed' || (word.tags ?? '').split(/\s+/).some(isLoanTag);
	const placeIn = (word: ListedWord) => word.references?.find(({ id }) => id === of)?.locator;
	const source = $derived(of === undefined ? 'Source' : words.some(placeIn) ? 'Page or number' : '');
	const columns = $derived((alike ? 2 : 3) + (families ? 0 : 1) + (source ? 1 : 0));
	const typed = $derived({ word: search.word || search.any, meaning: search.meaning || search.any });
</script>

<table class:alike>
	<colgroup>
		{#if !alike}<col class="language" />{/if}
		<col class="word" /><col />
		{#if !families}<col class="from" />{/if}
		{#if source}<col class={of === undefined ? 'source' : 'place'} />{/if}
	</colgroup>
	<thead class="visually-hidden">
		<tr>
			{#if !alike}<th>Language</th>{/if}
			<th>Word</th><th>Meaning</th>
			{#if !families}<th>Comes from</th>{/if}
			{#if source}<th>{source}</th>{/if}
		</tr>
	</thead>
	<tbody>
		{#each words as word, i (word.id)}
			{@const old = oldWord(word)}
			{#if families && (!i || old?.id !== oldWord(words[i - 1])?.id)}
				<tr class="family">
					<th colspan={columns}>
						{#if old}
							<a href="{base}/entries/{old.id}"><FormWord word={old.word || '…'} ocr={!of && old.ocr} highlight={search.from} relaxed /></a>
							{#if old.gloss}‘{@html highlightHtml(safe(old.gloss), old === word ? typed.meaning : '', true)}’{/if}
							<span class="muted">{old.language?.name}</span>
							<EntryNumber id={old.id} />
							{#if old.reflex_count}<span class="size muted">{descendants(old)}</span>{/if}
						{:else}
							<span class="muted">Not linked to an older word</span>
						{/if}
					</th>
				</tr>
			{/if}
			{#if !families || old !== word}
				<tr>
					{#if !alike}<td class="language">{word.language?.name}</td>{/if}
					<td class="word">
						{#if isLoan(word)}<span class="mark" title="a loan">←</span>{/if}{#if word.built}<span class="mark" title="built from other words">+</span
							>{/if}<a href="{base}/entries/{word.id}"
							><FormWord word={word.word || '…'} references={of ? [] : word.references} highlight={typed.word} relaxed /></a
						>
						{#if word.native}<span class="muted">{word.native}</span>{/if}
						{#if families && adrift(word) && !listed.has(word.origin_lemma!.id)}
							<span class="muted">for</span> <a href="{base}/entries/{word.origin_lemma!.id}"><FormWord word={word.origin_lemma!.word || '…'} /></a>
						{/if}
					</td>
					<td class="meaning">
						<div>
							{#each grammarOf(word.tags) as { short, full }}<abbr title={full}>{short}</abbr>{' '}{/each}
							{#if word.gloss}‘{@html highlightHtml(safe(word.gloss), typed.meaning, true)}’{/if}
							{#if dialectsOf(word.tags).length}<span class="muted">{dialectsOf(word.tags).join(', ')}</span>{/if}
							{#if word.notes}<span class="notes muted">{@html highlightHtml(md(word.notes), search.note, true)}</span>{/if}
						</div>
					</td>
					{#if !families}
						<td class="from">
							{#if word.origin_lemma}
								{@const { id, word: form, ocr } = word.origin_lemma}
								<a href="{base}/entries/{id}"><FormWord word={form || '…'} ocr={!of && ocr} highlight={search.from} relaxed /></a> <EntryNumber {id} />
							{:else if word.reflex_count}
								<span class="muted">{descendants(word)}</span>
							{/if}
						</td>
					{/if}
					{#if source}<td class="source">{#if of === undefined}<RefList references={word.references} />{:else}{placeIn(word)}{/if}</td>{/if}
				</tr>
			{/if}
		{/each}
	</tbody>
</table>

<style>
	table {
		width: 100%;
		border-spacing: 0;
		table-layout: fixed;
		line-height: 22px;
	}
	col.language {
		width: 17%;
	}
	col.word {
		width: 20%;
	}
	col:is(.from, .source) {
		width: 18%;
	}
	/* wide enough for “Supplement” in a narrow window too */
	col.place {
		width: max(11%, 5.9rem);
	}
	.alike col:is(.word, .place) {
		width: 22%;
	}
	th,
	td {
		padding: 1px 1.1rem 1px 0;
		border-bottom: 1px solid var(--border);
		font-weight: 400;
		text-align: left;
		vertical-align: baseline;
		overflow-wrap: break-word;
	}
	:is(th, td):last-child {
		padding-right: 0;
	}
	.family th {
		padding-top: 14px;
		border-color: var(--rule);
	}
	.family a {
		margin-right: 0.2rem;
		font-size: 1.2rem;
	}
	.size {
		float: right;
	}
	td.language {
		color: var(--muted);
	}
	.word a {
		margin-right: 0.35rem;
		font-size: 1.06rem;
	}
	.mark {
		margin-right: 0.3rem;
		color: var(--muted);
	}
	/* the taller letters of Charis do not move the lines apart */
	table :global(.word-text) {
		line-height: 1;
	}
	/* a note can go on for pages, which the page of the word has room for */
	.meaning > div {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 4;
		line-clamp: 4;
	}
	abbr {
		color: var(--muted);
		text-decoration: none;
	}
	.notes :global(p) {
		display: inline;
	}
	/* the name of a source breaks like other text, with its comma behind it */
	.source :global(:is(.reference, .reference-link)) {
		display: inline;
		min-width: 0;
		white-space: normal;
	}
	td.source {
		color: var(--muted);
	}
	.source :global(.reference-link) {
		color: inherit;
	}
	/* the hint beside a word opens towards the middle of the page */
	.word :global(.ocr-badge::after) {
		left: 0;
		transform: none;
	}

	/* a word is a paragraph, as in a printed dictionary */
	@media (max-width: 760px) {
		table,
		tbody,
		tr,
		th {
			display: block;
		}
		tr {
			padding: 6px 0;
			border-bottom: 1px solid var(--border);
			line-height: 23px;
		}
		.family {
			padding-top: 16px;
			border-color: var(--rule);
		}
		.size {
			display: block;
			float: none;
		}
		th,
		td,
		.family th {
			padding: 0;
			border: 0;
		}
		td {
			display: inline;
			margin-right: 0.35rem;
		}
		.word a {
			margin: 0;
		}
		.meaning > div {
			display: inline;
		}
	}
</style>
