<script lang="ts">
	// What each law made of an old form, one below the other; of a verb with its infinitive beside it.
	import type { Way } from '$lib/laws/derive';
	import type { Law } from '$lib/laws/laws';

	let { ways, laws, from, spell, onlaw }: {
		ways: Way[];
		/** those that changed one of these forms */
		laws: Law[];
		/** the language of the old form, and with which ending it is */
		from: string;
		spell: (form: number[]) => string;
		onlaw?: (law: Law) => void;
	} = $props();
</script>

<dl class:two={ways.length > 1}>
	<dt class="muted">{from}</dt>{#each ways as way}<dd class="word-text">{way.form}</dd>{/each}
	{#each laws as law (law.id)}
		<dt>{#if onlaw}<button type="button" onclick={() => onlaw(law)}>{law.name}</button>{:else}{law.name}{/if}</dt>{#each ways as way}{@const after = way.steps.get(law)}<dd class="word-text">{after ? spell(after) : ''}</dd>{/each}
	{/each}
</dl>

<style>
	dl { display: grid; grid-template-columns: minmax(0, max-content) max-content; gap: 0.1rem 1.2rem; margin: 0; padding-left: 0.8rem; border-left: 1.5px solid var(--accent); }
	.two { grid-template-columns: minmax(0, max-content) max-content max-content; }
	dd { margin: 0; }
	button { padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
	button:hover { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
</style>
