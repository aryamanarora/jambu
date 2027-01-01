<script lang="ts">
	// How one old word became the words of several languages: a row for every law, a column for every
	// language. Languages share a cell as long as they share their history. Where that would not be clear
	// (see inLines), each language gets a line for every form that its words go back to.
	import { MediaQuery } from 'svelte/reactivity';
	import { inLines, linesOf, sideBySide, type Column, type Found } from '$lib/laws/derive';
	import { headword, newWord, starred, type Head, type Word } from '$lib/laws/language';
	import { slots } from '$lib/laws/explain';
	import type { Result } from '$lib/laws/lab';
	import { lawsOf, oddOf, type Family, type Law, type LawFile } from '$lib/laws/laws';
	import { account, kindNames, reasons } from '$lib/laws/verdict';

	let { cols, head, fam, file, from, begin = from, form = '', few = Infinity, lawHref }: {
		cols: Column[]; head: Head; fam: Family; file: LawFile; from: string; form?: string;
		/** the language that the laws begin with, where the old word is the reconstruction of a branch */
		begin?: string;
		/** so many words of each language are shown at first */
		few?: number;
		lawHref?: (lang: string, law: string) => string;
	} = $props();
	let full = $state<Record<string, boolean>>({});

	// one column for each language: the one asked for, or the best; the others can be chosen
	let chosen = $state<Record<string, string>>({});
	const langs = $derived([...new Set(cols.map((c) => c.lang))]);
	const shown = $derived(sideBySide(langs.map((l) => {
		const mine = cols.filter((c) => c.lang === l);
		return mine.find((c) => c.form === chosen[l]) ?? mine.find((c) => form && c.words.some((w) => w.word.id === form)) ?? mine[0];
	})));
	const phone = new MediaQuery('max-width: 640px');
	const oneByOne = $derived(inLines(head, langs.length, phone.current ? 4 : 12) ? langs.map((l) => cols.filter((c) => c.lang === l)) : []);
	const others = $derived(oneByOne.length ? [] : cols.filter((c) => !shown.includes(c)));
	let open = $state<Record<string, boolean>>({}); // the old forms whose laws are shown
	/** Not those that only cut a word down to what is compared. */
	const real = (law: Law) => law.stage !== 'cut';
	const lines = $derived(linesOf(shown, file.laws.filter(real), fam.inv));
	const why = (c: Column, { word, r }: Found) => {
		if (word.given?.kind) return kindNames(word.given.kind) + (word.given.note ? ': ' + word.given.note : '');
		const v = account(c.lab, slots(lawsOf(file, c.lang), oddOf(file, c.lang), file.laws), word, r);
		return (v.kind ? kindNames(v.kind) + ': ' : 'unexplained: ') + reasons(v, fam.inv).join('; ');
	};
	const spell = (w: number[]) => fam.inv.spell(w);
	/** The nominative of a word that the dictionary has as a stem: *agniš of *agni-. */
	const other = (word: Word, { reading }: Result) => (reading.as ? (starred(word) ? '*' : '') + spell(reading.target) : '');
	const found = $derived(cols.some((c) => c.words.some((x) => starred(x.word))) ? 'attested or reconstructed' : 'attested');
</script>

