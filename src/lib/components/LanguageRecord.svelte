<script lang="ts">
	// Where the words of a language come from, and who recorded them, where, and in which texts: a line
	// each, which opens to the whole list with the number of words. Every number leads to these words.
	import type { Snippet } from 'svelte';
	import { base } from '$app/paths';
	import { kindName, placeOf, tellsOrigin } from '$lib/language';
	import type { LanguageView } from '$lib/languageView.svelte';
	import { referenceLabel } from '$lib/render';
	import { yearsText } from '$lib/texts';
	import Fold from './Fold.svelte';
	import ReferenceLink from './ReferenceLink.svelte';

	let { view }: { view: LanguageView } = $props();
	const { language, time, kinds, dialects, sources, texts } = $derived(view.page);

	const number = (n: number) => n.toLocaleString('en');
	const words = (n: number) => `${number(n)} ${n === 1 ? 'word' : 'words'}`;
	const percent = (n: number) => `${Math.round((100 * n) / view.total) || '<1'}%`;
	/** The same in a few words: all from Sanskrit together and all loans, the most first, and last those without an origin. */
	const origins = $derived.by(() => {
		const all = new Map<string, { words: number; told: boolean }>();
		for (const { name, loan, words } of kinds) {
			const own = kindName(name, time).split(',')[0].replace('Reconstructed Indo-Aryan', 'reconstructed');
			const kind = loan ? 'loans' : own.replace(/^(Built|Not?)\b/, (word) => word.toLowerCase());
			all.set(kind, { words: (all.get(kind)?.words ?? 0) + words, told: tellsOrigin(name) });
		}
		return [...all]
			.filter(([, { words }]) => words >= view.total / 100)
			.sort(([, a], [, b]) => Number(b.told) - Number(a.told) || b.words - a.words)
			.map(([kind, { words }]) => `${kind} ${percent(words)}`)
			.join(', ');
	});

	const FEW = 80;
	let whole = $state<string[]>([]); // lists that are shown to their end
	const glottolog = (code: string) => `https://glottolog.org/resource/languoid/id/${code}`;
	const place = ({ long, lat }: { long: number | null; lat: number | null }) =>
		long === null || lat === null
			? ''
			: `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(long).toFixed(2)}° ${long < 0 ? 'W' : 'E'}`;
</script>

