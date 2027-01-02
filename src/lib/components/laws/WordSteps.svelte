<script lang="ts">
	// How the sound laws lead to one word, in a line: agní > aggi > āgi > āg ✓, and unfolded with the laws.
	import { changedBy, reasonOf, type Column } from '$lib/laws/derive';
	import { newWord, stageOf } from '$lib/laws/language';
	import type { Tested } from '$lib/laws/wordLab.svelte';
	import Steps from './Steps.svelte';

	let { tested }: { tested: Tested[] } = $props();

	const laws = ({ part, column }: Tested) => {
		const own = new Set([column, column.beside ?? column].flatMap(changedBy));
		return part.file.laws.filter((law) => own.has(law));
	};
	const spell = ({ lab }: Column) => (form: number[]) => lab.lang.fam.inv.spell(form);
	/** The forms after one another, each once: the spelling of a step can stay the same. */
	const forms = (column: Column) => [...new Set([column.form, ...changedBy(column).map((law) => spell(column)(column.steps.get(law)!))])].map((form, i) => (!i && column.also && !column.also.about?.attested ? '*' + form : form));
</script>

{#each tested as one (one.column.lang)}
	{@const { part, column, word } = one}
	<details>
		<summary>
			{#if tested.length > 1}<span class="muted">{column.name}</span>{' '}{/if}<span class="word-text">{forms(column).join(' > ')}</span>
			{#if word.forms[0].ok}<span class="ok">✓</span>{:else if word.r.ok}<span class="muted">and</span> <span class="word-text">{newWord(word.word)}</span>{'\u00a0'}<span class="ok">✓</span>{:else}<span class="muted">{reasonOf(column, word, part.file)}</span>{/if}
		</summary>
		<Steps ways={column.beside ? [column, column.beside] : [column]} laws={laws(one)} from="{stageOf(column.also) ?? part.from}{column.label ? ', ' + column.label : ''}" spell={spell(column)} />
	</details>
{/each}

<style>
	summary { cursor: pointer; }
	.ok { color: var(--ok); }
	details > :global(dl) { margin: 0.3rem 0 0.4rem; font-size: 0.95rem; }
</style>
