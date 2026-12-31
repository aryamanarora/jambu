<script lang="ts">
	// The laws of the chosen language in their order. One of them can be unfolded, read and changed.
	import type { LabState } from '$lib/laws/labState.svelte';
	import type { Law } from '$lib/laws/laws';
	import LawEditor from './LawEditor.svelte';

	let { lab, toList }: { lab: LabState; toList: (view: LabState['view']) => void } = $props();

	const counts = $derived.by(() => { void lab.tick; return lab.counts(); });
	const groups = $derived.by(() => {
		const out: { id: string; name: string; date: string; laws: { law: Law; n: number }[] }[] = [];
		lab.laws.forEach((law, i) => {
			const last = out[out.length - 1];
			if (last?.id === law.stage) last.laws.push({ law, n: i + 1 });
			else {
				const s = lab.file.stages.find((x) => x.id === law.stage);
				out.push({ id: law.stage, name: s?.name ?? '', date: s?.date ?? '', laws: [{ law, n: i + 1 }] });
			}
		});
		return out;
	});
	const num = (n: number) => (n ? n.toLocaleString('en') : '');
	const lines = (law: Law) => law.text.split('\n').map((l) => l.replace(/\s;.*$/, '').trim()).filter(Boolean);

	function write() {
		const last = lab.laws[lab.laws.length - 1];
		lab.draft = { id: '', after: last?.id ?? '', odd: false, name: '', note: '', text: '' };
	}
	const names = { new: 'new', changed: 'changed', '': '' };
</script>

<div class="head">
	<h2>The laws, in order</h2>
	{#if !lab.draft}<button type="button" class="btn primary" onclick={write}>Write a law</button>{/if}
</div>
{#if lab.draft}
	{#key lab.draft}<div class="draft"><LawEditor {lab} law={null} draft={lab.draft} {toList} /></div>{/key}
{/if}

<div class="labels" aria-hidden="true"><span>words changed</span><span>not followed</span></div>
<ol>
	{#each groups as g (g.id + g.laws[0].law.id)}
		<li class="stage"><i>{g.name}</i><span>{g.date}</span></li>
		{#each g.laws as { law, n } (law.id)}
			{@const c = counts.get(law.id)}
			{@const is = lab.changed(law.id)}
			<li class:open={lab.open === law.id} id="law-{law.id}">
				<button type="button" class="law" aria-expanded={lab.open === law.id} onclick={() => (lab.open = lab.open === law.id ? '' : law.id)}>
					<span class="n">{n}</span>
					<span class="name" class:off={law.off}>{law.name}{#if is}<em>{names[is]}</em>{/if}{#if law.off}<em>switched off</em>{/if}</span>
					<span class="c" title="Words that this law changes">{num(c?.changes ?? 0)}</span>
					<span class="c x" title="Words that do not follow it">{num(c?.breaks ?? 0)}</span>
					<span class="f word-text">{lines(law)[0]}{#if lines(law).length > 1}<span class="more">{' '}and {lines(law).length - 1} more</span>{/if}</span>
				</button>
				{#if lab.open === law.id}
					{#key law}<LawEditor {lab} {law} draft={null} {toList} changes={c?.changes ?? 0} breaks={c?.breaks ?? 0} />{/key}
				{/if}
			</li>
		{/each}
	{/each}
</ol>

<style>
	.head { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; min-height: 2.4rem; }
	h2 { margin: 0; font-size: 1.05rem; }
	.draft { margin: 0.6rem 0 1rem; }
	.labels { display: flex; justify-content: flex-end; gap: 0.8rem; padding-top: 0.4rem; color: var(--faint); font-size: 0.85rem; }
	.labels span { width: 3.4rem; text-align: right; line-height: 1.1; }
	ol { margin: 0; padding: 0; list-style: none; }
	.stage { display: flex; justify-content: space-between; gap: 1rem; padding: 0.9rem 0 0.25rem; border-bottom: 1px solid var(--rule); font-size: 1rem; }
	.stage span { color: var(--muted); font-size: 0.92rem; }
	li:not(.stage) { border-bottom: 1px solid var(--border); }
	.law {
		display: grid; grid-template-columns: 1.7rem minmax(0, 1fr) 3.4rem 3.4rem; column-gap: 0.4rem; width: 100%;
		padding: 0.32rem 0; border: 0; background: none; color: var(--ink); font: inherit; line-height: 1.3; text-align: left; cursor: pointer;
	}
	.law:hover .name, .open > .law .name { color: var(--accent); }
	.n { color: var(--faint); font-size: 0.92rem; }
	.name em { margin-left: 0.5em; color: var(--accent); font-size: 0.9rem; }
	.off { color: var(--faint); text-decoration: line-through; text-decoration-thickness: 1px; }
	.off em { display: inline-block; text-decoration: none; }
	.c { text-align: right; color: var(--muted); }
	.x { color: var(--ink); }
	.f { grid-column: 2 / -1; overflow: hidden; color: var(--muted); font-size: 0.92rem; text-overflow: ellipsis; white-space: nowrap; }
	.more { font-family: var(--font-text); color: var(--faint); }
	@media (max-width: 960px) {
		.law { padding: 0.5rem 0; }
		.head { padding-top: 0.8rem; }
	}
</style>
