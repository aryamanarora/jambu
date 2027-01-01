<script lang="ts">
	// The page of a text: what is known about it, the texts of about the same time, and the words that
	// dictionaries cite from it.
	import { untrack } from 'svelte';
	import { base } from '$app/paths';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import EarliestText from './EarliestText.svelte';
	import EntryNumber from './EntryNumber.svelte';
	import FieldSearch, { type Field } from './FieldSearch.svelte';
	import FormWord from './FormWord.svelte';
	import Pager from './Pager.svelte';
	import QueryError from './QueryError.svelte';
	import ReferenceLink from './ReferenceLink.svelte';
	import RefList from './RefList.svelte';
	import SortToggle from './SortToggle.svelte';
	import { firstWords, type ListedWord } from '$lib/firstWords';
	import { dialectsOf, grammarOf } from '$lib/grammar';
	import { createListState } from '$lib/listState.svelte';
	import { isUntaggedLoan } from '$lib/loans';
	import { highlightHtml, md, safe } from '$lib/render';
	import { kindOf, yearLabel, yearMarks, yearsText } from '$lib/texts';
	import type { TextPage } from '$lib/types';
	import { buildQuery } from '$lib/urlParams';

	/** The route makes this component anew for every text. */
	let { text }: { text: TextPage } = $props();

	const { id: textId, words: total } = untrack(() => text);
	const begins = async () => ({ rows: await firstWords(`texts/${textId}`), count: total, page: 1 });
	const list = createListState<ListedWord>('reflexes', { textId, withOrigin: true, relaxed: true, begins });
	const count = (n: number, one: string) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;

	// Which columns say something. A dictionary with a word or two does not make a column of sources.
	const languages = $derived(text.languages.length > 1);
	const sources = $derived(text.sources.filter(({ words }) => words >= text.words / 20).length > 1);
	const dated = $derived(text.to !== null);
	const earlier = $derived(!dated || text.firsts < text.words);

	// ── the search, which is part of the address: a link to it can be sent, and going back finds it ──
	const nothing = { form: '', gloss: '', origin: '', origin_lang: '', earliest: '' };
	let search = $state({ ...nothing });
	let wait: ReturnType<typeof setTimeout> | undefined;
	afterNavigate(({ type }) => {
		if (type === 'goto') return; // typing went ahead of the address
		const asked = page.url.searchParams;
		search = Object.fromEntries(Object.keys(nothing).map((key) => [key, asked.get(key) ?? ''])) as typeof nothing;
	});
	function find(values: typeof nothing) {
		const typed = (['form', 'gloss', 'origin'] as const).some((key) => values[key] !== search[key]);
		search = values;
		clearTimeout(wait);
		wait = setTimeout(go, typed ? 250 : 0);
	}
	const go = () =>
		goto(buildQuery(page.url.searchParams, search), { keepFocus: true, noScroll: true, replaceState: true });

	const fields = $derived<(Field & { key: keyof typeof nothing })[]>([
		{ key: 'form', label: 'Word', hint: 'pāni' },
		{ key: 'gloss', label: 'Meaning', hint: 'water' },
		{ key: 'origin', label: 'Old word it comes from', hint: 'pānī́ya', more: true },
		...(languages
			? [
					{
						key: 'origin_lang' as const,
						label: 'Language',
						choices: [{ value: '', text: 'Any' }, ...text.languages.map(({ id, name }) => ({ value: id, text: name }))],
						more: true
					}
				]
			: []),
		...(dated && text.firsts && earlier
			? [
					{
						key: 'earliest' as const,
						label: 'In earlier texts',
						choices: [{ value: '', text: 'Yes or no' }, { value: '1', text: 'No' }],
						more: true
					}
				]
			: [])
	]);

	// ── the texts of about the same time, on an axis that reaches a little beyond this one ──
	const MARGIN = 150;
	let width = $state(400);
	const axis = $derived.by(() => {
		if (text.from === null || text.to === null) return null;
		const [first, last] = [text.from - MARGIN, text.to + MARGIN];
		const others = text.near.flatMap(({ from, to }) => [Math.max(from!, first), Math.min(to!, last)]);
		const [from, to] = [Math.floor(Math.min(...others) / 10) * 10, Math.ceil(Math.max(...others) / 10) * 10];
		const place = (year: number) => Math.min(1, Math.max(0, (year - from) / (to - from)));
		return { place, marks: yearMarks(from, to, width).map((year) => ({ year, at: place(year) })) };
	});
	let words: HTMLElement;

	// the dictionaries with some part of the words are named at once, the others when asked for
	let all = $state(false);
	const named = $derived(text.sources.filter(({ words }, i) => all || !i || (i < 6 && words >= text.words / 100)));
