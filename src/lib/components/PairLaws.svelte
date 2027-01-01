<script lang="ts">
	// The sound laws that only one of the two languages has, and those that both have, each with words of
	// both on which it can be seen. The laws run once the reader comes near them.
	import { firstMeaning } from '$lib/meaning';
	import type { PairLaw } from '$lib/pair';
	import type { PairView } from '$lib/pairView.svelte';
	import { base } from '$app/paths';

	let { view }: { view: PairView } = $props();
	const names = $derived(view.languages.map(([, name]) => name));
	const compared = $derived(view.laws?.compared);
	const none = $derived(view.languages.filter(([id]) => view.laws?.none.includes(id)));
	const others = $derived(view.languages.filter(([id]) => none.length && !view.laws?.none.includes(id)));

	let [near, failed] = $state([false, false]);
	function approach(node: HTMLElement) {
		const watch = new IntersectionObserver(
			([seen]) => {
				if (!seen.isIntersecting) return;
				near = true;
				watch.disconnect();
				view.runLaws().catch(() => (failed = true));
			},
			{ rootMargin: '500px' }
		);
		watch.observe(node);
		return { destroy: () => watch.disconnect() };
	}

	const FEW = 8;
	let all = $state<string[]>([]);
	/** beside the old language itself all laws are those of the other one */
	const single = $derived(!!compared?.ids.includes(''));
	const parts = $derived.by(() => {
		const { laws, ids } = compared!;
		const of = (a: boolean, b: boolean) => laws.filter(({ has }) => has[0] === a && has[1] === b).sort((x, y) => y.rows.length - x.rows.length);
		return [
			{ title: single ? '' : `Only ${names[0]}`, laws: of(true, false), lang: ids[0] },
			{ title: single ? '' : `Only ${names[1]}`, laws: of(false, true), lang: ids[1] },
			{ title: 'Both', laws: of(true, true), lang: ids[0] }
		].filter(({ laws }) => laws.length);
	});
	const number = (n: number) => n.toLocaleString('en');
	const cut = (text: string, most: number) => (text.length > most ? `${text.slice(0, most).trimEnd()}…` : text);
	/** as many as may fit into a line */
	const IN_LINE = 6;
</script>

{#snippet lines(laws: PairLaw[], lang: string)}
	<ul>
		{#each laws as { law, rows } (law.id)}
			<li>
				<a class="law" href={view.laws!.lawHref(lang, law.id)}>{law.name}</a>
				<a class="count" href={view.link({}, law.id)} title="Its words">{number(rows.length)}</a>
				<span class="examples">
					{#each rows.slice(0, IN_LINE) as { words: [[a], [b]], old } (old.id)}
						<span
							><span class="word-text">{a.word}</span> : <span class="word-text">{b.word}</span>{#if a.gloss || b.gloss}{' '}<span class="muted"
									>‘{cut(firstMeaning(a.gloss || b.gloss), 24)}’</span
								>{/if}</span
						>
					{/each}
				</span>
			</li>
		{/each}
	</ul>
{/snippet}

<div use:approach>
	{#if failed}
		<p class="map-below muted">The sound laws could not be loaded. Load the page again to try once more.</p>
	{:else if !view.laws}
		<p class="map-below muted" aria-busy={near}>Running the sound laws…</p>
	{:else if compared}
		<section class="map-below" id="laws">
			<header>
				<h2>Their sound laws</h2>
				<p class="muted">
					Of the old words that both have, {number(compared.words)} are inherited from {compared.from}, and {number(compared.regular)} of these come out exactly
					as the laws give them. Choose a law to read or change it, or its number for the words on which it can be seen.
				</p>
			</header>
			<div class="parts">
				{#each parts as { title, laws, lang } (title)}
					{#if title === 'Both'}
						<details>
							<summary><h3>{laws.length} that both have</h3></summary>
							{@render lines(laws, lang)}
						</details>
					{:else}
						{@const few = single ? 2 * FEW : FEW}
						{@const shown = all.includes(title) || laws.length <= few + 2 ? laws : laws.slice(0, few)}
						<div class:wide={single}>
							{#if title}<h3>{title}</h3>{/if}
							{@render lines(shown, lang)}
							{#if shown.length < laws.length}<button onclick={() => (all = [...all, title])}>{laws.length - shown.length} more</button>{/if}
						</div>
					{/if}
				{/each}
			</div>
		</section>
	{:else if none.length}
		<p class="map-below muted">
			No sound laws yet for {none.map(([, name]) => name).join(' and ')}.
			{#each others as [id, name] (id)}<a href="{base}/languages/{encodeURIComponent(id)}">{name}</a> has some.{/each}
		</p>
	{/if}
</div>

<style>
	header p {
		flex-basis: 100%;
	}
	.parts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 540px), 1fr));
		gap: 1.2rem 52px;
	}
	details,
	.wide {
		grid-column: 1 / -1;
	}
	summary {
		cursor: pointer;
	}
	h3 {
		display: inline;
		margin: 0;
		color: var(--accent);
		font-size: 1rem;
		font-weight: 400;
		line-height: 28px;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0 1rem;
		padding: 5px 0;
		border-top: 1px solid var(--border);
		line-height: 1.45;
	}
	:is(details, .wide) ul {
		columns: 2 540px;
		column-gap: 52px;
	}
	:is(details, .wide) li {
		break-inside: avoid;
	}
	.law:not(:hover) {
		color: var(--ink);
	}
	.count {
		font-variant-numeric: lining-nums tabular-nums;
	}
	/* those that fit into one line; the marks above their letters may be higher than it */
	.examples {
		display: flex;
		flex-wrap: wrap;
		grid-column: 1 / -1;
		gap: 0 1.1rem;
		height: 1.5em;
		clip-path: inset(-6px 0 -2px);
		white-space: nowrap;
	}
	.examples > span {
		max-width: 100%;
		overflow-x: clip;
		text-overflow: ellipsis;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		line-height: 32px;
		cursor: pointer;
	}
</style>
