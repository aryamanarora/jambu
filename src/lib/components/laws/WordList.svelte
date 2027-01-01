<script lang="ts">
	// The words of the language with what the laws give for them. A search with single fields stands
	// apart above the list; a row unfolds into its derivation, step by step.
	import { NOFILTER, type Field, type LabState, type Status } from '$lib/laws/labState.svelte';
	import { afterRoot, headword, newWord, oldWord, starred } from '$lib/laws/language';
	import { KINDS, brief, kindNames, levelled, reasons } from '$lib/laws/verdict';
	import WordDetail from './WordDetail.svelte';

	let { lab, toList }: { lab: LabState; toList: (view: LabState['view']) => void } = $props();

	const PAGE = 60;
	let many = $state(PAGE);
	const rows = $derived.by(() => { void lab.tick; void lab.notes; return lab.shown(lab.filter); });
	$effect(() => { void lab.filter; void lab.lang; many = PAGE; });

	const law = $derived(lab.filter.law ? [...lab.laws, ...lab.odd].find((l) => l.id === lab.filter.law) : null);
	const set = (patch: Partial<typeof lab.filter>) => (lab.filter = { ...lab.filter, ...patch });
	const num = (n: number) => n.toLocaleString('en');
	const suffix = (label: string) => (label.startsWith('-') ? 'with ' : '') + label;
	const spell = (w: number[]) => lab.inv.spell(w);
	const FIELDS: [Field, string][] = [['any', 'everything'], ['old', 'old word'], ['word', 'later word'], ['meaning', 'meaning']];
	const STATES: Record<Status, string> = { regular: 'regular', known: 'with a reason', open: 'unexplained', '': '' };
	let wait: ReturnType<typeof setTimeout> | undefined;
	const hasFilter = $derived(!!(lab.filter.q || lab.filter.status || lab.filter.kind || lab.filter.law || lab.filter.change || lab.filter.fresh));
	const into = $derived(lab.info?.name ?? '');
</script>