</script>

<div class="page-strip">
	<FieldSearch label="Search the words of this text" {fields} bind:values={() => search, find} />
</div>

<article>
	<header>
		<a class="back" href="{base}/texts#{text.id}">‹ All texts</a>
		<h1>{text.title}</h1>
	</header>

	<div class="known">
		<dl>
			{#if text.author && !text.title.includes(text.author)}<div><dt>Author</dt><dd>{text.author}</dd></div>{/if}
			<div>
				<dt>Written</dt>
				<dd>
					{yearsText(text) || 'date not known'}{#if text.datedBy.length}<span class="muted"
							>{', after '}{#each text.datedBy as { reference, id, pages }, i}{i ? '; ' : ''}{#if reference}<ReferenceLink
										{reference}
									/>{:else}{id}{/if}{#if pages}{`: ${pages.replaceAll('_', ' ')}`}{/if}{/each}</span
						>{/if}
				</dd>
			</div>
			{#if text.language}
				<div><dt>Language</dt><dd><a href="{base}/languages/{text.language.id}">{text.language.name}</a></dd></div>
			{/if}
			{#if kindOf(text)}<div><dt>Kind</dt><dd>{kindOf(text)}</dd></div>{/if}
			{#if languages}
				<div>
					<dt>Words</dt>
					<dd>{text.languages.map(({ name, words }) => `${words.toLocaleString('en')} ${name}`).join(', ')}</dd>
				</div>
			{/if}
			<div>
				<dt>Cited by</dt>
				<dd>
					{#each named as { reference, words }, i (reference.id)}{i ? ', ' : ''}<ReferenceLink {reference} />{#if text.sources.length > 1}<span
								class="muted">{` (${words.toLocaleString('en')})`}</span
							>{/if}{/each}{#if named.length < text.sources.length}, <button onclick={() => (all = true)}
							>{text.sources.length - named.length} more</button
						>{/if}
				</dd>
			</div>
			{#if text.note}<div><dt>Note</dt><dd class="note">{text.note}</dd></div>{/if}
		</dl>
		{#if axis && text.near.length > 1}
			<section class="near">
				<h2>Texts of about the same time</h2>
				<div class="marks">
					<div bind:clientWidth={width}>
						{#each axis.marks as { year, at } (year)}<span style:left="{at * 100}%">{yearLabel(year)}</span>{/each}
					</div>
				</div>
				{#each text.near as other (other.id)}
					{@const [start, end] = [axis.place(other.from!), axis.place(other.to!)]}
					<a href="{base}/texts/{other.id}" aria-current={other.id === text.id ? 'page' : undefined}>
						<span class="name">{other.title} <span class="muted">{other.language}</span></span>
						<span class="track">
							<i class:dot={other.to! - other.from! < 3} style:left="{start * 100}%" style:width="{(end - start) * 100}%"></i>
						</span>
					</a>
				{/each}
			</section>
		{/if}
	</div>

	{#snippet head(label: string, key: string)}
		<span>{label}<SortToggle {label} sortKey={key} activeSort={list.params.sort} onSort={list.setSort} /></span>
	{/snippet}

	<div class="words" class:loading={list.loading} bind:this={words}>
		<p class="found muted" aria-live="polite">
			{#if list.result && list.result.count < text.words}{list.result.count.toLocaleString('en')} of {count(text.words, 'word')}{:else}{count(
					text.words,
					'word'
				)}{#if dated && earlier}, {text.firsts
						? `${text.firsts.toLocaleString('en')} of them in no earlier text`
						: text.words > 1
							? 'all of them also in earlier texts'
							: 'also in an earlier text'}{/if}{/if}
		</p>
		{#if list.error}<QueryError error={list.error} />{/if}
		<table>
			<colgroup>
				<col class="word" /><col />
				<col class="origin" />
				{#if earlier}<col class="earlier" />{/if}
				{#if languages}<col class="language" />{/if}
				{#if sources}<col class="source" />{/if}
			</colgroup>
			<thead>
				<tr>
					<th>{@render head('Word', 'word')}</th>
					<th>{@render head('Meaning', 'gloss')}</th>
					<th>{@render head('Origin', 'origin')}</th>
					{#if earlier}<th>{dated ? 'In earlier texts' : 'In other texts'}</th>{/if}
					{#if languages}<th>{@render head('Language', 'lang')}</th>{/if}
					{#if sources}<th>Source</th>{/if}
				</tr>
			</thead>
			<tbody>
				{#each list.result?.rows ?? [] as r (r.id)}
					{@const params = list.params}
					<tr>
						<td class="w">
							<a href="{base}/entries/{r.id}"><FormWord word={r.word} references={r.references} highlight={params.form} relaxed /></a>
							{#if r.native}<span class="muted">{r.native}</span>{/if}
						</td>
						<td>
							{#each grammarOf(r.tags) as { short, full }}<abbr title={full}>{short}</abbr>{' '}{/each}
							{#if r.gloss}‘{@html highlightHtml(safe(r.gloss), params.gloss, true)}’{/if}
							<span class="muted">{dialectsOf(r.tags).join(', ')}</span>
							{#if r.notes}<div class="notes muted">{@html md(r.notes)}</div>{/if}
						</td>
						<td class="from">
							{#if r.origin_lemma}
								{@const { id, word, ocr, language } = r.origin_lemma}
								{#if language}<span class="muted">{language.name}</span>{/if}
								<a href="{base}/entries/{id}"><FormWord {word} {ocr} highlight={params.origin} relaxed /> <EntryNumber {id} /></a>
								{#if isUntaggedLoan(r)}<span class="muted">borrowed</span>{/if}
							{:else if r.reflex_count}
								<span class="muted">{count(r.reflex_count, 'later word')} in {count(r.lang_count ?? 0, 'language')}</span>
							{/if}
						</td>
						{#if earlier}<td class="also"><EarliestText dates={r.dates} before={text} /></td>{/if}
						{#if languages}<td class="tongue muted">{r.language?.name}</td>{/if}
						{#if sources}<td><RefList references={r.references} /></td>{/if}
					</tr>
				{/each}
			</tbody>
		</table>
		{#if !list.result && !list.error}<p class="muted" aria-busy="true">Fetching the words…</p>{/if}
		{#if list.result}
			{#if !list.result.count}<p class="muted">No such word in this text.</p>{/if}
			<Pager
				count={list.result.count}
				page={list.result.page}
				onpage={(n) => {
					list.setPage(n);
					words.scrollIntoView();
				}}
			/>
		{/if}
	</div>
</article>

<style>
	article {
		padding-bottom: 2rem;
	}
	header {
		padding: 0.9rem var(--side) 0;
	}
	.back {
		color: var(--muted);
	}
	h1 {
		margin: 0;
	}
	.known {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 1.2rem 3rem;
		padding: 0.5rem var(--side) 0;
	}
	dl {
		margin: 0;
	}
	dl > div {
		display: grid;
		grid-template-columns: 4.8rem minmax(0, 1fr);
		gap: 0.8rem;
		line-height: 24px;
	}
	dt {
		color: var(--muted);
	}
	dd {
		margin: 0;
		font-variant-numeric: lining-nums;
	}
	dd button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	.note::first-letter {
		text-transform: uppercase;
	}

	/* the texts of about the same time */
	.near h2 {
		margin: 0;
		color: var(--accent);
		font-size: 1rem;
		font-weight: 400;
		line-height: 24px;
	}
	.near a,
	.marks {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 1.5rem;
		color: var(--ink);
		line-height: 23px;
		text-decoration: none;
	}
	/* leaves room for half of the last year */
	.marks > div,
	.track {
		margin-right: 1.8rem;
	}
	.marks > div {
		position: relative;
		grid-column: 2;
		height: 23px;
		color: var(--muted);
		font-variant-numeric: lining-nums;
	}
	.marks span {
		position: absolute;
		transform: translateX(-50%);
		white-space: nowrap;
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.track {
		position: relative;
	}
	i {
		position: absolute;
		top: 11px;
		min-width: 5px;
		height: 2px;
		background: var(--faint);
	}
	i.dot {
		top: 9px;
		width: 6px !important;
		height: 6px;
		border-radius: 50%;
		transform: translateX(-3px);
	}
	.near a:hover,
	.near [aria-current],
	.near a:hover .muted,
	.near [aria-current] .muted {
		color: var(--accent);
	}
	.near a:hover i,
	.near [aria-current] i {
		background: var(--accent);
	}

	/* the words */
	.words {
		padding: 1.2rem var(--side) 0;
		scroll-margin-top: calc(var(--bar) + var(--strip) - 1rem);
	}
	.words.loading tbody {
		opacity: 0.5;
	}
	.found {
		margin: 0;
	}
	table {
		width: 100%;
		border-spacing: 0;
		table-layout: fixed;
		line-height: 22px;
	}
	.word {
		width: 15%;
	}
	.origin {
		width: 20%;
	}
	.language {
		width: 11%;
	}
	.earlier {
		width: 20%;
	}
	.source {
		width: 14%;
	}
	table:not(:has(.language)) .source {
		width: 18%;
	}
	th,
	td {
		padding: 2px 1.2rem 2px 0;
		font-weight: 400;
		text-align: left;
		vertical-align: baseline;
		overflow-wrap: break-word;
	}
	:is(th, td):last-child {
		padding-right: 0;
	}
	th {
		position: sticky;
		top: calc(var(--bar) + var(--strip));
		z-index: 2;
		height: 34px;
		border-bottom: 1px solid var(--rule);
		background: var(--paper);
		color: var(--muted);
	}
	th > span {
		display: inline-flex;
		align-items: center;
	}
	td {
		border-bottom: 1px solid var(--border);
	}
	.w a {
		margin-right: 0.35rem;
		font-size: 1.06rem;
	}
	/* the taller letters of Charis do not move the lines apart */
	td :global(.word-text) {
		line-height: 1;
	}
	/* the name of a source breaks like other text, with its comma behind it */
	td :global(:is(.reference, .reference-link)) {
		display: inline;
		white-space: normal;
	}
	/* the hint beside a word opens towards the middle of the page */
	.w :global(.ocr-badge::after) {
		left: 0;
		transform: none;
	}
	abbr {
		color: var(--muted);
		text-decoration: none;
	}
	/* a paragraph in the data, but here the end of the line */
	.notes,
	.notes :global(p) {
		display: inline;
	}
	.notes {
		margin-left: 0.35rem;
	}

	@media (min-width: 901px) {
		td:nth-child(n + 3) :global(.ocr-badge::after) {
			right: 0;
			left: auto;
			transform: none;
		}
	}
	@media (max-width: 900px) {
		.known {
			grid-template-columns: minmax(0, 1fr);
		}
		/* each line of time below its text */
		.near a,
		.marks {
			display: block;
		}
		.marks > div,
		.track {
			margin-inline: 1.7rem 1.2rem; /* room for half of a year’s name at either end */
		}
		.name,
		.track {
			display: block;
		}
		.track {
			height: 10px;
		}
		i {
			top: 3px;
		}
		i.dot {
			top: 1px;
		}

		/* a word is a paragraph, as in a printed dictionary, and where it comes from is its last line */
		table,
		tbody,
		tr {
			display: block;
		}
		thead {
			display: none;
		}
		tbody {
			border-top: 1px solid var(--rule);
		}
		tr {
			padding: 6px 0;
			border-bottom: 1px solid var(--border);
			line-height: 23px;
		}
		td {
			display: inline;
			padding: 0;
			border: 0;
		}
		.from,
		.also {
			display: block;
		}
		.also:has(:global(a))::before {
			content: 'also in ';
			color: var(--muted);
		}
		.tongue:not(:last-child)::after {
			content: ', ';
		}
	}
</style>
