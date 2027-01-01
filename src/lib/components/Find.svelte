<script lang="ts">
	// One field for everything in Jambu: headwords and their descendants in any language, however
	// they are typed, meanings, languages and dialects, texts, and sources. It stands in the top line
	// of every page and, larger, in the middle of the front page.
	import { onMount, tick } from 'svelte';
	import { base } from '$app/paths';
	import { afterNavigate, goto } from '$app/navigation';
	import { getConceptList, prepareSuggestions, type WordHit } from '$lib/query';
	import { suggest, type Group, type NameHit, type Suggestions } from '$lib/suggest';

	let { large = false }: { large?: boolean } = $props();

	let typed = $state('');
	let found = $state<Suggestions | null>(null);
	let failed = $state(false);
	let open = $state(false);
	let form: HTMLFormElement;
	let field: HTMLInputElement;
	let wait: ReturnType<typeof setTimeout> | undefined;

	const links = () => [...form.querySelectorAll<HTMLAnchorElement>('.hits a')];

	onMount(() => {
		// somebody may have begun to type before the page was ready
		if (document.activeElement !== field) return;
		onfocus();
		oninput();
	});
	afterNavigate(({ type }) => type !== 'enter' && close());

	function close() {
		clearTimeout(wait);
		open = false;
		typed = '';
		found = null;
		if (form?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
	}

	function onfocus() {
		open = true;
		prepareSuggestions().catch(() => {});
		getConceptList().catch(() => {});
	}

	function oninput() {
		clearTimeout(wait);
		open = true;
		if (!typed.trim()) found = null;
		else wait = setTimeout(run, 90);
	}

	function run() {
		const text = typed;
		const current = () => open && typed === text;
		return suggest(text, (now) => {
			if (!current()) return;
			found = now;
			failed = false;
		}).catch(() => {
			if (current()) failed = true;
		});
	}

	async function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		const text = typed.trim();
		if (!text) return;
		clearTimeout(wait);
		await run();
		if (typed.trim() !== text) return;
		await tick(); // until the list shows what was found
		// a meaning, a language or a text of that very name, else the first word
		const first = form.querySelector<HTMLAnchorElement>('.first a') ?? links()[0];
		if (first) first.click();
		else goto(all(text)); // the dictionary cannot be reached at the moment
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.stopPropagation();
			close();
			return;
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			const stops: HTMLElement[] = [field, ...links()];
			const at = stops.indexOf(document.activeElement as HTMLElement);
			event.preventDefault();
			stops[Math.max(0, Math.min(stops.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus();
		} else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && document.activeElement !== field) {
			field.focus(); // typing goes on in the field
		}
	}

	const all = (text: string) => `${base}/reflexes?any=${encodeURIComponent(text)}`;
	const number = (n: number) => n.toLocaleString('en');
</script>

<svelte:window
	onkeydown={(event) => {
		const target = event.target as HTMLElement;
		if (event.key !== '/' || event.ctrlKey || event.metaKey || target.closest?.('input, textarea, select, [contenteditable]')) return;
		event.preventDefault();
		field.focus();
	}}
	onpointerdown={(event) => {
		if (open && !form.contains(event.target as Node)) open = false;
	}}
/>

{#snippet oldWords(title: string, group: Group<WordHit>)}
	{#if group.count}
		<section>
			<h3>{title} <span class="n">{number(group.count)}</span></h3>
			{#each group.rows as hit}
				<a href="{base}/entries/{hit.id}">
					<span class="word-text">{hit.old}</span>
					<span class="soft">{hit.gloss && `‘${hit.gloss}’`}</span>
					<span class="n" title="Languages with a word that comes from it">{hit.languages || ''}</span>
				</a>
			{/each}
		</section>
	{/if}
{/snippet}

{#snippet laterWords(group: Group<WordHit>)}
	{#if group.count}
		<section class="later">
			<h3>Descendants <span class="n">{number(group.count)}</span></h3>
			{#each group.rows as hit}
				<a href="{base}/entries/{hit.id}">
					<span>{#if hit.loan}<span class="soft" title="Borrowed">→</span>{/if}<span class="word-text">{hit.word}</span></span>
					<span class="soft">{hit.gloss && `‘${hit.gloss}’`}</span>
					<span class="soft">{hit.language}{hit.languages > 1 ? ` + ${hit.languages - 1}` : ''}</span>
					<span class="soft">&lt; <span class="word-text">{hit.old}</span></span>
				</a>
			{/each}
		</section>
	{/if}
{/snippet}

{#snippet names(title: string, group: Group<NameHit>, first: boolean, quoted = false)}
	{#if group.count}
		<section class="names" class:first>
			<h3>{title} <span class="n">{number(group.count)}</span></h3>
			{#each group.rows as hit}
				<a href="{base}{hit.href}">
					<span>{quoted ? `‘${hit.name}’` : hit.name}</span>
					<span class="soft">{hit.detail}</span>
					<span class="n">{number(hit.count)}</span>
				</a>
			{/each}
		</section>
	{/if}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (arrow keys move through the hits) -->
<form
	class="find"
	class:large
	class:open
	action="{base}/reflexes"
	method="get"
	role="search"
	bind:this={form}
	{onsubmit}
	{onkeydown}
	onfocusout={(event) => {
		if (event.relatedTarget && !form.contains(event.relatedTarget as Node)) open = false;
	}}
>
	<input
		type="search"
		name="any"
		placeholder={large ? 'Words, meanings, languages, sources' : 'Search everything'}
		aria-label="Search words, meanings, languages, texts and sources"
		aria-expanded={open && !!found}
		aria-controls="find-hits"
		role="combobox"
		aria-autocomplete="none"
		autocomplete="off"
		autocapitalize="off"
		spellcheck="false"
		bind:value={typed}
		bind:this={field}
		{onfocus}
		{oninput}
	/>
	<button class="cancel" type="button" onclick={close}>Cancel</button>
	{#if open && failed}
		<div class="hits" id="find-hits">
			<p class="soft">The dictionary could not be reached. Check the connection and type again.</p>
		</div>
	{:else if open && found}
		{@const { meant, numbered, heads, later, meanings, languages, texts, sources } = found}
		{@const others = meanings.count + languages.count + texts.count + sources.count}
		<div class="hits" class:two={others} id="find-hits">
			<div>
				{@render oldWords(`Old words for ‘${meanings.rows[0]?.name}’`, meant)}
				{@render oldWords('Entries with this number', numbered)}
				{#if found.laterFirst}{@render laterWords(later)}{/if}
				{@render oldWords('Old words', heads)}
				{#if !found.laterFirst}{@render laterWords(later)}{/if}
				{#if !meant.count && !numbered.count && !heads.count && !later.count}
					<p class="soft">No word with a known origin is spelled like this.</p>
				{/if}
			</div>
			{#if others}
				<div>
					{@render names('Meanings', meanings, meant.count > 0, true)}
					{@render names('Languages and dialects', languages, found.named)}
					{@render names('Texts', texts, found.titled)}
					{@render names('Sources', sources, false)}
				</div>
			{/if}
			<a class="all" href={all(typed.trim())}>Search all forms and their meanings for “{typed.trim()}”</a>
		</div>
	{:else if open && typed.trim()}
		<!-- the first search on a slow line, which has to fetch the start of the database -->
		<div class="hits first-time" id="find-hits" aria-busy="true"><p class="soft">Searching…</p></div>
	{/if}
</form>

<style>
	.find {
		position: relative;
		width: min(320px, 30vw);
	}
	input {
		width: 100%;
		height: 30px;
		padding: 0;
		border: 0;
		border-bottom: 1px solid var(--border-strong);
		border-radius: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		appearance: none;
	}
	input:focus {
		border-color: var(--plum-2);
		outline: 0;
	}
	.cancel {
		display: none;
	}
	.hits {
		position: absolute;
		top: 39px;
		right: calc(-1 * var(--side));
		z-index: 1;
		display: grid;
		gap: 0 2.4rem;
		width: min(880px, 100vw);
		max-height: min(76dvh, 680px);
		padding: 0.3rem var(--side) 1rem;
		overflow: auto;
		border: 1px solid var(--border-strong);
		border-top: 0;
		background: var(--paper);
		text-align: left;
	}
	.first-time {
		animation: first-time 0.2s 0.5s both;
	}
	@keyframes first-time {
		from {
			visibility: hidden;
			opacity: 0;
		}
	}
	.two {
		grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
	}
	h3 {
		grid-column: 1 / -1;
		margin: 0;
		padding-top: 0.75rem;
		color: var(--accent);
		font-size: 1rem;
		font-weight: 400;
	}
	section {
		display: grid;
		grid-template-columns: fit-content(42%) minmax(0, 1fr) auto;
		column-gap: 0.75rem;
	}
	.later {
		grid-template-columns: fit-content(28%) minmax(0, 1fr) fit-content(36%) fit-content(27%);
	}
	.names {
		grid-template-columns: fit-content(72%) minmax(0, 1fr) auto;
	}
	section a {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: baseline;
		color: var(--ink);
		line-height: 25px;
		white-space: nowrap;
	}
	section a > * {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	a:hover,
	a:focus {
		color: var(--plum-2);
		text-decoration: none;
	}
	.soft,
	.n {
		color: var(--muted);
	}
	.soft .word-text {
		color: var(--ink);
	}
	a:is(:hover, :focus) .word-text {
		color: inherit;
	}
	.n {
		font-variant-numeric: lining-nums tabular-nums;
	}
	a > .n {
		text-align: right;
	}
	p {
		margin: 0.75rem 0 0;
	}
	.all {
		grid-column: 1 / -1;
		margin-top: 0.8rem;
		padding-top: 0.6rem;
		border-top: 1px solid var(--border);
	}

	/* the middle of the front page */
	.large {
		width: min(600px, 100%);
		margin: 0 auto;
	}
	.large input {
		height: 52px;
		padding: 0 1.1rem;
		border: 1px solid var(--faint);
		border-radius: var(--radius);
		font-size: 1.1rem;
	}
	.large input:focus {
		border-color: var(--plum-2);
	}
	.large .hits {
		top: 51px;
		right: auto;
		left: 50%;
		width: min(700px, 100vw);
		border-top: 1px solid var(--border-strong);
		transform: translateX(-50%);
	}
	.large .two {
		width: min(880px, 100vw);
	}

	/* On a phone the search takes the whole screen while it is in use. */
	@media (max-width: 760px) {
		.find:not(.large) {
			flex: 1;
			width: auto;
			min-width: 0;
		}
		input {
			height: 34px;
			font-size: max(16px, 1rem);
		}
		.open {
			position: fixed;
			inset: 0;
			z-index: 1500;
			display: grid;
			grid-template: 'field cancel' auto 'hits hits' 1fr / minmax(0, 1fr) auto;
			gap: 0 1rem;
			width: auto;
			max-width: none;
			margin: 0;
			padding: 0.6rem var(--side) 0;
			background: var(--paper);
		}
		.open .cancel {
			display: block;
			padding: 0;
			border: 0;
			background: none;
			color: var(--plum-2);
			font: inherit;
		}
		.hits,
		.large .hits {
			position: static;
			grid-area: hits;
			display: flex;
			flex-direction: column;
			gap: 0;
			width: auto;
			max-height: none;
			margin: 0 calc(-1 * var(--side));
			padding-bottom: 45dvh; /* room for the keyboard */
			border: 0;
			transform: none;
			overscroll-behavior: contain;
		}
		.hits > div {
			display: contents;
		}
		.first {
			order: -1;
		}
		section a {
			line-height: 38px;
		}
	}
</style>
