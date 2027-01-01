<script lang="ts">
	// Which sound of the one language stands where the other one has another, as a comparative grammar has
	// it. Every pair of sounds leads to the words that show it.
	import { base } from '$app/paths';
	import { placedName } from '$lib/language';
	import type { Correspondence, OldSound } from '$lib/pair';
	import type { PairView } from '$lib/pairView.svelte';
	import Card from './Card.svelte';

	let { view, old }: { view: PairView; old: string } = $props();
	const names = $derived(view.languages.map(([, name]) => name));
	const { words, same, differing } = $derived(view.sounds!);

	const FEW = 14;
	let all = $state(false);
	const parts = $derived(
		[false, true]
			.map((vowels) => ({ name: vowels ? 'Vowels' : 'Consonants', pairs: differing.filter(({ vowel, count }) => vowel === vowels && count > 1) }))
			.filter(({ pairs }) => pairs.length)
	);
	const more = $derived(parts.reduce((sum, { pairs }) => sum + Math.max(0, pairs.length - FEW), 0));

	const number = (n: number) => n.toLocaleString('en');
	/** the first of the meanings in a gloss */
	const brief = (gloss: string) => gloss.replace(/\([^)]*\)/g, '').split(/[,;]/)[0].trim() || gloss;
	const cut = (text: string, most: number) => (text.length > most ? `${text.slice(0, most).trimEnd()}…` : text);
	const placed = ({ name, at }: OldSound) => placedName(name, at);
	/** the old sounds that make up most of it */
	const sources = ({ from, count }: Correspondence, most: number) => from.filter((one, i) => !i || one.count >= count / 10).slice(0, most);
	/** as many as may fit into a line */
	const IN_LINE = 6;

	let open = $state.raw<{ pair: Correspondence; anchor: HTMLElement } | null>(null);
	const EXAMPLES = 8;
</script>

{#snippet from(one: Correspondence, most: number)}
	{#each sources(one, most) as sound, i (placed(sound))}{i ? ', ' : ''}<span class="word-text">{placed(sound)}</span> <span class="n">{number(sound.count)} of {number(sound.total)}</span>{/each}
{/snippet}
{#snippet two([a, b]: [string, string])}<span class="word-text">{a || '∅'}</span> : <span class="word-text">{b || '∅'}</span>{/snippet}

<section class="map-below" id="sounds">
	<header>
		<h2>Where their sounds differ</h2>
		<p class="muted">
			In {number(words)} words of the same origin, {same}% of the sounds are the same. The others: {names[0]} : {names[1]}, in how many of
			these words, and from which {old} sound. Choose a pair for its words.
		</p>
	</header>
	<div class="parts">
		{#each parts as { name, pairs } (name)}
			<div>
				<h3>{name}</h3>
				<ul>
					{#each all ? pairs : pairs.slice(0, FEW) as one (one)}
						<li>
							<button onclick={(event) => (open = { pair: one, anchor: event.currentTarget })}>{@render two(one.sounds)}</button>
							<span class="count">{number(one.count)}</span>
							<span class="from">{@render from(one, 2)}</span>
							<span class="examples">
								{#each one.rows.slice(0, IN_LINE) as row (row)}
									{@const [[a], [b]] = row.words}
									<span
										><span class="word-text">{a.word}</span> : <span class="word-text">{b.word}</span>{#if a.gloss || b.gloss}{' '}<span
												class="muted">‘{cut(brief(a.gloss || b.gloss), 24)}’</span
											>{/if}</span
									>
								{/each}
							</span>
						</li>
					{/each}
				</ul>
			</div>
		{/each}
	</div>
	{#if more && !all}<button class="more" onclick={() => (all = true)}>Show {number(more)} more {more === 1 ? 'pair' : 'pairs'}</button>{/if}
</section>

{#if open}
	{@const { pair, anchor } = open}
	{#key open}
		<Card label="{pair.sounds[0] || 'nothing'} in {names[0]}, {pair.sounds[1] || 'nothing'} in {names[1]}" {anchor} onclose={() => (open = null)}>
			{#snippet title()}<span>{@render two(pair.sounds)}</span>{/snippet}
			<p class="muted">In {number(pair.count)} old {pair.count === 1 ? 'word' : 'words'}, from {@render from(pair, 4)}</p>
			<ul class="shown">
				{#each pair.rows.slice(0, EXAMPLES) as row (row)}
					{@const [[a], [b]] = row.words}
					{@const old = (a.sounds ?? b.sounds)!.from}
					<li>
						<a class="lemma" href="{base}/entries/{old.id}">{old.word}</a>
						<span class="lemma-word">{a.word}</span> : <span class="lemma-word">{b.word}</span>
						{#if a.gloss || b.gloss}<span class="muted">‘{cut(a.gloss || b.gloss, 40)}’</span>{/if}
					</li>
				{/each}
			</ul>
			<a class="more" href={view.link({}, pair.sounds)}>List {pair.count === 1 ? 'this word' : `all ${number(pair.count)} words`}</a>
		</Card>
	{/key}
{/if}

<style>
	header p {
		flex-basis: 100%;
	}
	.parts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 540px), 1fr));
		gap: 1rem 36px;
	}
	h3 {
		margin: 0;
		color: var(--accent);
		font-size: 1rem;
		font-weight: 400;
		line-height: 26px;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.parts li {
		display: grid;
		grid-template-columns: 74px 38px 190px minmax(0, 1fr);
		gap: 0 0.7rem;
		align-items: baseline;
		border-top: 1px solid var(--border);
		line-height: 25px;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		line-height: inherit;
		text-align: left;
		white-space: nowrap;
		cursor: pointer;
	}
	.parts button {
		font-size: 1.12rem;
	}
	button:hover {
		color: var(--accent);
	}
	.count,
	.n {
		font-variant-numeric: lining-nums tabular-nums;
	}
	.count {
		text-align: right;
	}
	.n {
		color: var(--muted);
	}
	.from {
		overflow-x: clip;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* those that fit into one line; the marks above their letters may be higher than it */
	.examples {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1rem;
		height: 25px;
		clip-path: inset(-6px 0 0);
		white-space: nowrap;
	}
	.examples > span {
		max-width: 100%;
		overflow-x: clip;
		text-overflow: ellipsis;
	}
	.more {
		color: var(--accent);
		line-height: 32px;
	}
	.shown + .more {
		display: inline-block;
	}
	@media (max-width: 760px) {
		.parts li {
			grid-template-columns: 74px 34px minmax(0, 1fr);
			padding: 3px 0;
		}
		.examples {
			grid-column: 1 / -1;
		}
	}
</style>
