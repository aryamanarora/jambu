<script lang="ts">
	// Exceptions that keep coming back: each one a change that some words show and others do not. They
	// never apply by themselves. Where two outcomes compete, the numbers show how close it is.
	import { placeOf } from '$lib/laws/explain';
	import type { LabState } from '$lib/laws/labState.svelte';
	import type { Law } from '$lib/laws/laws';
	import { kindName } from '$lib/laws/verdict';
	import LawEditor from './LawEditor.svelte';

	let { lab, toList }: { lab: LabState; toList: (view: LabState['view']) => void } = $props();

	const counts = $derived.by(() => { void lab.tick; return lab.counts(); });
	const list = $derived([...lab.odd].map((law) => ({ law, n: counts.get(law.id)?.breaks ?? 0, not: lab.against.get(law.id) })).sort((a, b) => b.n - a.n));
	$effect(() => { void lab.rows; void lab.countAgainst(); });
	const lines = (law: Law) => law.text.split('\n').map((l) => l.replace(/\s;.*$/, '').trim()).filter(Boolean);
	const num = (n: number) => n.toLocaleString('en');

	/** Opens it as a law: the wording is tried on all words, and only kept if somebody says so. */
	function asLaw(law: Law) {
		const { how, at } = placeOf(law, lab.laws, lab.file.laws);
		const after = how === 'after' ? at : at - 1;
		lab.draft = { id: '', after: after >= 0 ? lab.laws[after].id : '', odd: false, name: law.name, note: law.note, text: law.text.trim() };
		toList('laws');
		window.scrollTo({ top: 0 });
	}
</script>

<p class="intro">
	Changes that some words show and others do not, so that they are no laws. The lab only tries them on words that do not come out right. The second number counts the
	regular words in which the same change could have happened and did not. Where it is close, the choice of the law is open.
</p>
<ol>
	<li class="head" aria-hidden="true"><span></span><span class="r">words</span><span class="r">against</span></li>
	{#each list as { law, n, not } (law.id)}
		{@const is = lab.changed(law.id)}
		<li id="law-{law.id}">
			<button type="button" class="row" aria-expanded={lab.open === law.id} onclick={() => (lab.open = lab.open === law.id ? '' : law.id)}>
				<span class="name">{law.name} <span class="kind">{kindName(law.kind ?? '').toLowerCase()}</span>{#if is}<em>{is}</em>{/if}</span>
				<span class="r">{num(n)}</span><span class="r muted">{not === undefined ? '' : num(not)}</span>
				<span class="f word-text">{#if law.text.trim()}{lines(law).join('  ·  ')}{:else}<span class="not">does not follow “{lab.laws[placeOf(law, lab.laws).at]?.name ?? ''}”</span>{/if}</span>
			</button>
			{#if lab.open === law.id}
				<div class="one">
					{#key law}<LawEditor {lab} {law} draft={null} {toList} breaks={n} />{/key}
					{#if law.text.trim()}<p><button type="button" class="plain" onclick={() => asLaw(law)}>Try it as a law</button></p>{/if}
				</div>
			{/if}
		</li>
	{/each}
</ol>

<style>
	.intro { max-width: 46rem; margin: 0.9rem 0; }
	ol { margin: 0; padding: 0; border: solid var(--rule); border-width: 1px 0; list-style: none; }
	li + li { border-top: 1px solid var(--border); }
	.row, .head { display: grid; grid-template-columns: minmax(0, 1fr) 4rem 4.5rem; gap: 0 0.9rem; width: 100%; padding: 0.3rem 0; }
	.head { color: var(--muted); font-size: 0.95rem; }
	.row { border: 0; background: none; color: var(--ink); font: inherit; line-height: 1.35; text-align: left; cursor: pointer; }
	.row:hover .name, [aria-expanded='true'] .name { color: var(--accent); }
	.kind { margin-left: 0.4em; color: var(--muted); font-size: 0.92rem; }
	em { margin-left: 0.4em; color: var(--accent); font-size: 0.92rem; }
	.r { text-align: right; }
	.not { font-family: var(--font-text); }
	.f { grid-column: 1 / -1; overflow: hidden; color: var(--muted); font-size: 0.95rem; text-overflow: ellipsis; white-space: nowrap; }
	.one { max-width: 34rem; margin-bottom: 0.8rem; padding-left: 1rem; border-left: 1.5px solid var(--accent); }
	.one p { margin: 0; }
	.plain { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
	.plain:hover { text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
	@media (max-width: 960px) { .row { padding: 0.5rem 0; } .plain { min-height: 44px; } }
</style>
