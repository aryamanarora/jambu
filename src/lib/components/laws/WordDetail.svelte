<script lang="ts">
	// One word, unfolded: every step from the old word, beside it the way that the attested word took,
	// and the reason for the difference. A verb that has no such other way shows its infinitive beside the 3rd person.
	import { reveal, type LabState, type Row } from '$lib/laws/labState.svelte';
	import { path, type Dev, type Step } from '$lib/laws/explain';
	import type { Result } from '$lib/laws/lab';
	import type { Law } from '$lib/laws/laws';
	import { alsoWord, headword, newWord, setOf, starred, type Reading } from '$lib/laws/language';
	import { brief, kindNames, levelled, otherStart, reasons } from '$lib/laws/verdict';
	import Reason from './Reason.svelte';
	import Family from './Family.svelte';

	let { lab, row: first, toList }: { lab: LabState; row: Row; toList: (view: LabState['view']) => void } = $props();

	let picked = $state(''); // another word of the same old word
	let many = $state(8);
	const others = $derived.by(() => { void lab.tick; return lab.source.once ? lab.besides(first) : []; });
	const row = $derived(others.find((r) => r.word.id === picked) ?? first);
	const rest = $derived([first, ...others].filter((r) => r !== row));
	const why = (r: Row) => {
		if (r.r.ok) return 'regular';
		const note = lab.noteOf(r);
		if (note) return kindNames(note.kind) + (note.kind && note.note ? ': ' : '') + note.note;
		const v = lab.look(r)!;
		return (v.kind ? kindNames(v.kind) : 'Unexplained') + ': ' + reasons(v, lab.inv).join('; ');
	};

	const w = $derived(row.word);
	const main = $derived(row.forms[0]);
	const reading = $derived(main.reading);
	const form = $derived(reading.as);
	const v = $derived.by(() => { void lab.tick; return lab.look(row); });
	const second = $derived(v ? otherStart(v) : null);
	const two = $derived(!!v?.why.devs.length || !!second); // a second way beside the plain one
	const beside = $derived(two ? undefined : row.forms[1]);
	type Way = { name: string; steps: Step[]; end: string; ok: boolean };
	/** The ways that stand side by side, two at most. */
	const ways = $derived.by((): Way[] => {
		const from = (r: Reading, devs: Dev[] = []) => path(lab.slots!, lab.inv.cut(r.basis.form), devs, lab.fam);
		const byLaws = ({ reading: r, out, ok }: Result, name = 'by the laws'): Way => ({ name, steps: from(r), end: spell(ok ? r.target : out) + dash + (ok && r.rest ? `(${r.rest})` : ''), ok });
		if (beside) return [byLaws(main, '3rd person'), byLaws(beside, 'infinitive')];
		if (!two) return [byLaws(main)];
		const { devs, rest, out } = v!.why, start = second ?? reading, { label } = start.basis;
		const name = v!.older?.reading === second ? `from ${alsoWord(v!.older!.also)}` : second && label ? label.replace(/^-/, 'with -') : 'the way it took';
		return [byLaws(main), { name, steps: from(start, devs), end: spell(rest.length ? out : start.target) + dash, ok: !rest.length }];
	});
	/** Law by law: the step of each way, if it has one there. */
	const lines = $derived.by((): { law: Law | null; steps: (Step | undefined)[] }[] => {
		const s = lab.slots!;
		const order = new Map<Law | null, number>([[null, -1]]);
		lab.laws.forEach((l, i) => order.set(l, i * 3 + 1));
		for (const d of v?.why.devs ?? []) if (d.how === 'odd') order.set(d.law, d.at * 3 + (s.before[d.at].includes(d.law) ? 0 : s.instead[d.at].includes(d.law) ? 1.5 : 2));
		const all = [...new Set(ways.flatMap(({ steps }) => steps.map((x) => x.law)))].sort((x, y) => order.get(x)! - order.get(y)!);
		return all.map((law) => ({ law, steps: ways.map(({ steps }) => steps.find((x) => x.law === law)) }));
	});
	const spell = (f: number[]) => lab.inv.spell(f);
	const dash = $derived(lab.source.roots ? '-' : '');
	let family = $state(false);
	const kinds = $derived(lab.source.languages.every(({ dialect }) => dialect) ? 'dialects' : 'languages');
	function openLaw(law: Law) {
		const odd = law.kind !== undefined;
		lab.open = law.id;
		toList(odd ? 'odd' : 'laws');
		reveal(law.id);
	}
	const plain = (s: string) => s.replace(/^\*|-$/g, '');
	const standard = $derived(!w.head.about && !lab.source.roots && w.head.source && plain(w.head.source) !== plain(w.head.form) ? w.head.source : '');
</script>

