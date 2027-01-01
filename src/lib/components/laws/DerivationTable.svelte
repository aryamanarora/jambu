<script lang="ts">
	// How one old word became the words of several languages: a row for every law, a column for every
	// language. Languages share a cell as long as they share their history. Where that would not be clear
	// (see inLines), each language gets a line for every form that its words go back to. Where only roots
	// are compared, languages with the same outcome stand together, so that each law and each reason is
	// said once. Verbs are followed in the 3rd person singular, and their infinitives stand beside it.
	import { MediaQuery } from 'svelte/reactivity';
	import { inLines, linesOf, outcomesOf, sideBySide, type Column, type Found, type Outcome, type Way } from '$lib/laws/derive';
	import { headword, newWord, starred, type Head, type Word } from '$lib/laws/language';
	import { slots } from '$lib/laws/explain';
	import type { Result } from '$lib/laws/lab';
	import { lawsOf, oddOf, type Family, type Law, type LawFile } from '$lib/laws/laws';
	import { account, inText, kindNames, levelled, reasons } from '$lib/laws/verdict';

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
	const why = (c: Column, { word, r, forms }: Found) => {
		if (r.ok) return levelled(forms);
		if (word.given?.kind) return kindNames(word.given.kind) + (word.given.note ? ': ' + word.given.note : '');
		const v = account(c.lab, slots(lawsOf(file, c.lang), oddOf(file, c.lang), file.laws), word, r);
		return (v.kind ? kindNames(v.kind) + ': ' : 'unexplained: ') + reasons(v, fam.inv).join('; ');
	};
	const spell = (w: number[]) => fam.inv.spell(w);
	/** The form that was compared, if the dictionary gives another one: *agniš of *agni-, cale of calnā. */
	const other = ({ word, forms: [{ reading }] }: Found) => (reading.as ? (starred(word) ? '*' : '') + spell(reading.target) : '');
	/** How a word stands before its mark or its reason: cale (calnā); of a verb that is regular in one of its two forms the other one. */
	const shape = (x: Found): [text: string, more: string] => {
		const as = other(x), own = newWord(x.word), [third, infinitive] = x.forms;
		return !as || (infinitive && x.r.ok && third.ok) ? [own, ''] : [as, infinitive && x.r.ok ? '' : own];
	};
	const regular = (x: Found) => x.forms.every((r) => r.ok);
	/** Verbs that are regular in the infinitive only and share their 3rd person, such as pace beside pacnā and pacṇā, show it once. */
	const follows = (x: Found) => x.r.ok && !x.forms[0].ok;
	const once = (words: Found[]) => words.filter((x, i) => !follows(x) || words.findIndex((y) => follows(y) && other(y) === other(x)) === i);
	const some = (c: Column, words: Found[]) => (full[c.lang] ? words : words.filter(({ word }, i) => i < few || word.id === form));
	const verbs = $derived(cols.some((c) => c.beside));
	/** The laws that changed any of these old forms. */
	const lawsIn = (ways: Way[]) => file.laws.filter((law) => real(law) && ways.some((w) => w.steps.has(law)));
	/** The exceptions of one outcome, those with the same reason together and the reason of most languages first. */
	const oddIn = ({ cols }: Outcome) => {
		const by = new Map<string, Map<Column, Found[]>>();
		for (const c of cols) for (const x of some(c, c.words)) {
			if (x.r.ok) continue;
			const reason = why(c, x), all = by.get(reason) ?? by.set(reason, new Map()).get(reason)!;
			all.set(c, [...(all.get(c) ?? []), x]);
		}
		return [...by].sort(([a, one], [b, two]) => two.size - one.size || +/^unexplained/.test(a) - +/^unexplained/.test(b));
	};
	const found = $derived(cols.some((c) => c.words.some((x) => starred(x.word))) ? 'attested or reconstructed' : 'attested');
</script>

