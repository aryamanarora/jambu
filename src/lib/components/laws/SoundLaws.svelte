<script lang="ts">
	// The lab: the laws of a language in order on the left, on the right the words that they give,
	// what no law explains, and the exceptions that keep coming back.
	import { onMount, tick, untrack, type Snippet } from 'svelte';
	import { LabState, NOFILTER, reveal, type LabSource, type Snapshot, type Status } from '$lib/laws/labState.svelte';
	import Kept from './Kept.svelte';
	import LawList from './LawList.svelte';
	import WordList from './WordList.svelte';
	import ChangeList from './ChangeList.svelte';
	import OddList from './OddList.svelte';

	let { sources, lang, only, onplace, before, hold, extra }: {
		/** the families of languages that can be chosen */
		sources: LabSource[];
		lang: string;
		/** On the page of a language: the languages of these families that can be chosen there. The title above says what it is about. */
		only?: string[];
		/** told whenever the reader turns to another language or opens a law ('' for none) */
		onplace?: (lang: string, law: string) => void;
		/** where to begin: the place where the reader was before the page was loaded again, or a part of one */
		before?: Partial<Snapshot>;
		/** gets a function that says where the reader is */
		hold?: (take: () => Snapshot) => void;
		/** one more list beside the others */
		extra?: { label: string; list: Snippet<[LabState, (view: LabState['view']) => void]> };
	} = $props();
	// every family keeps its own place while another one is shown
	// svelte-ignore state_referenced_locally (the families of a page stay the same)
	const labs = new Map(sources.map((s) => [s.id, new LabState(s)]));
	const familyOf = (id: string) => (sources.find((s) => s.languages.some((l) => l.id === id)) ?? sources[0]).id;
	// svelte-ignore state_referenced_locally (later ones come from the buttons)
	let at = $state(familyOf(lang));
	const lab = $derived(labs.get(at)!);
	const source = $derived(lab.source);
	const choice = $derived(sources.map(({ id, from, languages }) => ({ id, from, languages: only ? languages.filter((l) => only.includes(l.id)) : languages })));
	const several = $derived(choice.reduce((sum, { languages }) => sum + languages.length, 0) > 1);
	let right = $state<HTMLElement>();

	onMount(() => {
		hold?.(() => ({ ...lab.snapshot(), y: Math.round(scrollY) }));
		void lab.start(lang, before);
		return () => labs.forEach((l) => l.stop());
	});
	$effect(() => {
		const { lang, open } = lab;
		if (lang) untrack(() => onplace?.(lang, open));
	});
	// back to the place, once there are words
	let there = false;
	$effect(() => {
		if (there || !lab.rows.length) return;
		there = true;
		void tick().then(() => { if (before?.y !== undefined) scrollTo(0, before.y); else if (before?.open) reveal(before.open); });
	});

	const tally = $derived.by(() => {
		void lab.tick;
		const n = { regular: 0, known: 0, open: 0, '': 0 };
		for (const row of lab.counted) n[lab.status(row)]++;
		return n;
	});
	const all = $derived(lab.counted.length);
	const fresh = $derived(lab.lines.length - all);
	const exceptions = $derived(all - tally.regular);
	const parts: [Status, string, string][] = [
		['regular', 'regular', 'The laws give exactly the attested word'],
		['known', 'exceptions with a reason', 'The word does not follow, and there is a reason for it'],
		['open', 'unexplained', 'Nothing in the lab explains why the word looks as it does']
	];
	const num = (n: number) => n.toLocaleString('en');
	const pct = (n: number) => (all ? Math.round((1000 * n) / all) / 10 : 0);

	function pick(id: string) {
		if (id === lab.lang) return;
		if (familyOf(id) !== at) {
			lab.rest();
			at = familyOf(id);
		}
		if (!lab.lang) void lab.start(id);
		else if (lab.lang !== id) void lab.show(id);
	}
	function show(status: Status) {
		const same = lab.view === 'words' && lab.filter.status === status && !lab.filter.law && !lab.filter.change;
		lab.filter = { ...NOFILTER, q: lab.filter.q, field: lab.filter.field, status: same ? '' : status };
		toList('words');
	}
	/** Shows one of the lists, and brings its top into view if the page has been scrolled past it. */
	function toList(view: typeof lab.view) {
		lab.view = view;
		requestAnimationFrame(() => {
			if (right && right.getBoundingClientRect().top < 0) right.scrollIntoView();
		});
	}
	const tabs = $derived<[typeof lab.view, string, string][]>([
		['laws', 'Laws', ''], ['words', 'Words', ''], ['changes', 'Unexplained', ' changes'], ['odd', 'Recurring', ' exceptions'],
		...(extra ? [['extra', extra.label, ''] as [typeof lab.view, string, string]] : [])
	]);
	const shown = $derived(lab.view === 'laws' ? 'words' : lab.view);
	/** *words* between asterisks are set as words */
	const inWords = (s: string) => s.split('*').map((text, i) => ({ text, word: i % 2 === 1 }));
	const books = $derived(Object.entries(lab.file.books));