<div class="detail">
	<table>
		<thead class:visually-hidden={ways.length < 2}><tr><th>law</th>{#each ways as { name }}<th>{name}</th>{/each}</tr></thead>
		<tbody>
			{#each lines as { law, steps }}
				<tr class:turn={steps.some((x) => x?.how)}>
					<td>{#if law}<button type="button" class="plain" onclick={() => openLaw(law)}>{law.name}</button>{:else}<span class="muted">{lab.source.from}{reading.basis.label ? ', ' + reading.basis.label : ''}</span>{/if}</td>
					{#each steps as x}
						<td class="word-text">{#if x?.how !== 'skip'}{x ? spell(x.form) : ''}{:else if v?.why.devs.some((d) => d.law === law && d.site !== undefined)}{spell(x.form)} <span class="not">not everywhere</span>{:else}<span class="not">does not apply</span>{/if}</td>
					{/each}
				</tr>
			{/each}
			<tr class="end">
				<td class="muted">{starred(w) ? 'reconstructed' : 'attested'}{form && !beside ? ', ' + form : ''}</td>
				{#each ways as { end, ok }}<td class="word-text">{end} {#if ok}<span class="ok">✓</span>{:else}<span class="no">✗</span>{/if}</td>{/each}
			</tr>
		</tbody>
	</table>
	{#if !row.r.ok}
		{#if !ways.some((x) => x.ok)}<p>{starred(w) ? 'Reconstructed' : 'Attested'} is <span class="word-text">{starred(w) ? newWord(w) : w.form + dash}</span>{#if form}, {form} <span class="word-text">{spell(reading.target)}</span>{/if}.</p>{/if}
		{#key row.word.id}<Reason {lab} {row} />{/key}
	{:else if levelled(row.forms)}
		<p>Attested is <span class="word-text">{main.ok ? w.form : spell(reading.target)}</span>, {levelled(row.forms)}.</p>
	{/if}
	<p class="about">
		{#if w.head.about}<span>{w.head.about}</span>{/if}
		{#if w.head.gloss}<span><span class="word-text">{headword(w.head)}</span> ‘{w.head.gloss}’{#if w.gloss && w.gloss !== w.head.gloss}, <span class="word-text">{newWord(w)}</span> ‘{w.gloss}’{:else if w.whole}, <span class="word-text">{w.whole}</span>{/if}</span>{/if}
		{#if w.note}<span>The dictionary adds: {w.note}</span>{/if}
		{#if standard}<span>The dictionary has the old word as <span class="word-text">{standard}</span>.</span>{/if}
		{#if w.source}<span>{w.ref.includes(', ') ? 'Its sources write' : 'The source writes'} the word <span class="word-text">{w.source}</span>.</span>{/if}
		{#if w.ref}<span>{w.ref.includes(', ') ? 'Sources' : 'Source'}: {w.ref}</span>{/if}
		<span class="acts">
			<button type="button" class="plain" aria-expanded={family} onclick={() => (family = !family)}>{family ? `Hide the other ${kinds}` : `In all ${kinds}`}</button>
			{#if lab.source.href && !w.head.fresh}<a href={lab.source.href(setOf(w.head))}>Page of <span class="word-text">{headword(w.head)}</span></a>{/if}
		</span>
	</p>
	{#if rest.length}
		<div>
			<span class="muted">Other words from it in {lab.info?.name}</span>
			<ul>
				{#each rest.slice(0, many) as r (r.word.id)}
					<li><button type="button" onclick={() => (picked = r.word.id)}><span class="word-text">{newWord(r.word)}</span> <span class="muted">{r.word.whole && r.word.gloss ? `‘${brief(r.word.gloss)}’, ` : ''}{why(r)}</span></button></li>
				{/each}
			</ul>
			{#if rest.length > many}<button type="button" class="plain more" onclick={() => (many = Infinity)}>{rest.length - many} more</button>{/if}
		</div>
	{/if}
	{#if family}<Family {lab} head={w.head} />{/if}
</div>

<style>
	.detail { display: grid; gap: 0.6rem; padding: 0.2rem 0 1rem 1rem; margin-left: 0.1rem; border-left: 1.5px solid var(--accent); margin-bottom: 0.6rem; }
	table { width: auto; max-width: 44rem; border-collapse: collapse; font-size: 0.98rem; }
	th { padding: 0.1rem 1.2rem 0.1rem 0; color: var(--muted); font-weight: 400; text-align: left; }
	td { padding: 0.1rem 1.2rem 0.1rem 0; vertical-align: top; }
	.turn td { color: var(--accent); }
	.not { font-family: var(--font-text); }
	.end td { padding-top: 0.25rem; border-top: 1px solid var(--border-strong); }
	.end td + td { white-space: nowrap; }
	.ok { color: var(--ok); }
	.no { color: var(--bad); }
	p { margin: 0; }
	.about { display: grid; gap: 0.2rem; color: var(--muted); }
	.acts { display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 1.2rem; }
	.plain { padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
	.plain:hover { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
	.acts .plain, .more { color: var(--accent); }
	ul { margin: 0; padding: 0; list-style: none; }
	li button { display: grid; grid-template-columns: 7rem minmax(0, 1fr); gap: 0.8rem; width: 100%; padding: 0.1rem 0; border: 0; background: none; color: var(--ink); font: inherit; line-height: 1.35; text-align: left; cursor: pointer; }
	li button:hover .word-text { color: var(--accent); }
	@media (max-width: 700px) {
		.detail { padding-left: 0.7rem; }
		td, th { padding-right: 0.7rem; }
		li button { padding: 0.45rem 0; }
		.acts .plain, .more { min-height: 44px; }
	}
</style>