<div class="search">
	<input class="search-box q" type="search" aria-label="Search the words" placeholder="Search, for example {lab.source.example} or fire" value={lab.filter.q}
		oninput={(e) => { const q = e.currentTarget.value; clearTimeout(wait); wait = setTimeout(() => set({ q }), 160); }} />
	<label>in <select class="search-box" value={lab.filter.field} onchange={(e) => set({ field: e.currentTarget.value as Field })}>
		{#each FIELDS as [id, label] (id)}<option value={id}>{label}</option>{/each}</select></label>
	<label>reason <select class="search-box" value={lab.filter.kind} onchange={(e) => set({ kind: e.currentTarget.value })}>
		<option value="">any</option>{#each KINDS as [id, label] (id)}<option value={id}>{label.toLowerCase()}</option>{/each}</select></label>
</div>

<p class="found">
	<b>{num(rows.length)}</b> {lab.filter.status === 'known' ? '' : STATES[lab.filter.status]} {lab.source.once ? 'old ' : ''}{rows.length === 1 ? 'word' : 'words'} {lab.filter.status === 'known' ? 'with a reason' : ''}
	{#if law}{lab.filter.how === 'changes' ? 'changed by' : lab.filter.how === 'breaks' ? 'that do not follow' : 'with'} “{law.name}”{/if}
	{#if lab.filter.change}with <span class="word-text">{lab.filter.change}</span>{/if}
	{#if lab.filter.fresh}not in Jambu yet{/if}
	{#if hasFilter}<button type="button" class="plain" onclick={() => (lab.filter = { ...NOFILTER })}>Show all words</button>{/if}
</p>

{#if rows.length}
	<div class="table">
		<div class="row head" aria-hidden="true"><span>{lab.source.from}</span><span>by the laws</span><span>{into}</span><span>reason</span></div>
		{#each rows.slice(0, many) as row (row.word.id)}
			{@const w = row.word}
			{@const v = (void lab.tick, lab.look(row))}
			{@const note = lab.noteOf(row)}
			{@const status = lab.status(row)}
			{@const end = lab.source.roots && w.whole ? afterRoot(w.whole, w.form) : ''}
			{@const old = headword(w.head)}
			{@const rest = w.head.root === undefined ? '' : afterRoot(old, w.head.root)}
			{@const sign = w.whole?.match(/^[√*]/)?.[0] ?? ''}
			{@const [first, infinitive] = row.forms}
			<div class="item" class:open={lab.word === w.id}>
				<button type="button" class="row" aria-expanded={lab.word === w.id} onclick={() => (lab.word = lab.word === w.id ? '' : w.id)}>
					<span class="old"><span class="word-text">{rest ? old.slice(0, -rest.length) : old}<span class="end">{rest}</span></span>{#if w.head.from}<span class="suffix">{' '}{w.head.from.replace('Proto-', '')}</span>{/if}{#if rest === null}<span class="suffix">{w.head.from ? ', ' : ' '}read as <span class="word-text">{oldWord(w.head, w.head.root)}-</span></span>{/if}{#if first.reading.basis.label}<span class="suffix">{' '}{suffix(first.reading.basis.label)}</span>{/if}{#if infinitive}<span class="suffix">, <span class="word-text">{infinitive.reading.basis.form}</span></span>{/if}
						{#if w.head.fresh || w.head.proposed}<span class="suffix">{w.head.fresh ? 'new set' : 'proposed'}</span>{/if}
						{#if w.head.gloss}<span class="muted">‘{brief(w.head.gloss)}’</span>{/if}</span>
					<span class="out word-text">{#each row.forms as { out, ok }, i}{i ? ', ' : ''}<span class:same={ok}>{spell(out)}{lab.source.roots ? '-' : ''}</span>{/each}</span>
					<span class="new" data-how={starred(w) ? 'reconstructed' : 'attested'}>{#each row.forms as { reading, out, ok }, i}{i ? ', ' : ''}<span class="word-text">{#if !ok}{sign}{#each lab.marked(out, reading.target) as bit}{#if bit.odd}<u>{bit.text}</u>{:else}{bit.text}{/if}{/each}{reading.rest}{:else if reading.as}{sign}{spell(reading.target)}{:else}{sign ? newWord(w) : w.form}{/if}{#if end}<span class="end">{end}</span>{/if}</span>{/each}{#if first.reading.as && !infinitive}<span class="suffix">{' '}(<span class="word-text">{newWord(w)}</span>)</span>{/if}{#if end === null}<span class="suffix">{' '}in <span class="word-text">{w.whole}</span></span>{/if}
						{#if w.gloss && w.gloss !== w.head.gloss}<span class="muted">‘{brief(w.gloss)}’</span>{/if}</span>
					<span class="why {status}" class:half={levelled(row.forms)}>
						{#if row.r.ok}{row.r.open ? 'fits, one vowel is open' : 'regular'}{#if levelled(row.forms)}; <span class="muted">{levelled(row.forms)}</span>{/if}
						{:else if note}{kindNames(note.kind)}{note.kind && note.note ? ': ' : ''}{note.note}
						{:else if v?.kind}{kindNames(v.kind)}: <span class="muted">{reasons(v, lab.inv).join('; ')}</span>
						{:else if v}<span class="word-text">{reasons(v, lab.inv).join('; ')}</span>{/if}
					</span>
				</button>
				{#if lab.word === w.id}<WordDetail {lab} {row} {toList} />{/if}
			</div>
		{/each}
	</div>
	{#if rows.length > many}
		<p class="more"><button type="button" class="btn" onclick={() => (many += PAGE * 2)}>Show more</button> <span class="muted">{num(many)} of {num(rows.length)}</span></p>
	{/if}
{:else if !lab.testing}
	<p class="muted">{lab.explained < 1 ? 'Nothing yet; the reasons are still being looked for.' : 'No word fits this search.'}</p>
{/if}

<style>
	.search { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; margin: 0.9rem 0 0.4rem; padding-bottom: 0.9rem; border-bottom: 1px solid var(--border); }
	.search .q { flex: 1 1 15rem; width: auto; }
	.search label { display: flex; align-items: center; gap: 0.4rem; color: var(--muted); }
	.search select { width: auto; min-width: 0; }
	.found { margin: 0.7rem 0 0.4rem; }
	.found b { font-weight: 600; }
	.plain { margin-left: 0.7rem; padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
	.plain:hover { text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
	.table { border-top: 1px solid var(--rule); border-bottom: 1px solid var(--rule); }
	.row {
		display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 0.7fr) minmax(0, 1.15fr) minmax(0, 1.5fr); gap: 0.9rem; width: 100%;
		padding: 0.3rem 0; border: 0; background: none; color: var(--ink); font: inherit; line-height: 1.35; text-align: left;
	}
	button.row { cursor: pointer; }
	.head { border-bottom: 1px solid var(--rule); color: var(--muted); font-size: 0.95rem; }
	.item + .item { border-top: 1px solid var(--border); }
	.item:hover .old .word-text, .open .old .word-text { color: var(--accent); }
	.row span { overflow-wrap: anywhere; }
	.suffix { color: var(--faint); font-size: 0.92rem; }
	.same, .end { color: var(--faint); }
	u { color: var(--accent); text-decoration: none; }
	.why.regular { color: var(--faint); }
	.why.open { color: var(--accent); }
	.more { margin-top: 0.8rem; }
	@media (max-width: 700px) {
		.search label { flex: 1 1 40%; }
		.search select { flex: 1 1 auto; }
		.search .q { flex-basis: 100%; }
		.head { display: none; }
		.row { grid-template-columns: minmax(0, 1fr) auto; gap: 0.05rem 0.8rem; padding: 0.5rem 0; }
		.old { grid-column: 1 / -1; }
		.out::before { content: 'by the laws '; color: var(--muted); font-family: var(--font-text); font-size: 0.92rem; }
		.out { grid-column: 1; grid-row: 2; }
		.new { grid-column: 1 / -1; grid-row: 3; }
		.new::before { content: attr(data-how) ' '; color: var(--muted); font-size: 0.92rem; }
		.why { grid-column: 1 / -1; }
		.why.regular:not(.half) { grid-column: 2; grid-row: 2; }
	}
</style>
