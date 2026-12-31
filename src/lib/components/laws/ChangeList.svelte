<script lang="ts">
	// What no law explains, sorted by the change of sound. A change that comes up often may be a law
	// that is missing, so each one can be tried as a law or put among the recurring exceptions.
	import { NOFILTER, type Around, type Change, type LabState } from '$lib/laws/labState.svelte';
	import { oldWord } from '$lib/laws/language';
	import { KINDS, type Note } from '$lib/laws/verdict';

	let { lab, toList }: { lab: LabState; toList: (view: LabState['view']) => void } = $props();

	const changes = $derived.by(() => { void lab.tick; void lab.notes; return lab.openChanges(); });
	let open = $state('');
	let many = $state(60);
	let kind = $state<Note['kind']>('sporadic');
	let name = $state('');
	const num = (n: number) => n.toLocaleString('en');
	const sound = (c: Change, side: 'from' | 'to') => c[side].map((x) => lab.inv.names[x]).join(' ') || '∅';

	function asLaw(c: Change, place = '') {
		lab.draft = { id: '', after: lab.laws[lab.laws.length - 1]?.id ?? '', odd: false, name: '', note: '', text: c.name + (place ? ' / ' + place : '') };
		toList('laws');
		window.scrollTo({ top: 0 });
	}
	function asOdd(c: Change) {
		const title = name.trim() || c.name;
		void lab.put({ ...lab.parse(c.name, { id: lab.freeId(title === c.name ? 'change' : title), name: title, sel: lab.lang, kind, ref: '', place: '' }) });
		name = '';
		open = '';
	}
	function words(c: Change) {
		lab.filter = { ...NOFILTER, status: 'open', change: c.name };
		toList('words');
	}
</script>

{#snippet place(c: Change, a: Around)}
	<tr><td class="word-text">{a.l} _ {a.r}</td><td class="r">{a.n}</td><td class="r">{num(a.kept)}</td>
		<td><button type="button" class="plain" onclick={() => asLaw(c, `${a.l} _ ${a.r}`)}>Try as a law here</button></td></tr>
{/snippet}

<p class="intro">
	What is left in the unexplained words after the laws and the recurring exceptions, by change of sound. One that keeps coming up in the same surroundings may be a law
	that is missing.
	{#if lab.explained < 1}<span class="muted">The lab is still looking, the numbers grow.</span>{/if}
</p>
{#if changes.length}
	<ol>
		{#each changes.slice(0, many) as c (c.name)}
			<li>
				<button type="button" class="row" aria-expanded={open === c.name} onclick={() => { open = open === c.name ? '' : c.name; name = ''; }}>
					<span class="change word-text">{sound(c, 'from')} > {sound(c, 'to')}</span>
					<span class="n">{num(c.rows.length)}</span>
					<span class="ex">{#each c.rows.filter((_, i) => i % Math.max(1, Math.floor(c.rows.length / 3)) === 0).slice(0, 3) as row, i}{i ? ', ' : ''}<span class="word-text">{oldWord(row.word.head)} > {row.word.form}</span>{/each}</span>
				</button>
				{#if open === c.name}
					{@const around = lab.surroundings(c)}
					<div class="one">
						<table>
							<thead><tr><th>between</th><th class="r">changed</th><th class="r">kept in regular words</th><th></th></tr></thead>
							<tbody>
								{#each around.kinds.slice(0, 4) as a}{@render place(c, a)}{/each}
								{#each around.sounds.slice(0, 6) as a}{@render place(c, a)}{/each}
							</tbody>
						</table>
						<p class="muted">V is any vowel, C any consonant, # the edge of the word.{#if around.sounds.length > 6} {around.sounds.length - 6} more pairs of sounds are not shown.{/if}</p>
						<p class="acts">
							<button type="button" class="plain" onclick={() => words(c)}>{c.rows.length === 1 ? 'The word' : `All ${num(c.rows.length)} words`}</button>
							<button type="button" class="plain" onclick={() => asLaw(c)}>Try as a law everywhere</button>
						</p>
						<form onsubmit={(e) => { e.preventDefault(); asOdd(c); }}>
							<label>Or give one reason for all of them:
								<select class="search-box" bind:value={kind}>{#each KINDS as [id, label] (id)}<option value={id}>{label}</option>{/each}</select></label>
							<input class="search-box" aria-label="The reason in a few words" placeholder="in a few words" bind:value={name} />
							<button class="btn">Add to the recurring exceptions</button>
						</form>
					</div>
				{/if}
			</li>
		{/each}
	</ol>
	{#if changes.length > many}<p><button type="button" class="btn" onclick={() => (many += 100)}>Show more</button> <span class="muted">{num(many)} of {num(changes.length)}</span></p>{/if}
{:else}
	<p class="muted">{lab.explained < 1 ? 'Looking…' : 'Nothing is unexplained.'}</p>
{/if}

<style>
	.intro { max-width: 46rem; margin: 0.9rem 0; }
	ol { margin: 0; padding: 0; border: solid var(--rule); border-width: 1px 0; list-style: none; }
	li + li { border-top: 1px solid var(--border); }
	.row { display: grid; grid-template-columns: 9rem 3.5rem minmax(0, 1fr); gap: 0.9rem; width: 100%; padding: 0.3rem 0; border: 0; background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
	.row:hover .change, [aria-expanded='true'] .change { color: var(--accent); }
	.change { font-size: 1.05rem; }
	.n { text-align: right; }
	.ex { overflow: hidden; color: var(--muted); text-overflow: ellipsis; white-space: nowrap; }
	.one { display: grid; gap: 0.6rem; margin: 0.1rem 0 0.9rem; padding: 0.2rem 0 0.2rem 1rem; border-left: 1.5px solid var(--accent); }
	.one p { margin: 0; }
	table { width: auto; justify-self: start; border-collapse: collapse; }
	th { color: var(--muted); font-weight: 400; text-align: left; }
	th, td { padding: 0.12rem 1.4rem 0.12rem 0; }
	.r { text-align: right; }
	.acts { display: flex; flex-wrap: wrap; gap: 0.2rem 1.2rem; }
	form { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.6rem; }
	form label { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
	form select { width: auto; }
	form input { flex: 1 1 12rem; width: auto; }
	.plain { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
	.plain:hover { text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
	@media (max-width: 700px) {
		.row { grid-template-columns: minmax(0, 1fr) auto; gap: 0 0.8rem; padding: 0.55rem 0; }
		.ex { grid-column: 1 / -1; }
		th, td { padding-right: 0.8rem; }
		.plain, .btn { min-height: 44px; }
	}
</style>
