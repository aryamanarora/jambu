<script lang="ts">
	// One law, unfolded: what it says, its formula to change, and what the change does to the words.
	// Also used for a new law and for a recurring exception.
	import { onDestroy, tick, untrack } from 'svelte';
	import { pieces } from '$lib/laws/cited';
	import { NOFILTER, reveal, type Draft, type Effect, type LabState, type Moved, type Place } from '$lib/laws/labState.svelte';
	import { oldWord } from '$lib/laws/language';
	import { lawsOf, oddOf, type Law } from '$lib/laws/laws';
	import { KINDS, quotes } from '$lib/laws/verdict';

	let { lab, law, draft, toList, changes = 0, breaks = 0 }: {
		lab: LabState;
		law: Law | null;
		draft: Draft | null;
		toList: (view: LabState['view']) => void;
		changes?: number;
		breaks?: number;
	} = $props();

	// a component stands for one law, so that what is typed starts from it once
	const first = untrack(() => ({
		name: law?.name ?? draft?.name ?? '', note: law?.note ?? draft?.note ?? '', ref: law?.ref ?? '', text: law?.text.trim() ?? draft?.text ?? '',
		kind: law?.fails?.kind ?? '', why: law?.fails?.note ?? ''
	}));
	const odd = $derived(law ? law.kind !== undefined : !!draft?.odd);
	const place = untrack(() => 'law:' + (law?.id ?? 'new'));
	const was = untrack(() => ({ ...first, after: draft?.after ?? '', ...lab.typed<Partial<typeof first> & { after?: string }>(place) }));
	let name = $state(was.name);
	let note = $state(was.note);
	let ref = $state(was.ref);
	let text = $state(was.text);
	let failKind = $state(was.kind);
	let failNote = $state(was.why);
	let after = $state(was.after);
	let words = $state(false); // name, note and reference are being edited
	let help = $state(false);
	let result = $state.raw<Effect | null>(null);
	let places = $state.raw<Place[]>([]);
	let looking = $state(false);
	let area = $state<HTMLTextAreaElement>();
	let all = $state({ gained: false, lost: false });
	let wait: ReturnType<typeof setTimeout> | undefined;

	const parsed = $derived(lab.parse(text, { ...(law ?? { id: 'new', stage: '', sel: lab.lang, date: '' }), name, note, ref, fails: failKind ? { kind: failKind, note: failNote } : undefined }));
	const dirty = $derived(text.trim() !== first.text || name !== first.name || note !== first.note || ref !== first.ref || failKind !== first.kind || failNote !== first.why);
	$effect(() => {
		if (dirty) lab.typing[place] = { name, note, ref, text, kind: failKind, why: failNote, after };
		else delete lab.typing[place];
	});
	onDestroy(() => { delete lab.typing[place]; });
	const moved = $derived(text.trim() !== first.text || !law);
	const bare = untrack(() => law?.kind !== undefined && !first.text); // only a name for not following a law
	const usable = $derived(!parsed.errors.length && (parsed.lines.length > 0 || bare));

	function look() {
		clearTimeout(wait);
		places = [];
		if (!moved || !usable || odd) { lab.stopTrial(); result = null; return; }
		wait = setTimeout(() => void lab.effect(parsed, law ? null : after, law?.id ?? null, (e) => (result = e)), 180);
	}
	$effect(() => { void text; void after; untrack(look); });
	onDestroy(() => { clearTimeout(wait); if (moved) lab.stopTrial(); });

	const KEYS = $derived([...lab.source.keys, '∅', '>', '/', '_', '#', '{', '}']);
	const also = $derived(law ? lab.source.languages.filter((l) => l.id !== lab.lang && (odd ? oddOf : lawsOf)(lab.file, l.id).some((x) => x.id === law.id)).map((l) => l.name) : []);
	async function type(s: string) {
		if (!area) return;
		const a = area.selectionStart ?? text.length, b = area.selectionEnd ?? a;
		text = text.slice(0, a) + s + text.slice(b);
		await tick();
		area.focus();
		area.setSelectionRange(a + s.length, a + s.length);
	}

	async function keep() {
		if (!usable) return;
		if (law) return lab.put(parsed);
		const id = lab.freeId(name || 'law');
		const next = { ...parsed, id, name: name.trim() || 'A new law', sel: lab.lang };
		lab.draft = null;
		lab.open = id;
		await lab.put(next, after);
		reveal(id);
	}
	function undo() {
		text = first.text; name = first.name; note = first.note; ref = first.ref; failKind = first.kind; failNote = first.why; words = false;
		if (!law) lab.draft = null;
	}
	async function best() {
		looking = true;
		await lab.places(parsed, law?.id ?? null, (p, done) => { places = p; if (done) looking = false; });
		looking = false;
	}
	const top = $derived(places.length ? Math.max(...places.map((p) => p.ok)) : 0);
	const now = $derived.by(() => {
		const k = law ? lab.laws.findIndex((l) => l.id === law.id) - 1 : lab.laws.findIndex((l) => l.id === after);
		return places.find((p) => p.after === (k >= 0 ? lab.laws[k].id : ''))?.ok ?? 0;
	});
	const regular = $derived(lab.counted.filter((r) => r.r.ok).length);
	const ways = $derived.by(() => {
		// neighbouring places that do equally well are one answer
		const out: { from: Place; to: Place }[] = [];
		places.forEach((p, i) => {
			if (p.ok !== top) return;
			if (out.length && places[i - 1]?.ok === top) out[out.length - 1].to = p;
			else out.push({ from: p, to: p });
		});
		return out;
	});
	function moveTo(p: Place) {
		if (law) void lab.put(parsed, p.after ? (lab.file.laws.find((l) => l.id === p.after)?.id ?? '') : '');
		else after = p.after;
	}
	function words_(how: 'changes' | 'breaks') {
		if (!law) return;
		lab.filter = { ...NOFILTER, law: law.id, how: odd ? 'odd' : how };
		toList('words');
	}
	const number = (n: number) => n.toLocaleString('en');
	const index = $derived(law ? lab.laws.findIndex((l) => l.id === law.id) : -1);
	const EXAMPLES: [string, string][] = [
		['p > v / V _ V', 'p becomes v between two vowels'],
		['{ā ī ū} > {a i u} / _ C C', 'each long vowel becomes its short one before two consonants'],
		['a > ∅ / _ #', 'a is lost at the end of the word (# is its edge)'],
		['s T1 > T1[plain] T1[asp]', 's and a stop become the stop twice, the second time aspirated'],
		['t > ṭ / _ // _ r | # _', 't becomes ṭ, but not before r and not at the beginning'],
		['V1 C1 C1 > V1[long] C1', 'a double consonant becomes single and the vowel before it long']
	];