</script>

<div class="lab">
	{#if !only}<h1>Sound laws</h1>{/if}
	<p class="lead">
		Every law runs on every {only && !several ? `${source.from} word` : 'old word'}, in order and without exceptions. What does not come out as attested is
		listed, with its reason or as unexplained. Change a law or write one, and see at once what it does.
	</p>

	{#if several}
		<div class="families">
			{#each choice as s (s.id)}
				<div class="langs" role="group" aria-label="{s.from} to">
					<span aria-hidden="true">{s.from} to</span>
					{#each s.languages as l (l.id)}
						<button type="button" aria-pressed={l.id === lab.lang} onclick={() => pick(l.id)}>{l.name}</button>
					{/each}
				</div>
			{/each}
		</div>
		<label class="one-lang">
			<span>{source.from} to</span>
			<select class="search-box" value={lab.lang} onchange={(e) => pick(e.currentTarget.value)}>
				{#each choice as s (s.id)}
					<optgroup label={s.from}>{#each s.languages as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</optgroup>
				{/each}
			</select>
		</label>
	{/if}
	{#if source.remark}
		<p class="remark">{source.remark.text} {#if source.remark.href}<a href={source.remark.href} target="_blank" rel="noopener">{source.remark.link}</a>{/if}</p>
	{/if}

	{#if lab.error}<p class="error" role="alert">{lab.error} <button type="button" class="plain" onclick={() => (lab.error = '')}>Close</button></p>{/if}

	{#if lab.loading && !all}
		<div class="loader-line" aria-label="Loading the words"></div>
	{:else}
		<div class="tally">
			{#each parts as [status, label, title] (status)}
				<button type="button" {title} class={status} aria-pressed={lab.filter.status === status} onclick={() => show(status)}>
					<b>{num(tally[status])}</b> {label} <span class="pct">{pct(tally[status])}%</span>
				</button>
			{/each}
			<span class="of">
				of {num(all)} {source.once ? 'old words found in it' : 'inherited words'}{#if fresh}, and
				<button type="button" class="plain" aria-pressed={lab.filter.fresh} onclick={() => { lab.filter = { ...NOFILTER, fresh: true }; toList('words'); }}>{num(fresh)} more</button> not in Jambu yet{/if}
			</span>
		</div>
		<div class="bar" aria-hidden="true">
			<i class="regular" style:width="{pct(tally.regular)}%"></i><i class="known" style:width="{pct(tally.known)}%"></i><i class="open" style:width="{pct(tally.open)}%"></i>
		</div>
		<p class="state" aria-live="polite">
			{#if lab.testing}Running the laws…{:else if lab.explained < 1 && exceptions}Looking for the reasons, {Math.round(lab.explained * 100)}% done{:else}&nbsp;{/if}
		</p>

		<Kept {lab} />

		<div class="tabs" role="tablist">
			{#each tabs as [id, label, rest] (id)}
				<button type="button" role="tab" class={id} aria-selected={lab.view === id} class:here={shown === id} onclick={() => toList(id)}>{label}{#if rest}<span class="rest">{rest}</span>{/if}</button>
			{/each}
		</div>

		<div class="cols" class:laws-only={lab.view === 'laws'}>
			<section class="left" aria-label="Laws">{#key at}<LawList {lab} {toList} />{/key}</section>
			<section class="right" bind:this={right} aria-label={tabs.find((t) => t[0] === shown)?.[1]}>
				{#key at}
					{#if shown === 'words'}<WordList {lab} {toList} />
					{:else if shown === 'changes'}<ChangeList {lab} {toList} />
					{:else if shown === 'odd'}<OddList {lab} {toList} />
					{:else}{@render extra?.list(lab, toList)}{/if}
				{/key}
			</section>
		</div>

		<details class="how">
			<summary>How the words are tested</summary>
			<div>
				{#each source.how as text}
					<p>{#each inWords(text) as p}{#if p.word}<i class="word-text">{p.text}</i>{:else}{p.text}{/if}{/each}</p>
				{/each}
				<p>
					For each word that does not come out right, the lab looks for the smallest account: one or two laws that it does not follow, or one or two recurring
					exceptions. What is left after that is unexplained. A reason that you write yourself counts more than one that the lab has found.
				</p>
			</div>
		</details>
		{#if books.length}
			<details class="how">
				<summary>The books that the laws refer to</summary>
				<div>
					<p>The number after § is a paragraph of the book, the one after p. a page. Where there is a free scan, the number opens it at that place. Claude has looked the places up.</p>
					<dl>
						{#each books as [name, { title, scan, pages }] (name)}<dt>{name}</dt><dd>{#if scan}<a href={scan.replace('{}', pages[1] ?? '1')} target="_blank" rel="noopener">{title}</a>{:else}{title}{/if}</dd>{/each}
					</dl>
				</div>
			</details>
		{/if}
	{/if}
</div>

<style>
	.lab { font-variant-numeric: lining-nums tabular-nums; }
	h1 { margin-top: 0.9rem; }
	.lead { max-width: 62rem; margin: 0.2rem 0 0.9rem; font-size: 1.05rem; }
	.families { display: grid; gap: 0.15rem; margin-bottom: 0.8rem; }
	.langs { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.2rem 1.1rem; font-size: 1.15rem; }
	.langs span, .one-lang span { color: var(--muted); }
	.one-lang { display: none; }
	.remark { max-width: 62rem; margin: 0 0 0.8rem; }
	.langs button, .tally button, .tabs button, .plain {
		padding: 0; border: 0; background: none; color: var(--ink); font: inherit; cursor: pointer;
	}
	.langs button { padding: 0.15rem 0; border-bottom: 1.5px solid transparent; }
	.langs button:hover, .tally button:hover, .tabs button:hover { color: var(--accent); }
	.langs button[aria-pressed='true'] { color: var(--accent); border-color: var(--accent); }
	.plain { color: var(--accent); }
	.error { color: var(--bad); }
	.tally { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.3rem 1.6rem; }
	.tally > button { padding: 0.2rem 0; border-bottom: 1.5px solid transparent; text-align: left; }
	.tally > button::before { content: ''; display: inline-block; width: 0.6em; height: 0.6em; margin-right: 0.4em; background: var(--c); }
	.tally b { font-weight: 600; font-size: 1.15rem; }
	.tally [aria-pressed='true'] { border-color: var(--accent); color: var(--accent); }
	.pct, .of { color: var(--muted); }
	.of .plain { color: var(--accent); }
	.of { margin-left: auto; }
	.regular { --c: var(--ink); }
	.known { --c: #a79fad; }
	.open { --c: var(--accent); }
	.bar { display: flex; height: 5px; margin-top: 0.45rem; background: var(--clade-empty); }
	.bar i { background: var(--c); }
	.state { margin: 0.2rem 0 0; color: var(--muted); font-size: 0.92rem; }
	.tabs { display: flex; gap: 1.5rem; margin: 0.5rem 0 0; border-bottom: 1px solid var(--border-strong); font-size: 1.05rem; }
	.tabs button { padding: 0.35rem 0; margin-bottom: -1px; border-bottom: 1.5px solid transparent; }
	.cols { min-width: 0; }
	.left, .right { min-width: 0; }
	.right { scroll-margin-top: 0.5rem; }
	.how { margin-top: 2.2rem; border-top: 1px solid var(--border); padding-top: 0.8rem; }
	.how + .how { margin-top: 0.8rem; }
	.how summary { cursor: pointer; }
	.how div { max-width: 46rem; }
	.how dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.3rem 1rem; margin: 0; }
	.how dd { margin: 0; }

	@media (min-width: 961px) {
		.tabs { margin-left: calc(26rem + 2.5rem); }
		.tabs .laws { display: none; }
		.tabs .here { color: var(--accent); border-color: var(--accent); }
		.cols { display: grid; grid-template-columns: 26rem minmax(0, 1fr); gap: 2.5rem; align-items: start; }
		/* the laws stay in view beside a long list of words */
		.left { position: sticky; top: var(--bar); max-height: calc(100dvh - var(--bar)); overflow-y: auto; margin-top: -2.4rem; padding-right: 0.4rem; scrollbar-width: thin; }
	}
	@media (max-width: 960px) {
		.tabs { justify-content: space-between; gap: 0.9rem; overflow-x: auto; scrollbar-width: none; }
		.tabs button { flex: none; min-height: 44px; }
		.tabs [aria-selected='true'] { color: var(--accent); border-color: var(--accent); }
		.cols:not(.laws-only) .left, .cols.laws-only .right { display: none; }
		.of { margin-left: 0; }
	}
	@media (max-width: 420px) { .tabs { gap: 0.55rem; font-size: 1rem; } }
	@media (max-width: 560px) { .rest { display: none; } }
	@media (max-width: 640px) {
		/* the names of all languages would fill the screen of a phone */
		.families { display: none; }
		.one-lang { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.8rem; font-size: 1.1rem; }
		.one-lang select { flex: 1; min-width: 0; }
		.tally { display: grid; gap: 0; }
		.tally > button { min-height: 40px; justify-self: start; }
	}
</style>
