<script lang="ts">
	// How one old word became the words of several languages: a row for every law, a column for every
	// language. Languages share a cell as long as they share their history.
	import { linesOf, type Column } from '$lib/laws/derive';
	import { oldWord, type Head } from '$lib/laws/language';
	import { slots } from '$lib/laws/explain';
	import { lawsOf, oddOf, type Family, type LawFile } from '$lib/laws/laws';
	import { account, kindNames, reasons } from '$lib/laws/verdict';

	let { cols, head, fam, file, from, form = '', few = Infinity, lawHref }: {
		cols: Column[]; head: Head; fam: Family; file: LawFile; from: string; form?: string;
		/** so many words of each language are shown at first */
		few?: number;
		lawHref?: (lang: string, law: string) => string;
	} = $props();
	let full = $state<Record<string, boolean>>({});

	// one column for each language: the one asked for, or the best; the others can be chosen
	let chosen = $state<Record<string, string>>({});
	const langs = $derived([...new Set(cols.map((c) => c.lang))]);
	const shown = $derived(langs.map((l) => {
		const mine = cols.filter((c) => c.lang === l);
		return mine.find((c) => c.form === chosen[l]) ?? mine.find((c) => form && c.words.some((w) => w.word.id === form)) ?? mine[0];
	}));
	const others = $derived(cols.filter((c) => !shown.includes(c)));
	const lines = $derived(linesOf(shown, file.laws, fam.inv));
	const why = (c: Column, i: number) => {
		const { word, r } = c.words[i];
		if (word.given?.kind) return kindNames(word.given.kind) + (word.given.note ? ': ' + word.given.note : '');
		const v = account(c.lab, slots(lawsOf(file, c.lang), oddOf(file, c.lang)), word, r);
		return (v.kind ? kindNames(v.kind) + ': ' : 'unexplained: ') + reasons(v, fam.inv).join('; ');
	};
	const spell = (w: number[]) => fam.inv.spell(w);
</script>

<div class="wrap">
	<table>
		<thead>
			<tr><th scope="col"><span class="visually-hidden">Law</span></th>{#each shown as c (c.lang)}<th scope="col">{c.name}</th>{/each}</tr>
		</thead>
		<tbody>
			{#each lines as line}
				<tr>
					<th scope="row">{#if !line.law}<span class="muted">{from}</span>{:else if lawHref}<a href={lawHref(shown[0].lang, line.law.id)}>{line.law.name}</a>{:else}{line.law.name}{/if}</th>
					{#each line.cells as cell}
						<td colspan={cell.span}>{#if cell.changed}<span class="word-text">{spell(cell.form)}</span>{/if}</td>
					{/each}
				</tr>
			{/each}
			<tr class="end">
				<th scope="row"><span class="muted">attested</span></th>
				{#each shown as c (c.lang)}
					<td>{#each c.words as { word, r }, i (word.id)}{#if i < few || full[c.lang] || word.id === form}
						<span class="word" class:asked={word.id === form}><span class="word-text">{word.form}</span> {#if r.ok}<span class="ok">✓</span>{:else}<small>{why(c, i)}</small>{/if}</span>
					{/if}{/each}{#if c.words.length > few && !full[c.lang]}<button type="button" class="more" onclick={() => (full = { ...full, [c.lang]: true })}>{c.words.length - few} more</button>{/if}</td>
				{/each}
			</tr>
		</tbody>
	</table>
</div>
{#if others.length}
	<p class="others"><span class="muted">Also from a longer or other form of <span class="word-text">{oldWord(head)}</span>:</span>
		{#each others as c}<button type="button" onclick={() => (chosen = { ...chosen, [c.lang]: c.form })}>{c.name} <span class="word-text">{c.words.map((w) => w.word.form).slice(0, 3).join(', ')}</span>{c.words.length > 3 ? ' …' : ''} <span class="muted">&lt; <span class="word-text">{c.form}</span></span></button>{/each}
	</p>
{/if}

<style>
	.wrap { max-width: 100%; overflow-x: auto; }
	table { border-collapse: collapse; border-bottom: 1px solid var(--rule); font-size: 0.98rem; }
	thead th { border-bottom: 1px solid var(--rule); color: var(--muted); }
	th { min-width: 11rem; padding: 0.15rem 1.2rem 0.15rem 0; font-weight: 400; text-align: left; vertical-align: baseline; }
	thead th + th { min-width: 6.5rem; padding-left: 0.8rem; }
	td { min-width: 6.5rem; padding: 0.15rem 0.8rem; border-left: 1px solid var(--border-strong); vertical-align: baseline; }
	/* the laws stay in view beside many languages, and a form that several of them share stays in its cell */
	tr > th:first-child { position: sticky; left: 0; z-index: 1; background: var(--paper); }
	td > .word-text { position: sticky; left: 12rem; }
	.end th, .end td { border-top: 1px solid var(--rule); }
	.word { display: block; }
	.word small { display: block; max-width: 14rem; color: var(--muted); line-height: 1.25; }
	.asked { color: var(--accent); }
	.ok { color: var(--ok); }
	.others { display: flex; flex-wrap: wrap; gap: 0.2rem 1.1rem; margin: 0.5rem 0 0; }
	@media (max-width: 640px) {
		table { font-size: 0.95rem; }
		th { min-width: 7rem; padding-right: 0.5rem; line-height: 1.25; }
		td > .word-text { left: 7.5rem; }
		thead th + th { min-width: 4.4rem; padding-left: 0.5rem; }
		td { min-width: 4.4rem; padding: 0.15rem 0.5rem; }
	}
	.others button, .more { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
</style>
