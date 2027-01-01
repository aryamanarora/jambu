<script lang="ts">
	// One law at the side of a word's page: what it says, and its formula to change, or an empty one for a
	// new law. The words of the page follow while somebody types, and once the law is kept all others do.
	import { onDestroy, untrack } from 'svelte';
	import Card from '$lib/components/Card.svelte';
	import { freeId } from '$lib/laws/changes';
	import { shapeOf } from '$lib/laws/derive';
	import { lawsOf, parseLaw, type Law } from '$lib/laws/laws';
	import { lawHref } from '$lib/laws/site';
	import { quotes } from '$lib/laws/verdict';
	import type { Moved, Part } from '$lib/laws/wordLab.svelte';
	import Cited from './Cited.svelte';
	import Formula from './Formula.svelte';

	let { part, law, onclose }: {
		part: Part;
		/** null for a new one */
		law: Law | null;
		onclose: () => void;
	} = $props();

	// a card stands for one law, so what is typed starts from it once
	const was = untrack(() => ({ text: law?.text.trim() ?? '', off: !!law?.off }));
	const laws = untrack(() => part.kept.laws.filter(({ stage }) => stage !== 'cut'));
	let text = $state(was.text);
	let off = $state(was.off);
	let name = $state('');
	let sel = $state(''); // the language of a new law, or '' for all
	let after = $state(laws.at(-1)?.id ?? '');
	const head = untrack((): Partial<Law> => law ?? { id: freeId('law', part.files) });
	const parsed = $derived(parseLaw(text, { ...head, off, ...(law ? {} : { name: name.trim() || 'A new law', sel }) }, part.fam));
	const usable = $derived(!parsed.errors.length && parsed.lines.length > 0);
	const dirty = $derived(text.trim() !== was.text || off !== was.off);

	let wait: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const tried = dirty && usable ? parsed : null, place = law ? null : after;
		clearTimeout(wait);
		wait = setTimeout(() => part.try(tried, place), 150);
	});
	onDestroy(() => {
		clearTimeout(wait);
		part.try(null);
	});
	async function keep() {
		if (!dirty || !usable) return;
		part.try(parsed, law ? null : after);
		await part.keep();
		onclose();
	}
	function undo() {
		text = was.text;
		off = was.off;
	}
	async function reset() {
		await part.reset(law!.id);
		onclose();
	}

	const { inv } = untrack(() => part.fam);
	/** Words of one language that come out as the same form stand together: cale (calṇā, calnā). */
	function linesOf(words: Moved[]) {
		const all = new Map<string, { lang: string; text: string; more: string[]; now: string }>();
		for (const { column, word } of words) {
			const [text, more] = shapeOf(word, inv), now = word.r.ok ? '' : inv.spell(word.r.out), same = [column.lang, text, now].join(' ');
			const line = all.get(same) ?? all.set(same, { lang: column.name, text, more: [], now }).get(same)!;
			if (more && !line.more.includes(more)) line.more.push(more);
		}
		return [...all.values()];
	}
	const effects = $derived.by(() => {
		const to = (ok: boolean, before: boolean) => linesOf(part.moved.filter((m) => m.word.r.ok === ok && m.before.r.ok === before));
		const all: [title: string, lines: ReturnType<typeof linesOf>][] = [['Now regular', to(true, false)], ['No longer regular', to(false, true)], ['Still an exception', to(false, false)], ['Still regular', to(true, true)]];
		return all.filter(([, lines]) => lines.length);
	});
	const places = $derived(law ? part.source.languages.filter(({ id }) => part.kept.langs[id] && lawsOf(part.kept, id).some((one) => one.id === law.id)) : []);
</script>

<Card label={law?.name ?? 'A new law'} {onclose}>
	{#snippet title()}<span class="name">{law?.name ?? 'A new law'}</span>{/snippet}
	<div class="one">
		{#if law}
			{#if law.note}<p>{quotes(law.note)}</p>{/if}
			<p class="muted"><Cited reference={law.ref} books={part.kept.books} /></p>
		{:else}
			<p>It runs on every old word and has no exceptions. Words that do not fit it are listed as such.</p>
			<label>What happens <input class="search-box" bind:value={name} placeholder="p becomes v between vowels" /></label>
		{/if}
		<Formula bind:text errors={parsed.errors} fam={part.fam} keys={part.source.keys} onkeep={keep} />
		{#if !law}
			<label>In
				<select class="search-box" bind:value={sel}>
					<option value="">all languages</option>
					{#each part.words as { info } (info.id)}<option value={info.id}>{info.name}</option>{/each}
				</select>
			</label>
			<label>Its place is after
				<select class="search-box" bind:value={after}>
					<option value="">— before all others</option>
					{#each sel ? lawsOf(part.kept, sel) : laws as one (one.id)}<option value={one.id}>{one.name}</option>{/each}
				</select>
			</label>
		{/if}

		{#if part.trial}
			<div class="effect" aria-live="polite">
				{#each effects as [title, lines] (title)}
					<p>{title}</p>
					{#each lines as { lang, text, more, now }}
						<p class="line"><span class="muted">{lang}</span> <span><span class="word-text">{text}</span>{#if more.length}{' '}<span class="muted word-text">({more.join(', ')})</span>{/if}</span> <span class="muted word-text">{now}</span></p>
					{/each}
				{:else}
					<p class="muted">The words of this page stay as they are.</p>
				{/each}
				{#if effects.some(([, lines]) => lines.some(({ now }) => now))}<p class="muted">At the right stands what the laws give.</p>{/if}
			</div>
		{/if}
		<p class="acts">
			{#if dirty}
				<button type="button" class="btn primary" disabled={!usable} onclick={keep}>{law ? 'Keep the change' : 'Keep the law'}</button>
				<button type="button" class="btn" onclick={undo}>Undo</button>
			{:else if law}
				<button type="button" class="btn" onclick={() => (off = !off)}>{off ? 'Switch it on' : 'Try without it'}</button>
				{#if part.changeOf(law.id)}<button type="button" class="btn" onclick={reset}>Back to the law as it was</button>{/if}
			{/if}
		</p>
		{#if dirty}<p class="muted">What you keep stays {part.source.place} and holds for all words.</p>{/if}
		{#if law && places.length}
			<p class="muted">All its words in {#each places as { id, name }, i (id)}{i ? ', ' : ''}<a href={lawHref(id, law.id)}>{name}</a>{/each}</p>
		{/if}
	</div>
</Card>

<style>
	.one { display: grid; gap: 0.55rem; margin-top: 0.3rem; }
	.one > p, .effect p { margin: 0; }
	.name { line-height: 1.3; }
	label { display: grid; gap: 0.15rem; color: var(--muted); font-size: 0.95rem; }
	input, select { width: 100%; }
	.effect { padding-left: 0.7rem; border-left: 1.5px solid var(--accent); }
	.line { display: grid; grid-template-columns: 5.6rem minmax(0, 1fr) auto; gap: 0 0.6rem; line-height: 1.45; }
	.acts { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.acts:empty { display: none; }
	.btn:disabled { opacity: 0.45; pointer-events: none; }
	@media (max-width: 960px) { .btn { min-height: 44px; } }
</style>
