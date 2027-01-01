<script lang="ts">
	// The words behind a number of the sound correspondences: each old word with what it became, and the
	// sound in question in both. A click on the sounds shows how the two words were matched.
	import { base } from '$app/paths';
	import { cladeTitle } from '$lib/branches';
	import { safe } from '$lib/render';
	import { categoryLabel, evidenceCsv, type StudyObservation, type StudyState } from '$lib/soundStudy';
	import { WORDS, type Match, type SoundsView } from '$lib/soundsView.svelte';
	import Card from './Card.svelte';
	import FormWord from './FormWord.svelte';
	import SoundRecord from './SoundRecord.svelte';

	let {
		view,
		find,
		fromTable
	}: {
		view: SoundsView;
		find: (search: StudyState) => void;
		/** The reader came from the table, so that going back leads to the same place of it. */
		fromTable: boolean;
	} = $props();

	const number = (n: number) => n.toLocaleString('en');
	const FEW = 14;
	const everywhere = $derived(view.search.detail === '*');
	const language = $derived(view.language(view.search.detail));
	const shown = $derived(view.words.slice(0, view.wordsShown));
	const left = $derived(view.words.length - shown.length);
	let all = $state(false);
	const became = $derived(all ? view.became.outcomes : view.became.outcomes.slice(0, FEW));
	const grouped = $derived(view.search.groupBy !== 'segments');

	let open = $state.raw<{ match: Match; anchor: HTMLElement } | null>(null);
	/** what is said of one place of the sound: ‘kṣ : kʰ’, and how that counts if it is told apart otherwise */
	const pairsOf = ({ seen }: Match): StudyObservation[] => {
		const pairs = new Map(seen.map((one) => [`${one.sound} ${one.alignedOutcome}`, one]));
		return [...pairs.values()];
	};

	const back = (event: MouseEvent) => {
		if (!fromTable || event.metaKey || event.ctrlKey) return;
		event.preventDefault();
		history.back();
	};

	function download() {
		const url = URL.createObjectURL(new Blob([evidenceCsv(view.matches)], { type: 'text/csv;charset=utf-8' }));
		const link = document.createElement('a');
		link.href = url;
		link.download = 'jambu-sound-correspondences.csv';
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
</script>

<p><a href={view.link({ detail: '', cellInput: '', r: '', text: '' })} onclick={back}>‹ All languages</a></p>
<header>
	<h2>
		{#if everywhere}All words{:else if language}<a href="{base}/languages/{encodeURIComponent(language[0])}">{language[1]}</a>{:else}{view.search.detail}{/if}
		{#if view.search.cellInput}<span class="word-text">{view.columnName(view.search.cellInput)}</span>{/if}
	</h2>
	{#if language}<span class="muted">{cladeTitle(language[2], language[1])}</span>{/if}
	<span class="muted">{number(view.words.length)} {view.words.length === 1 ? 'word' : 'words'}</span>
	<input
		type="search"
		aria-label="Find among these words"
		placeholder="Word or meaning"
		autocomplete="off"
		spellcheck="false"
		value={view.search.text}
		oninput={(event) => find(view.with({ text: event.currentTarget.value }))}
	/>
	<button onclick={download} disabled={!view.matches.length}>Download as a table</button>
</header>
<p class="became" role="group" aria-label="What became of the sound">
	{#each became as { sound, support, percent } (sound)}
		{@const chosen = view.search.r === sound}
		<button aria-pressed={chosen} title="{percent < 1 ? '<1' : Math.round(percent)}%" onclick={() => find(view.with({ r: chosen ? '' : sound }))}
			><i style:background="var({view.colours(sound).fill})"></i><span class="word-text" style:color="var({view.colours(sound).ink})"
				>{categoryLabel(sound)}</span
			><span class="n">{number(support)}</span></button
		>
	{/each}
	{#if became.length < view.became.outcomes.length}
		<button class="text" onclick={() => (all = true)}>Show {number(view.became.outcomes.length - became.length)} more</button>
	{/if}
</p>

{#if shown.length}
	<table>
		<colgroup>
			{#if everywhere}<col class="language" />{/if}<col class="old" /><col class="new" /><col /><col class="sounds" />
		</colgroup>
		<thead class="visually-hidden">
			<tr>{#if everywhere}<th>Language</th>{/if}<th>{view.old}</th><th>Word</th><th>Meaning</th><th>Sounds</th></tr>
		</thead>
		<tbody>
			{#each shown as match, i (match.form.id)}
				{@const { form } = match}
				<tr>
					{#if everywhere}<td><a class="muted" href={view.link({ detail: form.language, r: '' })}>{form.languageName}</a></td>{/if}
					<td class:again={form.parentId === shown[i - 1]?.form.parentId}><a href="{base}/entries/{form.parentId}"><FormWord word={form.parentWord} /></a></td>
					<td>
						{#if form.relation === 'borrowed'}<span class="muted" title="Borrowed">← </span>{/if}<a href="{base}/entries/{form.id}"
							><FormWord word={form.word} ocr={form.ocr} /></a
						>
					</td>
					<td class="muted gloss">{@html safe(form.gloss)}</td>
					<td>
						<button class="sounds" aria-label="Show how the two words were matched" onclick={(event) => (open = { match, anchor: event.currentTarget })}>
							{#each pairsOf(match) as one, i (i)}
								<span class="word-text"
									>{one.sound} : <span style:color="var({view.colours(one.outcome).ink})">{one.alignedOutcome}</span></span
								>{#if grouped}{' '}<span class="muted">{categoryLabel(one.outcome)}</span>{/if}
							{/each}
						</button>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
	{#if left}
		<button class="text more" onclick={() => (view.wordsShown += 2 * WORDS)}>Show {number(Math.min(left, 2 * WORDS))} more of {number(view.words.length)} words</button>
	{/if}
{:else}
	<p class="muted">No such words.</p>
{/if}

{#if open}
	{@const { form, seen } = open.match}
	<Card label="How the two words were matched" anchor={open.anchor} onclose={() => (open = null)}>
		{#snippet title()}<span class="word-text">{form.parentWord} : {form.word}</span>{/snippet}
		<SoundRecord {form} {seen} old={view.old} />
	</Card>
{/if}

<style>
	p {
		margin: 0;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		cursor: pointer;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.9rem;
		padding: 0.2rem 0 0.3rem;
	}
	h2 {
		margin: 0;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 36px;
	}
	h2 a {
		color: var(--ink);
	}
	input {
		width: 10.5rem;
		margin-left: auto;
		padding: 0;
		border: 0;
		border-bottom: 1px solid var(--border-strong);
		border-radius: 0;
		outline: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		line-height: 26px;
	}
	input::placeholder {
		color: var(--coast);
	}
	input:focus {
		border-color: var(--accent);
	}
	header button,
	.text {
		color: var(--accent);
	}
	button:disabled {
		color: var(--coast);
		cursor: default;
	}
	.became {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.1rem;
		padding-bottom: 0.5rem;
		line-height: 28px;
	}
	.became button:not(.text) {
		display: inline-flex;
		align-items: baseline;
		gap: 6px;
	}
	.became .word-text {
		font-size: 1.1rem;
	}
	.became button:hover .word-text,
	[aria-pressed='true'] .word-text {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	i {
		display: inline-block;
		width: 13px;
		height: 13px;
		border-radius: 2px;
		transform: translateY(1.5px);
	}
	.n {
		color: var(--muted);
		font-variant-numeric: lining-nums tabular-nums;
	}
	table {
		width: 100%;
		border-spacing: 0;
		table-layout: fixed;
	}
	.language {
		width: 18%;
	}
	.old,
	.new {
		width: 21%;
	}
	col.sounds {
		width: 19%;
	}
	td {
		height: 26px;
		padding: 0 14px 0 0;
		overflow: hidden;
		border-top: 1px solid var(--border);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	td a:not(.muted) {
		color: var(--ink);
	}
	/* the same old word as in the line above */
	td.again a:not(:hover) {
		color: var(--muted);
	}
	td a:hover,
	button.sounds:hover {
		color: var(--accent);
	}
	button.sounds {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	button.sounds > .word-text + .word-text {
		margin-left: 0.6rem;
	}
	.more {
		margin-top: 0.8rem;
		line-height: 32px;
	}
	@media (max-width: 760px) {
		td {
			height: 34px;
			padding-right: 10px;
		}
		.old,
		.new {
			width: 27%;
		}
		col.sounds {
			width: 21%;
		}
		.language {
			width: 20%;
		}
		input {
			width: 100%;
			margin: 0.2rem 0 0.4rem;
			line-height: 32px;
		}
	}
</style>