{#snippet lawName(c: Column, law: Law)}{#if lawHref}<a href={lawHref(c.lang, law.id)}>{law.name}</a>{:else}{law.name}{/if}{/snippet}

{#snippet attested(c: Column, words = c.words)}
	{@const some = full[c.lang] ? words : words.filter(({ word }, i) => i < few || word.id === form)}
	{#each some as x (x.word.id)}
		{@const as = other(x.word, x.r)}
		<span class="word" class:asked={x.word.id === form}>{#if as}<span class="word-text">{as}</span> <span class="muted">(<span class="word-text">{newWord(x.word)}</span>)</span>{:else}<span class="word-text">{newWord(x.word)}</span>{/if} {#if x.r.ok}<span class="ok">✓</span>{:else}<small>{why(c, x)}</small>{/if}</span>{' '}
	{/each}{#if some.length < words.length}<button type="button" class="more" onclick={() => (full = { ...full, [c.lang]: true })}>{words.length - some.length} more</button>{' '}{/if}
{/snippet}

{#if oneByOne.length && head.root === undefined}
	<table class="lines whole">
		<thead><tr><th scope="col"><span class="visually-hidden">Language</span></th><th scope="col">{from}, and what the laws make of it</th><th scope="col">exceptions</th></tr></thead>
		{#each oneByOne as forms (forms[0].lang)}
			<tbody>
				{#each forms as c, i (c.form)}
					{@const laws = [...c.steps].filter(([law]) => real(law))}
					{@const at = c.lang + ' ' + c.form}
					{@const regular = c.words.filter((x) => x.r.ok)}
					<tr>
						<th scope="row">{i ? '' : c.name}</th>
						<td><span class="muted"><span class="word-text">{c.form}</span> &gt;</span> {#if regular.length}{@render attested(c, regular)}{:else}<span class="muted word-text">{spell(c.out)}</span>{' '}{/if}{#if laws.length}<button type="button" class="count" aria-expanded={!!open[at]} onclick={() => (open = { ...open, [at]: !open[at] })}>{laws.length} {laws.length > 1 ? 'laws' : 'law'}</button>{/if}</td>
						<td>{@render attested(c, c.words.filter((x) => !x.r.ok))}</td>
					</tr>
					{#if open[at]}
						<tr class="steps">
							<td colspan="3">
								<dl>
									<dt class="muted">{from}{c.label ? ', ' + c.label : ''}</dt><dd class="word-text">{c.form}</dd>
									{#each laws as [law, after] (law.id)}<dt>{@render lawName(c, law)}</dt><dd class="word-text">{spell(after)}</dd>{/each}
								</dl>
							</td>
						</tr>
					{/if}
				{/each}
			</tbody>
		{/each}
	</table>
{:else if oneByOne.length}
	<table class="lines roots">
		<thead><tr><th scope="col">{from} <span class="word-text">{headword(head)}</span></th><th scope="col">by the laws</th><th scope="col">{found}</th><th scope="col">laws that changed it</th></tr></thead>
		<tbody>
			{#each oneByOne as forms (forms[0].lang)}{#each forms as c, i (c)}
				{@const laws = [...c.steps.keys()].filter(real)}
				<tr>
					<th scope="row">{i ? '' : c.name}</th>
					<td class="word-text">{spell(c.out)}-</td>
					<td>{@render attested(c)}</td>
					<td class="muted" class:none={!laws.length}>{#each laws as law, i (law.id)}{i ? '; ' : ''}{@render lawName(c, law)}{:else}none{/each}</td>
				</tr>
			{/each}{/each}
		</tbody>
	</table>
{:else}
<div class="wrap">
	<table class:many={shown.length > 5}>
		<thead>
			<tr><th scope="col"><span class="visually-hidden">Law</span></th>{#each shown as c (c.lang)}<th scope="col">{c.name}</th>{/each}</tr>
		</thead>
		<tbody>
			{#each lines as line}
				<tr>
					<th scope="row">{#if !line.law}<span class="muted">{begin}</span>{:else if lawHref}<a href={lawHref(shown[line.cells.find((c) => c.changed)?.from ?? 0].lang, line.law.id)}>{line.law.name}</a>{:else}{line.law.name}{/if}</th>
					{#each line.cells as cell}
						<td colspan={cell.span}>{#if cell.changed}<span class="word-text">{spell(cell.form)}</span>{/if}</td>
					{/each}
				</tr>
			{/each}
			<tr class="end">
				<th scope="row"><span class="muted">{found}</span></th>
				{#each shown as c (c.lang)}<td>{@render attested(c)}</td>{/each}
			</tr>
		</tbody>
	</table>
</div>
{/if}
{#if others.length}
	<p class="others"><span class="muted">Also from a longer or other form of <span class="word-text">{headword(head)}</span>:</span>
		{#each others as c}<button type="button" onclick={() => (chosen = { ...chosen, [c.lang]: c.form })}>{c.name} <span class="word-text">{c.words.map((w) => newWord(w.word)).slice(0, 3).join(', ')}</span>{c.words.length > 3 ? ' …' : ''} <span class="muted">&lt; <span class="word-text">{c.form}</span></span></button>{/each}
	</p>
{/if}

<style>
	.wrap { max-width: 100%; overflow-x: auto; }
	table { border-collapse: collapse; border-bottom: 1px solid var(--rule); font-size: 0.98rem; }
	thead th { border-bottom: 1px solid var(--rule); color: var(--muted); }
	th { min-width: 11rem; padding: 0.15rem 1.2rem 0.15rem 0; font-weight: 400; text-align: left; vertical-align: baseline; }
	thead th + th { min-width: 6.5rem; padding-left: 0.8rem; }
	td { min-width: 6.5rem; padding: 0.15rem 0.8rem; border-left: 1px solid var(--border-strong); vertical-align: baseline; }
	.many th { min-width: 10rem; padding-right: 0.8rem; }
	.many thead th + th, .many td { min-width: 4.5rem; padding-right: 0.5rem; padding-left: 0.5rem; }
	.many td > .word-text { left: 10.5rem; }
	/* the laws stay in view beside many languages, and a form that several of them share stays in its cell */
	tr > th:first-child { position: sticky; left: 0; z-index: 1; background: var(--paper); }
	td > .word-text { position: sticky; left: 12rem; }
	.end th, .end td { border-top: 1px solid var(--rule); }
	.word { display: block; }
	.word small { display: block; max-width: 14rem; color: var(--muted); line-height: 1.25; }
	.asked { color: var(--accent); }
	.ok { color: var(--ok); }
	.others { display: flex; flex-wrap: wrap; gap: 0.2rem 1.1rem; margin: 0.5rem 0 0; }
	.lines { width: 100%; }
	.lines th, .lines td { min-width: 0; padding: 0.2rem 1rem 0.2rem 0; border-left: 0; line-height: 1.3; }
	.roots tbody tr, .whole tbody { border-top: 1px solid var(--border); }
	.lines td a:not(:hover) { color: inherit; }
	.lines .word { display: inline; margin-right: 0.7rem; }
	.lines .word small { display: inline; }
	.whole th, .whole td { padding-block: 0.12rem; }
	.whole tbody tr:first-child > * { padding-top: 0.35rem; }
	.whole tbody tr:last-child > * { padding-bottom: 0.35rem; }
	.whole td:nth-child(2) .word { margin-right: 0.3rem; }
	.whole .count { margin-left: 0.4rem; padding: 0; border: 0; background: none; color: var(--muted); font: inherit; font-size: 0.85rem; cursor: pointer; }
	.whole .count:hover, .whole .count[aria-expanded='true'] { color: var(--accent); }
	.steps dl { display: grid; grid-template-columns: minmax(0, max-content) max-content; gap: 0.1rem 1.2rem; margin: 0.1rem 0 0.5rem 8rem; padding-left: 0.8rem; border-left: 1.5px solid var(--accent); }
	.steps dd { margin: 0; }
	@media (min-width: 641px) {
		.lines thead th { white-space: nowrap; }
		.roots td:nth-child(3) { width: 32%; }
		.roots td:last-child { width: 38%; padding-right: 0; }
		.whole tbody th { width: 8rem; }
		.whole td:nth-child(2) { width: 25rem; }
	}
	@media (max-width: 640px) {
		table { font-size: 0.95rem; }
		th, .many th { min-width: 7rem; padding-right: 0.5rem; line-height: 1.25; }
		td > .word-text, .many td > .word-text { left: 7.5rem; }
		thead th + th { min-width: 4.4rem; padding-left: 0.5rem; }
		td { min-width: 4.4rem; padding: 0.15rem 0.5rem; }
		.roots thead tr > :nth-child(n + 2), .whole thead, .roots .none { display: none; }
		.lines tbody, .lines tbody tr { display: grid; }
		.roots tbody tr { grid-template-columns: 6rem 5rem minmax(0, 1fr); padding: 0.35rem 0; }
		.roots tbody th, .roots tbody td { padding: 0; }
		.roots tbody td:last-child { grid-column: 2 / -1; font-size: 0.9rem; }
		.whole tbody th { padding-right: 0.4rem; }
		.whole tbody tr { grid-template-columns: 5.6rem minmax(0, 1fr); }
		.whole tbody td { grid-column: 2; padding-right: 0; }
		.whole tbody td:empty { display: none; }
		.whole tbody td + td { padding: 0 0 0.2rem 1rem; }
		.whole .steps td { grid-column: 1 / -1; }
		.steps dl { margin-left: 0; }
	}
	.others button, .more { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
</style>
