<script lang="ts">
	// How a word was matched with its old word: the sounds of both below each other, with the sound that is
	// asked for, and what is known of their syllables and accents.
	import { base } from '$app/paths';
	import type { Prosody } from '$lib/phonology';
	import { alignmentEvents } from '$lib/phonology';
	import { safe } from '$lib/render';
	import { changeInfo } from '$lib/soundChange';
	import type { SoundForm } from '$lib/soundExplorer';
	import type { StudyObservation } from '$lib/soundStudy';

	let { form, seen, old }: { form: SoundForm; seen: StudyObservation[]; old: string } = $props();

	const within = (pos: number, spans: [number, number][]) => spans.some(([from, to]) => pos >= from && pos <= to);
	const asked = $derived(seen.map(({ pos, endPos }): [number, number] => [pos, endPos ?? pos]));
	const around = $derived(seen.map(({ pos, endPos, contextStart, contextEnd }): [number, number] => [contextStart ?? pos, contextEnd ?? endPos ?? pos]));
	const events = $derived(alignmentEvents(form.columns));

	const ACCENTS: Record<string, string> = {
		barytone: 'accent before the last',
		oxytone: 'accent on the last',
		svarita: 'svarita',
		multiple: 'several accents marked',
		unknown: 'no accent marked'
	};
	const TONES: Record<string, string> = { 'mora-1': 'accent on the first mora', 'mora-2': 'accent on the second mora', acute: 'acute', grave: 'grave', falling: 'falling', rising: 'rising', stress: 'stress' };
	function syllablesOf({ count, accentClass, accentType }: Prosody) {
		const accent = accentClass === 'unknown' ? ACCENTS.unknown : `${ACCENTS[accentClass]}${TONES[accentType] && accentClass !== 'svarita' ? `, ${TONES[accentType]}` : ''}`;
		return count === null ? `syllables unclear, ${accent}` : `${count} ${count === 1 ? 'syllable' : 'syllables'}, ${accent}`;
	}
	const ISSUES: Record<string, string> = {
		'multiword-or-alternatives': 'several words or spellings in one entry',
		'vowel-sequence-needs-reading': 'two vowels beside each other, which can be one syllable or two',
		'no-readable-nucleus': 'no vowel that could be read',
		'unrecognized-segment': 'a letter that could not be read',
		'nonsegment-alignment-needs-review': 'a sign without a sound of its own, matched with a sound'
	};
	const issues = $derived([...new Set([...form.ancestor.issues, ...form.modern.issues])].map((issue) => ISSUES[issue] ?? issue));
</script>

{#if form.gloss}<p>{@html safe(form.gloss)}</p>{/if}
<div class="sounds">
	<table>
		<tbody>
			{#each ['etymonSeg', 'reflexSeg'] as const as row (row)}
				<tr>
					<th scope="row">{row === 'etymonSeg' ? old : form.languageName}</th>
					{#each form.columns as column (column.pos)}
						<td class:asked={within(column.pos, asked)} class:around={within(column.pos, around)}>{column[row] || '∅'}</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
<p class="muted">{old}: {syllablesOf(form.ancestor)}</p>
<p class="muted">{form.languageName}: {syllablesOf(form.modern)}</p>
{#if events.length}
	<p>
		{#each events as { from, to, labels }, i (i)}{i ? '; ' : ''}<span class="word-text">{from || '∅'} → {to || '∅'}</span>{' '}<span class="muted">{labels.map((label) => changeInfo(label).name).join(', ')}</span>{/each}
	</p>
{/if}
{#if issues.length}<p class="muted">Not sure: {issues.join('; ')}.</p>{/if}
<p class="muted">
	{form.relation === 'borrowed' ? 'Borrowed.' : ''}
	{#each form.sources as { id, label, locator }, i (i)}{i ? ', ' : ''}<a href="{base}/references/{id}">{label}</a>{#if locator}{' '}{locator}{/if}{/each}
</p>

<style>
	p {
		margin: 0.15rem 0;
	}
	.sounds {
		overflow-x: auto;
		margin: 0.4rem 0;
	}
	table {
		border-spacing: 0;
	}
	th {
		padding-right: 1rem;
		color: var(--muted);
		font-weight: 400;
		text-align: left;
		white-space: nowrap;
	}
	td {
		min-width: 1.5rem;
		padding: 1px 0.6rem 1px 0;
		color: var(--muted);
		font-family: var(--font-serif);
		font-size: 1.15rem;
		white-space: nowrap;
	}
	.around {
		color: var(--ink);
	}
	.asked {
		color: var(--accent);
	}
</style>
