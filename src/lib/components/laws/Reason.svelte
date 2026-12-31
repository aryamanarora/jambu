<script lang="ts">
	// The reason for one exception: what the lab suggests, and a line to write a better one.
	import { onDestroy, untrack } from 'svelte';
	import { today, type LabState, type Row } from '$lib/laws/labState.svelte';
	import { KINDS, kindNames, reasons } from '$lib/laws/verdict';

	let { lab, row }: { lab: LabState; row: Row } = $props();

	const saved = $derived(lab.noteOf(row));
	const own = $derived(!!lab.notes[row.word.id]); // written here, not given with the data
	const found = $derived.by(() => { void lab.tick; return lab.look(row); });
	const place = untrack(() => 'reason:' + row.word.id);
	const was = untrack(() => lab.typed<{ kind: string; note: string }>(place));
	let editing = $state(!!was);
	let kind = $state(was?.kind ?? '');
	let note = $state(was?.note ?? '');
	$effect(() => {
		if (editing) lab.typing[place] = { kind, note };
		else delete lab.typing[place];
	});
	onDestroy(() => { delete lab.typing[place]; });

	function edit() {
		kind = saved?.kind ?? found?.kind.split('+')[0] ?? '';
		note = saved?.note ?? '';
		editing = true;
	}
	function save() {
		if (!kind && !note.trim()) return;
		void lab.note(row.word.id, { kind, note: note.trim(), by: 'reader', date: today(), law: found?.why.devs.map((d) => d.law.id).join(';') ?? '' });
		editing = false;
	}
</script>

{#if editing}
	<form onsubmit={(e) => { e.preventDefault(); save(); }}>
		<select class="search-box" aria-label="Kind of exception" bind:value={kind}>
			<option value="">Kind…</option>
			{#each KINDS as [id, label] (id)}<option value={id}>{label}</option>{/each}
		</select>
		<!-- svelte-ignore a11y_autofocus (it opens when somebody asks for it) -->
		<input class="search-box" aria-label="The reason" placeholder="Why does it look like this?" bind:value={note} autofocus />
		<button class="btn primary" disabled={!kind && !note.trim()}>Save</button>
		<button type="button" class="btn" onclick={() => (editing = false)}>Cancel</button>
	</form>
{:else}
	<p>
		{#if saved}
			<span class="muted">Reason:</span> {kindNames(saved.kind)}{saved.kind && saved.note ? ', ' : ''}{saved.note} <span class="faint">({own ? 'noted ' + saved.date : 'suggested by ' + saved.by})</span>
			<button type="button" class="plain" onclick={edit}>Change</button>
			{#if own}<button type="button" class="plain" onclick={() => lab.note(row.word.id, null)}>Remove</button>{/if}
		{:else if found?.kind}
			<span class="muted">Reason found by the lab:</span> {kindNames(found.kind)}: {reasons(found, lab.inv).join('; ')}
			<button type="button" class="plain" onclick={edit}>Write another reason</button>
		{:else}
			<span class="muted">Unexplained{#if found}: <span class="word-text">{reasons(found, lab.inv).join('; ')}</span>{/if}</span>
			<button type="button" class="plain" onclick={edit}>Write a reason</button>
		{/if}
	</p>
{/if}

<style>
	p { margin: 0; }
	form { display: flex; flex-wrap: wrap; gap: 0.4rem; max-width: 46rem; }
	select { flex: 0 0 auto; width: auto; }
	input { flex: 1 1 14rem; width: auto; }
	.plain { margin-left: 0.6rem; padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
	.plain:hover { color: var(--plum-hover); text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
	.btn:disabled { opacity: 0.45; pointer-events: none; }
	@media (max-width: 960px) {
		.plain, .btn { min-height: 44px; }
	}
</style>