{#snippet lawName(c: Column, law: Law, name = law.name)}{#if lawHref}<a href={lawHref(c.lang, law.id)}>{name}</a>{:else}{name}{/if}{/snippet}

<!-- `note`: the reason of an exception, '' for a word that is regular -->
{#snippet written(asked: boolean, text: string, more = '', note: string | null = '')}
	<span class="word" class:asked><span class="word-text">{text}</span>{#if more}{' '}<span class="muted">(<span class="word-text">{more}</span>)</span>{/if}{#if note}{' '}<small>{note}</small>{:else if note === ''}{'\u00a0'}<span class="ok">✓</span>{/if}</span>{' '}
{/snippet}

{#snippet attested(c: Column, words = c.words)}
	{@const first = some(c, words)}
	{#each first as x (x.word.id)}{@const [text, more] = shape(x)}{@render written(x.word.id === form, text, more, regular(x) ? '' : why(c, x))}{/each}{@render rest(c, words.length - first.length)}
{/snippet}
{#snippet rest(c: Column, n: number)}{#if n}<button type="button" class="more" onclick={() => (full = { ...full, [c.lang]: true })}>{n} more</button>{' '}{/if}{/snippet}

<!-- Words of one language among those of others with the same outcome. -->
{#snippet of(c: Column, words: Found[])}
	{@const first = some(c, c.words)}
	<span class="of"><span class="muted">{c.name}</span>{'\u00a0'}{#each words as x (x.word.id)}{@const [text, more] = shape(x)}{@render written(x.word.id === form, text, more, x.r.ok ? '' : null)}{/each}{#if words.at(-1) === first.at(-1)}{@render rest(c, c.words.length - first.length)}{/if}</span>{' '}
{/snippet}

<!-- The 3rd person that the laws give, which several verbs can share. -->
{#snippet third(c: Column)}
	{@const good = c.words.filter((x) => x.forms[0].ok)}
	{#if good.length}{@render written(good.some((x) => x.word.id === form), spell(c.out))}{/if}
{/snippet}

{#if oneByOne.length && head.root === undefined}
<div class="room">
	<table class="lines whole" class:verbs>
		<thead><tr><th scope="col"><span class="visually-hidden">Language</span></th><th scope="col">{from}, and what the laws make of it</th>{#if verbs}<th scope="col">infinitive, from a verbal noun</th>{/if}<th scope="col">exceptions</th></tr></thead>
		{#each oneByOne as forms (forms[0].lang)}
			<tbody>
				{#each forms as c, i (c.form)}
					{@const ways = c.beside ? [c, c.beside] : [c]}
					{@const laws = lawsIn(ways)}
					{@const at = c.lang + ' ' + c.form}
					<tr>
						<th scope="row">{i ? '' : c.name}</th>
						{#each ways as way, n}
							{@const good = c.words.filter((x) => x.forms[n]?.ok)}
							<td>
								<span class="muted"><span class="word-text">{way.form}</span> &gt;</span>
								{#if !good.length}<span class="muted word-text">{spell(way.out)}</span>{:else if n}{#each some(c, good) as x (x.word.id)}{@render written(x.word.id === form, newWord(x.word))}{/each}{:else if c.beside}{@render third(c)}{:else}{@render attested(c, good)}{/if}
								{#if laws.length && !n}<button type="button" class="count" aria-expanded={!!open[at]} onclick={() => (open = { ...open, [at]: !open[at] })}>{laws.length} {laws.length > 1 ? 'laws' : 'law'}</button>{/if}
							</td>
						{/each}
						{#if verbs && !c.beside}<td></td>{/if}
						<td>{@render attested(c, once(c.words.filter((x) => !regular(x))))}</td>
					</tr>
					{#if open[at]}
						<tr class="steps">
							<td colspan={verbs ? 4 : 3}>
								<dl class:two={c.beside}>
									<dt class="muted">{from}{c.label ? ', ' + c.label : ''}</dt>{#each ways as way}<dd class="word-text">{way.form}</dd>{/each}
									{#each laws as law (law.id)}
										<dt>{@render lawName(c, law)}</dt>{#each ways as way}{@const after = way.steps.get(law)}<dd class="word-text">{after ? spell(after) : ''}</dd>{/each}
									{/each}
								</dl>
							</td>
						</tr>
					{/if}
				{/each}
			</tbody>
		{/each}
	</table>
</div>
{:else if oneByOne.length}
<div class="room">
	<table class="lines roots">
		<colgroup><col /><col /><col /></colgroup>
		<thead><tr><th scope="col" colspan="2">{from} <span class="word-text">{headword(head)}</span> by the laws</th><th scope="col">{found}</th></tr></thead>
		<tbody>
			{#each outcomesOf(oneByOne.flat()) as o}
				<tr>
					<th scope="row" class="word-text">{spell(o.out)}-</th>
					<td class="muted">{#each o.laws as law, i (law.id)}{i ? '; ' : ''}{@render lawName(o.cols[0], law, i ? inText(law.name) : law.name)}{:else}unchanged{/each}</td>
					<td>
						{#each o.cols as c (c)}{@const good = some(c, c.words).filter((x) => x.r.ok)}{#if good.length}{@render of(c, good)}{/if}{/each}
						{#each oddIn(o) as [reason, all] (reason)}<p>{#each all as [c, words] (c)}{@render of(c, words)}{/each}<small>{reason}</small></p>{/each}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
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
				{#each shown as c (c.lang)}
					{@const first = some(c, c.words)}
					<td>{#if c.beside}{@render third(c)}{#each once(first.filter((x) => !x.forms[0].ok)) as x (x.word.id)}{@render written(x.word.id === form, other(x), '', why(c, x))}{/each}{@render rest(c, c.words.length - first.length)}{:else}{@render attested(c)}{/if}</td>
				{/each}
			</tr>
			{#if shown.some((c) => c.beside)}
				<tr class="end">
					<th scope="row"><span class="muted">verbal noun</span></th>
					{#each shown as c (c.lang)}<td>{#if c.beside}<span class="word-text">{c.beside.form}</span>{/if}</td>{/each}
				</tr>
				<tr>
					<th scope="row"><span class="muted">infinitive</span></th>
					{#each shown as c (c.lang)}
						<td>{#if c.beside}{#each some(c, c.words) as x (x.word.id)}{@render written(x.word.id === form, newWord(x.word), '', x.forms[1]?.ok ? '' : x.r.ok ? why(c, x) : null)}{/each}{/if}</td>
					{/each}
				</tr>
			{/if}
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
	.roots tbody th, .roots tbody td { padding-block: 0.28rem; }
	.roots td:nth-child(2) { font-size: 0.9rem; }
	.roots td:last-child { padding-right: 0; line-height: 1.45; }
	.roots .of { margin-right: 0.5rem; }
	.roots .word { margin-right: 0.35rem; }
	.roots p { margin: 0.1rem 0 0; }
	.roots small { color: var(--muted); }
	.whole th, .whole td { padding-block: 0.12rem; }
	.whole tbody tr:first-child > * { padding-top: 0.35rem; }
	.whole tbody tr:last-child > * { padding-bottom: 0.35rem; }
	.whole td:nth-child(2) .word { margin-right: 0.3rem; }
	.whole .count { margin-left: 0.4rem; padding: 0; border: 0; background: none; color: var(--muted); font: inherit; font-size: 0.85rem; cursor: pointer; }
	.whole .count:hover, .whole .count[aria-expanded='true'] { color: var(--accent); }
	.steps dl { display: grid; grid-template-columns: minmax(0, max-content) max-content; gap: 0.1rem 1.2rem; margin: 0.1rem 0 0.5rem 8rem; padding-left: 0.8rem; border-left: 1.5px solid var(--accent); }
	.steps .two { grid-template-columns: minmax(0, max-content) max-content max-content; }
	.steps dd { margin: 0; }
	@media (max-width: 640px) {
		table { font-size: 0.95rem; }
		th, .many th { min-width: 7rem; padding-right: 0.5rem; line-height: 1.25; }
		td > .word-text, .many td > .word-text { left: 7.5rem; }
		thead th + th { min-width: 4.4rem; padding-left: 0.5rem; }
		td { min-width: 4.4rem; padding: 0.15rem 0.5rem; }
	}
	/* the lines go by the room that they have, which is not the whole window on the page of sound laws */
	.room { container-type: inline-size; }
	@container (min-width: 641px) {
		.lines thead th { white-space: nowrap; }
		.roots { table-layout: fixed; }
		.roots col:nth-child(1) { width: 4.5rem; }
		.roots col:nth-child(2) { width: 34%; }
		.whole tbody th { width: 8rem; }
		.whole td:nth-child(2) { width: 45%; }
	}
	@container (min-width: 961px) {
		.whole td:nth-child(2) { width: 25rem; }
		.verbs td:nth-child(2) { width: 18rem; }
		.verbs td:nth-child(3) { width: 20rem; }
	}
	@container (min-width: 641px) and (max-width: 960px) {
		/* the infinitives stand below the 3rd persons, as on a phone */
		.verbs, .verbs thead, .verbs tbody { display: block; }
		.verbs tr { display: grid; grid-template-columns: 7rem 21rem minmax(0, 1fr); }
		.verbs tr > :nth-child(n) { width: auto; }
		.verbs thead th:nth-child(3), .verbs td:empty { display: none; }
		.verbs td:nth-child(3) { grid-area: 2 / 2; }
		.verbs td:last-child { grid-area: 1 / 3 / span 2; }
		.verbs tr:nth-child(n) > td:nth-child(2):has(+ td:not(:empty)) { padding-bottom: 0; }
		.verbs tr:nth-child(n) > td:nth-child(3) { padding-top: 0.1rem; }
		.verbs .steps > td { grid-area: 1 / 1 / auto / -1; }
		.verbs .steps dl { margin-left: 7rem; }
	}
	@container (max-width: 640px) {
		.roots thead th:last-child { display: none; }
		.roots, .roots thead, .roots tbody, .roots tr, .roots thead th { display: block; }
		.roots tbody tr { padding: 0.35rem 0; }
		.roots tbody th, .roots tbody td { display: inline; padding: 0; }
		.roots tbody th { margin-right: 0.7rem; }
		.roots tbody td:last-child { display: block; padding-left: 1rem; }
		.whole thead, .whole tbody td:empty { display: none; }
		.whole tbody, .whole tbody tr { display: grid; }
		.whole tbody { padding: 0.3rem 0; }
		.whole tbody tr { grid-template-columns: 5.6rem minmax(0, 1fr); row-gap: 0.1rem; }
		.whole tbody tr:nth-child(n) > * { grid-column: 2; padding: 0.05rem 0; }
		.whole tbody tr:nth-child(n) > th { grid-column: 1; padding-right: 0.4rem; }
		.whole tbody tr:nth-child(n) > td:last-child { padding-left: 1rem; }
		.whole tbody .steps:nth-child(n) > td { grid-column: 1 / -1; padding: 0; }
		.steps dl { margin-left: 0; }
	}
	.others button, .more { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
</style>
