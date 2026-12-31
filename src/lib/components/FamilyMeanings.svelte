<script lang="ts">
	// What the words of the family mean today, each meaning with the languages that have it.
	import { base } from '$app/paths';
	import type { Sense } from '$lib/family';
	import type { FamilyView } from '$lib/familyView.svelte';

	let { view }: { view: FamilyView } = $props();

	interface Example {
		word: string;
		language: string;
		loan: boolean;
		/** how many words Jambu has from the language */
		size: number;
	}
	const SHOWN = 20;
	const meanings = $derived.by(() => {
		const by = new Map<Sense, { sense: Sense; examples: Example[] }>();
		for (const { language, old, words } of view.languages) {
			if (old && view.living) continue;
			const seen = new Set<Sense>();
			// the first of each language are its inherited words
			for (const { sense, word, kind } of words) {
				if (!sense || seen.has(sense)) continue;
				seen.add(sense);
				if (!by.has(sense)) by.set(sense, { sense, examples: [] });
				by.get(sense)!.examples.push({ word, language: language.name, loan: kind === 'loan', size: language.lemma_count });
			}
		}
		const { oldSense } = view.family;
		return [...by.values()].sort(
			(a, b) => Number(b.sense === oldSense) - Number(a.sense === oldSense) || b.examples.length - a.examples.length
		);
	});
	/** what a single language says is only listed where it has a page of its own, or where there is little else */
	const listed = $derived.by(() => {
		const some = meanings.filter(({ sense, examples }, i) => i < SHOWN && (examples.length > 1 || sense.concept !== null || i < 6));
		return meanings.length < some.length + 2 ? meanings : some;
	});
	const rest = $derived(meanings.filter((meaning) => !listed.includes(meaning)));
	const clip = (text: string) => (text.length > 60 ? `${text.slice(0, 58).trimEnd()}…` : text);
	const best = (examples: Example[]) => [...examples].sort((a, b) => Number(a.loan) - Number(b.loan) || b.size - a.size).slice(0, 3);
</script>

{#if meanings.length > 1}
	<section class="map-below">
		<header>
			<h2>Each meaning, with examples</h2>
			<p class="muted">With the number of languages. A link leads to all words for a meaning.</p>
		</header>
		<div class="meanings">
			{#each listed as { sense, examples } (sense.name)}
				<div>
					{#if sense.concept !== null}<a href="{base}/concepts/{sense.concept}">{sense.name}</a>{:else}<span>{sense.name}</span>{/if}
					<span class="n">{examples.length}</span>
					<span
						>{#each best(examples) as { word, language }, i (language)}{i ? ', ' : ''}<span class="word-text">{word}</span>{' '}<span class="muted"
								>{language}</span
							>{/each}</span
					>
				</div>
			{/each}
		</div>
		{#if rest.length}
			<p class="muted">Also {rest.slice(0, 60).map(({ sense }) => `‘${clip(sense.name)}’`).join(', ')}{rest.length > 60 ? ' and others' : ''}</p>
		{/if}
	</section>
{/if}

<style>
	.meanings {
		columns: 30rem auto;
		column-gap: 36px;
	}
	.meanings > div {
		display: grid;
		grid-template-columns: minmax(0, 9.5rem) 2rem minmax(0, 1fr);
		align-items: start;
		gap: 0 14px;
		break-inside: avoid;
		line-height: 23px;
	}
	.n {
		color: var(--muted);
		font-variant-numeric: lining-nums tabular-nums;
		text-align: right;
	}
	.meanings > div > :first-child {
		overflow-wrap: anywhere;
	}
	p {
		margin: 0.5rem 0 0;
	}
	@media (max-width: 760px) {
		.meanings {
			columns: 1;
		}
		.meanings > div {
			grid-template-columns: minmax(0, 7.6rem) 1.8rem minmax(0, 1fr);
			gap: 0 10px;
			padding: 3px 0;
		}
	}
</style>
