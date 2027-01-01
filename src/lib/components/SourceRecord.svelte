<script lang="ts">
	// What a source is: its citation, how much of it is here and how it was entered, and the texts that
	// have their dates from it.
	import { base } from '$app/paths';
	import { referenceBibtex } from '$lib/bibtex';
	import { citationAndRemarks } from '$lib/citation';
	import { provenanceUrl } from '$lib/provenance';
	import { referenceProgress } from '$lib/referenceStatus';
	import { md } from '$lib/render';
	import type { SourcePage } from '$lib/sources';
	import { yearsText } from '$lib/texts';

	let { page }: { page: SourcePage } = $props();
	const { source, texts, total, unlinked, articles } = $derived(page);

	const number = (n: number) => n.toLocaleString('en');
	const { cited, remarks } = $derived(citationAndRemarks(source.source || `${source.id}\\. The full citation is still missing\\.`));
	const entered = $derived(
		!total
			? texts.length
				? 'It is here because texts have their dates from it.'
				: 'None of its words are here yet.'
			: { ok: 'Entered in full.', warn: 'Entered in part.', bad: 'Only the words are here that others cite from it.' }[referenceProgress(source.progress)]
	);
	/** the note on what was entered, if it says more than that */
	const note = $derived.by(() => {
		const text = (source.progress ?? '').trim().replaceAll('--', '–').replace(/\.$/, '');
		return /^(yes|no|partial|full)?$/i.test(text) ? '' : `${text}.`;
	});
	const links = $derived(
		({
			source: 'The links to older words are those of the source.',
			'source-mapped': 'The links to older words are those of the source, matched with the entries here by the editors of Jambu.',
			jambu: 'The links to older words were added by the editors of Jambu.',
			mixed: 'Some links to older words are those of the source, others were added by the editors of Jambu.',
			none: `The source names no older words.${unlinked < total ? ' The editors of Jambu added those that its words are linked to.' : ''}`
		} as Record<string, string>)[total ? (source.etymology_provenance ?? '') : '']
	);
	/** the files of the data that its words are in, or where else they are from */
	const files = $derived((source.provenance?.replaceAll('\\_', '_').split(';') ?? []).flatMap((file) => (file.trim() ? [{ name: file.trim(), url: provenanceUrl(file.trim()) }] : [])));

	type Part = 'how' | 'bibtex' | 'texts';
	let open = $state<Part | null>(null);
	let bibtex = $state('');
	let copied = $state(false);
	$effect(() => {
		void source.id;
		[open, bibtex, copied] = [null, '', false];
	});
	async function show(part: Part) {
		open = open === part ? null : part;
		if (open !== 'bibtex' || bibtex) return;
		const { id } = source;
		const text = await referenceBibtex(source).catch(() => 'The BibTeX could not be fetched.');
		if (id === source.id) bibtex = text;
	}
	const copy = () => navigator.clipboard.writeText(bibtex).then(() => (copied = true), () => (copied = false));
</script>

{#snippet button(part: Part, text: string)}
	<button aria-expanded={open === part} onclick={() => show(part)}>{text}</button>
{/snippet}
{#snippet dated()}
	<ul>
		{#each texts as text (text.id)}
			<li><a href="{base}/texts/{text.id}" title={text.author || undefined}>{text.title}</a> <span class="muted">{yearsText(text, 'c.')}</span></li>
		{/each}
	</ul>
{/snippet}

<div class="cited">{@html md(cited)}</div>
<p class="muted">
	{entered}{#if source.ocr}{' '}Read from a scan by computer, so readings can be wrong.{/if}{#if total && unlinked === total}{' '}None of its words
		are linked to another word yet.{:else if unlinked}{' '}<a href="?kind=unlinked">{number(unlinked)}</a> of its words are not linked to another word yet.{/if}
	{#if articles}Its articles also stand with {number(articles)} {articles === 1 ? 'word' : 'words'} from other sources.{/if}
</p>
<p class="parts">
	{@render button('how', total ? 'How it was entered' : 'Notes')}
	{@render button('bibtex', 'BibTeX')}
	{#if total && texts.length}{@render button('texts', texts.length === 1 ? 'A text with its date from it' : `${texts.length} texts with their dates from it`)}{/if}
</p>
<div class="part" hidden={open !== 'how'}>
	{#if note}<p>{note}</p>{/if}
	{#if source.editor}<p>By {source.editor}.</p>{/if}
	{#if links}<p>{links}</p>{/if}
	{#if remarks}{@html md(remarks)}{/if}
	{#if files.length}
		<p>
			{files[0].url ? 'Files: ' : ''}{#each files as { name, url }, i (i)}{i ? '; ' : ''}{#if url}<a href={url} rel="noreferrer">{name}</a>{:else}{name}{/if}{/each}
		</p>
	{/if}
</div>
<div class="part" hidden={open !== 'bibtex'}>
	{#if bibtex}
		<pre>{bibtex}</pre>
		<button onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
	{:else}
		<p class="muted" aria-busy="true">Fetching it…</p>
	{/if}
</div>
{#if texts.length}
	{#if total}
		<div class="part" hidden={open !== 'texts'}>{@render dated()}</div>
	{:else}
		<h2>Texts with their dates from it</h2>
		{@render dated()}
	{/if}
{/if}

<style>
	.cited :global(p) {
		margin: 0;
		overflow-wrap: anywhere;
	}
	p,
	.part :global(p) {
		margin: 0;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	.parts button {
		margin-right: 1.1rem;
	}
	/* the same sign as that of other parts that open */
	.parts button::before {
		content: '';
		display: inline-block;
		width: 0.4em;
		height: 0.4em;
		margin-right: 0.5em;
		border: solid currentColor;
		border-width: 0 1px 1px 0;
		transform: rotate(-45deg);
		vertical-align: middle;
	}
	.parts [aria-expanded='true']::before {
		transform: rotate(45deg);
	}
	.part {
		margin: 0.3rem 0 0.6rem;
		padding-left: 0.9rem;
		border-left: 1px solid var(--rule);
		overflow-wrap: anywhere;
	}
	pre {
		margin: 0;
		font-size: 0.9rem;
		white-space: pre-wrap;
	}
	h2 {
		margin: 1.6rem 0 0.3rem;
	}
	ul {
		columns: 250px auto;
		column-gap: 36px;
		margin: 0;
		padding: 0;
		line-height: 23px;
		list-style: none;
	}
	li {
		break-inside: avoid;
		padding-left: 1rem;
		text-indent: -1rem;
	}
</style>
