<script lang="ts">
	// The key of the map of one sound law: how it is written, in how many languages, and old words on
	// which it can be seen. It leads to the page on which the law can be changed and run.
	import { base } from '$app/paths';
	import type { Feature } from '$lib/isoglosses';
	import type { IsoglossView } from '$lib/isoglossView.svelte';

	let { view, feature }: { view: IsoglossView; feature: Feature } = $props();

	const read = Promise.all([import('$lib/laws/site'), import('./laws/Cited.svelte')]);
	const written = $derived(read.then(async ([{ lawsIn, lawHref }, { default: Cited }]) => ({ ...(await lawsIn(view.old.laws)), lawHref, Cited })));
	const coloursOf = $derived(view.coloursOf(feature));
	const several = $derived(view.groups.filter(({ outcome }) => feature.outcomes[outcome].id).length > 1);
	const lines = $derived(view.lines.find((one) => one.feature === feature)?.lines);
	/** the languages that have it, those first in which it can be seen on the most words */
	const having = $derived(
		view.compared
			.map(({ id, language, place }) => ({ id, name: language[1], ...feature.cells[place]! }))
			.filter(({ outcome }) => feature.outcomes[outcome].id)
			.sort((a, b) => b.words - a.words)
	);
</script>

<section>
	<h2>{feature.name}</h2>
	{#each view.groups as { outcome, languages } (outcome)}
		{@const { id, word } = feature.outcomes[outcome]}
		<div class="row law">
			<i style:background="var({coloursOf(outcome).fill})"></i>
			<div>
				{#if !id}<span class="muted">Not in</span>{:else if several}{word}{/if}
				{#if id}
					{#await written then { laws }}<pre class="word-text">{laws.get(id)?.text.trim()}</pre>{/await}
				{/if}
			</div>
			<span class="n">{languages.length}</span>
		</div>
	{/each}
	{#await written then { laws, books, Cited }}
		{@const law = laws.get(feature.id)}
		{#if law?.ref}<p class="note"><Cited reference={law.ref} {books} /></p>{/if}
	{/await}
	<p class="note">
		Beside the name of a language: the number of its words on which the law can be seen.
		{#if lines}{Math.round(lines.near)}% of neighbours have the same, but {Math.round(lines.any)}% of any two languages.{/if}
	</p>
</section>
{#if feature.examples.length}
	<section>
		<h2>Old words that show it</h2>
		{#each feature.examples as { id, word, gloss } (id)}
			<a class="row old" href="{base}/entries/{id}"
				><span class="text"><span class="word-text">{word}</span>{#if gloss}{' '}<span class="muted">‘{gloss}’</span>{/if}</span></a
			>
		{/each}
	</section>
{/if}
<section>
	<h2>Change it and run it on all words</h2>
	<p>
		{#await written then { lab, lawHref }}
			{#each having as { id, name, outcome }, i (id)}{i ? ', ' : ''}<a href={lawHref(lab(id), feature.outcomes[outcome].id)}>{name}</a>{/each}
		{/await}
	</p>
</section>

<style>
	section + section {
		margin-top: 0.7rem;
	}
	p,
	pre {
		margin: 0;
	}
	.law {
		line-height: 1.45;
	}
	.law > i {
		transform: translateY(1.5px);
	}
	pre {
		font-size: 1rem;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.row.old {
		grid-template-columns: minmax(0, 1fr);
		text-decoration: none;
	}
	/* the marks above a letter are higher than the line */
	.old .word-text {
		font-size: 1.05rem;
		line-height: 1;
	}
	.old:hover .text {
		color: var(--accent);
	}
	@media (max-width: 960px) {
		section {
			break-inside: avoid;
		}
	}
</style>
