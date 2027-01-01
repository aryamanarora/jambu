<script lang="ts">
	// How one old word became the words of several languages: a row for every law, a column for every
	// language. Languages share a cell as long as they share their history. Where that would not be clear
	// (see inLines), each language gets a line instead.
	import { inLines, linesOf, sideBySide, type Column } from '$lib/laws/derive';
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
	const oneByOne = $derived(inLines(head, langs.length) ? langs.flatMap((l) => cols.filter((c) => c.lang === l)) : []);
	const others = $derived(oneByOne.length ? [] : cols.filter((c) => !shown.includes(c)));
	/** Not those that only cut a word down to what is compared. */
	const real = (law: Law) => law.stage !== 'cut';
	const lines = $derived(linesOf(shown, file.laws.filter(real), fam.inv));
	const why = (c: Column, i: number) => {
		const { word, r } = c.words[i];
		if (word.given?.kind) return kindNames(word.given.kind) + (word.given.note ? ': ' + word.given.note : '');
		const v = account(c.lab, slots(lawsOf(file, c.lang), oddOf(file, c.lang), file.laws), word, r);
		return (v.kind ? kindNames(v.kind) + ': ' : 'unexplained: ') + reasons(v, fam.inv).join('; ');
	};
	const spell = (w: number[]) => fam.inv.spell(w);
	/** The nominative of a word that the dictionary has as a stem: *agniš of *agni-. */
	const other = (word: Word, { reading }: Result) => (reading.as ? (starred(word) ? '*' : '') + spell(reading.target) : '');
	const found = $derived(cols.some((c) => c.words.some((x) => starred(x.word))) ? 'attested or reconstructed' : 'attested');
</script>

{#snippet attested(c: Column)}
	{#each c.words as { word, r }, i (word.id)}{#if i < few || full[c.lang] || word.id === form}
		{@const as = other(word, r)}
		<span class="word" class:asked={word.id === form}>{#if as}<span class="word-text">{as}</span> <span class="muted">(<span class="word-text">{newWord(word)}</span>)</span>{:else}<span class="word-text">{newWord(word)}</span>{/if} {#if r.ok}<span class="ok">✓</span>{:else}<small>{why(c, i)}</small>{/if}</span>{' '}
	{/if}{/each}{#if c.words.length > few && !full[c.lang]}<button type="button" class="more" onclick={() => (full = { ...full, [c.lang]: true })}>{c.words.length - few} more</button>{/if}
{/snippet}

{#if oneByOne.length}
	<table class="lines">
		<thead><tr><th scope="col">{from} <span class="word-text">{headword(head)}</span></th><th scope="col">by the laws</th><th scope="col">{found}</th><th scope="col">laws that changed it</th></tr></thead>
		<tbody>
			{#each oneByOne as c, i (c)}
				{@const laws = [...c.steps.keys()].filter(real)}
				<tr>
					<th scope="row">{c.lang === oneByOne[i - 1]?.lang ? '' : c.name}</th>
					<td class="word-text">{spell(c.out)}{head.root !== undefined ? '-' : ''}</td>
					<td>{@render attested(c)}</td>
					<td class="muted" class:none={!laws.length}>{#each laws as law, i (law.id)}{i ? '; ' : ''}{#if lawHref}<a href={lawHref(c.lang, law.id)}>{law.name}</a>{:else}{law.name}{/if}{:else}none{/each}</td>
				</tr>
			{/each}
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
	.lines tbody tr { border-top: 1px solid var(--border); }
	.lines td a:not(:hover) { color: inherit; }
	.lines .word { display: inline; margin-right: 0.7rem; }
	.lines .word small { display: inline; }
	@media (min-width: 641px) {
		.lines thead th { white-space: nowrap; }
		.lines td:nth-child(3) { width: 32%; }
		.lines td:last-child { width: 38%; padding-right: 0; }
	}
	@media (max-width: 640px) {
		table { font-size: 0.95rem; }
		th, .many th { min-width: 7rem; padding-right: 0.5rem; line-height: 1.25; }
		td > .word-text, .many td > .word-text { left: 7.5rem; }
		thead th + th { min-width: 4.4rem; padding-left: 0.5rem; }
		td { min-width: 4.4rem; padding: 0.15rem 0.5rem; }
		.lines thead tr > :nth-child(n + 2) { display: none; }
		.lines tbody, .lines tbody tr { display: grid; }
		.lines tbody tr { grid-template-columns: 6rem 5rem minmax(0, 1fr); padding: 0.35rem 0; }
		.lines tbody th, .lines tbody td { padding: 0; }
		.lines tbody td:last-child { grid-column: 2 / -1; font-size: 0.9rem; }
		.lines .none { display: none; }
	}
	.others button, .more { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
</style>