{#snippet columns<T>(list: T[], name: string, line: Snippet<[T]>)}
	{@const shown = whole.includes(name) || list.length <= FEW * 1.2 ? list : list.slice(0, FEW)}
	<div class="columns {name}">
		{#each shown as item (item)}{@render line(item)}{/each}
	</div>
	{#if shown.length < list.length}
		<button class="more" onclick={() => (whole = [...whole, name])}>Show all {number(list.length)} {name}</button>
	{/if}
{/snippet}

{#snippet origin({ name, words }: (typeof kinds)[number])}
	<a class="line" href={view.link({ kind: name })}
		><span class="text">{kindName(name, time)}</span><span class="n">{number(words)}<span class="percent">{percent(words)}</span></span></a
	>
{/snippet}
{#snippet dialect(one: (typeof dialects)[number])}
	<a
		class="line"
		class:hot={view.hot === one.token}
		href={view.link({ dialect: one.token })}
		onpointerenter={() => (view.hot = one.token)}
		onpointerleave={() => (view.hot = null)}
		><span class="text">{one.name}<span class="muted">{` ${placeOf(one)}`}</span></span><span class="n">{number(one.words)}</span></a
	>
{/snippet}
{#snippet text({ id, title, words, ...years }: (typeof texts)[number])}
	<a class="line" href="{base}/texts/{id}"
		><span class="text">{title}<span class="muted">{` ${yearsText(years, 'c.')}`}</span></span><span class="n">{number(words)}</span></a
	>
{/snippet}
{#snippet source(one: (typeof sources)[number])}
	<div class="line">
		<span><ReferenceLink reference={one} />{#if one.apart}{' '}<span class="muted">{one.apart}</span>{/if}</span>
		{#if sources.length > 1}
			<a class="n" href={view.link({ source: one.id })} aria-label="List {words(one.words)}">{number(one.words)}</a>
		{:else}<span class="n">{number(one.words)}</span>{/if}
	</div>
{/snippet}

<div class="folds">
	{#if view.told}
		<Fold title="Origins" note={origins}>
			{@render columns(kinds, 'kinds', origin)}
		</Fold>
	{/if}

	{#if dialects.length}
		<Fold title="Dialects" n={dialects.length} note={[...new Set(dialects.map(({ name }) => name))].join(', ')}>
			<p class="muted">With the words that a source gives for this place alone. Choose one to see them.</p>
			{@render columns(dialects, 'dialects', dialect)}
		</Fold>
	{/if}

	{#if texts.length}
		<Fold title="Texts" n={texts.length} note={texts.map(({ title }) => title).join(', ')}>
			<p class="muted">Dictionaries cite some of its words from them. The oldest stands first.</p>
			{@render columns(texts, 'texts', text)}
		</Fold>
	{/if}

	{#if sources.length}
		<Fold title="Sources" n={sources.length > 1 ? sources.length : undefined} note={[...new Set(sources.map(referenceLabel))].join(', ')}>
			{#if sources.length > 1}<p class="muted">Choose a number for the words of that source.</p>{/if}
			{@render columns(sources, 'sources', source)}
		</Fold>
	{/if}

	<Fold title="Codes and coordinates" note={[language.id, language.glottocode, place(language)].filter(Boolean).join(', ')}>
		<p>
			Code in Jambu: {language.id}{#if language.glottocode}. Glottolog: <a href={glottolog(language.glottocode)} rel="noreferrer"
					>{language.glottocode}</a
				>{/if}{#if place(language)}. Coordinates: {place(language)}{/if}.
		</p>
		{#if dialects.length}
			<div class="table">
				<table>
					<thead>
						<tr><th>Dialect</th><th>Code in Jambu</th><th>Glottolog</th><th>Coordinates</th><th>Quality of the source</th><th>Place</th></tr>
					</thead>
					<tbody>
						{#each dialects as dialect (dialect.token)}
							<tr>
								<td>{dialect.name}</td>
								<td>{dialect.id}</td>
								<td>{#if dialect.glottocode}<a href={glottolog(dialect.glottocode)} rel="noreferrer">{dialect.glottocode}</a>{/if}</td>
								<td>{place(dialect)}</td>
								<td>{dialect.quality}</td>
								<td>{dialect.location}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</Fold>
</div>

<style>
	p {
		margin: 0 0 0.6rem;
	}
	.columns {
		columns: 250px auto;
		column-gap: 36px;
	}
	.kinds {
		columns: 300px auto;
	}
	.line {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 14px;
		break-inside: avoid;
		color: var(--ink);
		line-height: 23px;
	}
	.text {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.n {
		color: var(--muted);
		font-variant-numeric: lining-nums tabular-nums;
	}
	.percent {
		display: inline-block;
		width: 3.1em;
		text-align: right;
	}
	a.line:hover,
	a.line:hover .n,
	.line.hot,
	.line.hot .n,
	a.n:hover {
		color: var(--accent);
	}
	.more {
		margin-top: 0.4rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		line-height: 32px;
		cursor: pointer;
	}
	.table {
		overflow-x: auto;
	}
	table {
		border-collapse: collapse;
		line-height: 24px;
		white-space: nowrap;
	}
	th {
		color: var(--muted);
		font-weight: 400;
		text-align: left;
	}
	th,
	td {
		padding: 0 1.75rem 0 0;
	}
	@media (max-width: 760px) {
		.line {
			line-height: 32px;
		}
	}
</style>