</script>

{#snippet list(title: string, rows: Moved[], key: 'gained' | 'lost')}
	{#if rows.length}
		<p class="list"><span class={key}>{title}</span>
			{#each rows.slice(0, all[key] ? 200 : 5) as m, i}
				{#if i}{', '}{/if}<span class="word-text">{oldWord(m.row.word.head)} > <b>{lab.inv.spell(m.out)}</b></span>{' '}<span class="muted">{key === 'lost' ? 'for' : 'was'}</span>{' '}<span class="word-text">{key === 'lost' ? m.row.word.form : lab.inv.spell(m.row.r.out)}</span>{/each}{#if rows.length > 5 && !all[key]}…
				<button type="button" class="plain" onclick={() => (all[key] = true)}>all {number(rows.length)}</button>{:else if rows.length > 200} … and {number(rows.length - 200)} more{/if}
		</p>
	{/if}
{/snippet}

<div class="one">
	{#if law && !words}
		{#if note}<p class="note">{quotes(note)}</p>{/if}
		<p class="muted">{#each pieces(law.ref, lab.file.books) as { text, title, href }}{#if href}<a {href} {title} target="_blank" rel="noopener">{text}</a>{:else if title}<span {title}>{text}</span>{:else}{text}{/if}{:else}No reference yet{/each}.{#if also.length}{' '}Also {odd ? 'found in' : 'a law of'} {also.length > 1 ? also.slice(0, -1).join(', ') + ' and ' + also[also.length - 1] : also[0]}.{/if}</p>
	{:else}
		<label>Name <input class="search-box" bind:value={name} placeholder={law ? '' : 'What happens, in a few words'} /></label>
		{#if law}
			<label>Explanation <textarea class="search-box text" rows="3" bind:value={note}></textarea></label>
			<label>Reference <input class="search-box" bind:value={ref} placeholder="Pischel § 199; Trumpp p. 13" /></label>
		{/if}
	{/if}

	{#if !bare}
	<label>{odd ? 'Change' : 'Formula'}
		<textarea class="search-box word-text formula" rows={Math.max(2, text.split('\n').length)} spellcheck="false" autocapitalize="off" autocomplete="off"
			placeholder="p > v / V _ V" bind:this={area} bind:value={text}
			onkeydown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void keep(); } }}></textarea>
	</label>
	<div class="keys" role="toolbar" aria-label="Insert a character">
		{#each KEYS as k (k)}<button type="button" class="word-text" tabindex="-1" onpointerdown={(e) => e.preventDefault()} onclick={() => type(k)}>{k}</button>{/each}
	</div>
	{#each parsed.errors as e}
		<p class="error" role="alert">{#if parsed.text.trim().split('\n').length > 1}Line {e.line + 1}: {/if}{e.msg}.</p>
	{/each}
	<button type="button" class="plain help" aria-expanded={help} onclick={() => (help = !help)}>{help ? 'Hide the notation' : 'How to write a law'}</button>
	{#if help}
		<dl>
			{#each EXAMPLES as [f, says]}<dt class="word-text">{f}</dt><dd>{says}</dd>{/each}
			<dt>Classes</dt><dd>{#each lab.fam.about.slice(0, 10) as c, i}{i ? ', ' : ''}<b>{c.name}</b> {c.about.split(':')[0]}{/each}</dd>
			<dt>Several lines</dt><dd>are tried in order at each place of the word; the first that fits applies</dd>
		</dl>
	{/if}
	{/if}

	{#if !law && !odd}
		<label>Its place is after
			<select class="search-box" bind:value={after}>
				<option value="">— before all others</option>
				{#each lab.laws as l, i (l.id)}<option value={l.id}>{i + 1}. {l.name}</option>{/each}
			</select>
		</label>
	{/if}

	{#if moved && usable && !odd}
		<div class="effect" aria-live="polite">
			{#if result}
				<p class="sum"><b class="gained">+{number(result.gained.length)}</b> {result.gained.length === 1 ? 'word becomes' : 'words become'} regular, <b class="lost">−{number(result.lost.length)}</b> no longer {result.lost.length === 1 ? 'is' : 'are'}{#if !result.done}…{/if}
					<span class="muted">({number(result.touched)} {result.touched === 1 ? 'word changes' : 'words change'})</span></p>
				{@render list('Now regular:', result.gained, 'gained')}
				{@render list('No longer:', result.lost, 'lost')}
			{:else}<p class="muted">Trying it on all words…</p>{/if}
		</div>
	{/if}

	{#if law && !odd}
		<fieldset>
			<legend>When a word does not follow it, the usual reason is</legend>
			<select class="search-box" aria-label="Kind of reason" bind:value={failKind}>
				<option value="">not known</option>
				{#each KINDS as [id, label] (id)}<option value={id}>{label}</option>{/each}
				<option value="never">none, because it only changes the notation</option>
			</select>
			{#if failKind && failKind !== 'never'}<input class="search-box" aria-label="The reason in a few words" placeholder="in a few words" bind:value={failNote} />{/if}
		</fieldset>
	{/if}

	{#if dirty || !law}
		<p class="acts">
			<button type="button" class="btn primary" disabled={!usable} onclick={keep}>{law ? 'Keep the change' : 'Keep the law'}</button>
			<button type="button" class="btn" onclick={undo}>{law ? 'Undo' : 'Discard'}</button>
			{#if !odd && usable}<button type="button" class="btn" disabled={looking} onclick={best}>Find the best place</button>{/if}
		</p>
	{/if}

	{#if looking || places.length}
		<div class="effect" aria-live="polite">
			{#if looking}<p class="muted">Trying it at every place in the order, {places.length} of {lab.laws.length}…</p>
			{:else if !law && top <= regular}<p>At its best place it would give {number(top)} regular words. Without it there are {number(regular)}, so it does more harm than good.</p>
			{:else if top <= now}<p>No other place gives more regular words than this one ({number(now)}).</p>
			{:else}
				<p>{number(top)} regular words instead of {number(now)}, if it stands</p>
				{#each ways.slice(0, 3) as w}
					<p><button type="button" class="plain" onclick={() => moveTo(w.to)}>{w.to.after ? `after “${w.to.name}”` : 'before all others'}</button>{#if w.from !== w.to}
						<span class="muted">or anywhere from “{w.from.name || 'the beginning'}” on</span>{/if}</p>
				{/each}
			{/if}
		</div>
	{/if}

	{#if law}
		<p class="links">
			{#if !odd}<button type="button" class="plain" onclick={() => words_('changes')}>{number(changes)} words it changes</button>{/if}
			{#if breaks}<button type="button" class="plain" onclick={() => words_('breaks')}>{number(breaks)} {odd ? (breaks === 1 ? 'word has it' : 'words have it') : breaks === 1 ? 'word does not follow it' : 'words do not follow it'}</button>{/if}
		</p>
		<p class="links">
			{#if !odd}
				<button type="button" class="plain" disabled={index <= 0} onclick={() => lab.move(law, -1)}>Earlier</button>
				<button type="button" class="plain" disabled={index < 0 || index >= lab.laws.length - 1} onclick={() => lab.move(law, 1)}>Later</button>
				{#if !dirty}<button type="button" class="plain" disabled={looking} onclick={best}>Best place</button>{/if}
				<button type="button" class="plain" onclick={() => lab.put({ ...law, off: !law.off })}>{law.off ? 'Switch on' : 'Switch off'}</button>
			{/if}
			{#if !words}<button type="button" class="plain" onclick={() => (words = true)}>Name, explanation, reference</button>{/if}
			<button type="button" class="plain" onclick={() => { lab.open = ''; void lab.remove(law); }}>Remove</button>
			{#if lab.changed(law.id) === 'changed'}<button type="button" class="plain" onclick={() => lab.reset(law.id)}>Back to the first version</button>{/if}
		</p>
	{/if}
</div>

<style>
	.one { display: grid; gap: 0.55rem; padding: 0.2rem 0 0.9rem; }
	.one > p { margin: 0; }
	.note { color: var(--ink); }
	label { display: grid; gap: 0.15rem; color: var(--muted); font-size: 0.95rem; }
	textarea, select, input { width: 100%; }
	textarea { padding: 0.35rem 0.5rem; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); resize: vertical; line-height: 1.5; }
	textarea:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
	.formula { font-size: 1.05rem; }
	.text { font-family: var(--font-text); font-size: 1rem; }
	.keys { display: flex; flex-wrap: wrap; margin: -0.25rem 0 0 -0.3rem; }
	.keys button { min-width: 1.6rem; padding: 0.1rem 0.3rem; border: 0; border-radius: 2px; background: none; color: var(--muted); font-size: 1.05rem; cursor: pointer; }
	.keys button:hover { color: var(--accent); }
	.error { color: var(--bad); }
	.plain { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; text-align: left; cursor: pointer; }
	.plain:hover { color: var(--plum-hover); text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
	.plain:disabled { color: var(--faint); text-decoration: none; cursor: default; }
	.help { justify-self: start; font-size: 0.95rem; }
	dl { display: grid; grid-template-columns: auto; gap: 0; margin: 0; font-size: 0.95rem; }
	dt { color: var(--ink); }
	dd { margin: 0 0 0.35rem; color: var(--muted); }
	dd b { color: var(--ink); font-weight: 400; }
	fieldset { display: grid; grid-template-columns: auto 1fr; gap: 0.4rem; margin: 0; padding: 0; border: 0; }
	fieldset select { width: auto; }
	legend { padding: 0 0 0.15rem; color: var(--muted); font-size: 0.95rem; }
	.effect { padding: 0.45rem 0 0.45rem 0.7rem; border-left: 1.5px solid var(--accent); }
	.effect p { margin: 0; }
	.effect p + p { margin-top: 0.3rem; }
	.list { line-height: 1.5; }
	.list b { font-weight: 400; }
	.gained { color: var(--ok); }
	.lost { color: var(--bad); }
	.acts { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	.btn:disabled { opacity: 0.45; pointer-events: none; }
	.links { display: flex; flex-wrap: wrap; gap: 0.15rem 1.1rem; }
	@media (max-width: 960px) {
		.keys { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
		.keys button { flex: none; min-width: 40px; min-height: 44px; font-size: 1.15rem; }
		.links { gap: 0 1.3rem; }
		.links .plain, .help { min-height: 44px; }
		.btn { min-height: 44px; }
		/* room for a finger around a number, without moving the line */
		.muted a { margin: 0 -0.2rem; padding: 0.55rem 0.2rem; }
	}
</style>
