<script lang="ts">
	// Which language the lab shows. Of a long list only the line with this one stands there until all are asked for.
	import type { LabSource } from '$lib/laws/labState.svelte';

	let { choice, lang, pick }: { choice: Pick<LabSource, 'id' | 'from' | 'groups' | 'languages'>[]; lang: string; pick: (lang: string) => void } = $props();
	/** so many are no long list */
	const FEW = 14;
	const count = $derived(choice.reduce((sum, { languages }) => sum + languages.length, 0));
	/** A family has one line, or one for each of its groups. */
	const lines = $derived(
		choice.flatMap(({ id, from, groups, languages }) =>
			Object.entries(groups ?? { '': languages.map(({ id }) => id) })
				.map(([group, ids]) => ({ key: id + group, from, group, languages: languages.filter((l) => ids.includes(l.id)) }))
				.filter(({ languages }) => languages.length)
		)
	);
	let all = $state(false);
	const long = $derived(count > FEW && lines.length > 1);
	const shown = $derived(long && !all ? lines.filter(({ languages }) => languages.some((l) => l.id === lang)) : lines);
	/** "Pashai: Areti" beside the name of its group */
	const short = (name: string, group: string) => (group && name.startsWith(`${group}: `) ? name.slice(group.length + 2) : name);
	function take(id: string) {
		all = false;
		pick(id);
	}
</script>

<div class="families">
	{#each shown as { key, from, group, languages }, i (key)}
		<div class="langs" role="group" aria-label="{from} to{group ? `, ${group}` : ''}">
			<span aria-hidden="true">{shown[i - 1]?.from === from ? '' : `${from} to`}</span>
			{#if group}<span aria-hidden="true">{group}</span>{/if}
			<div class:wide={!group}>
				{#each languages as l (l.id)}
					<button type="button" aria-pressed={l.id === lang} onclick={() => take(l.id)}>{short(l.name, group)}</button>
				{/each}
				{#if long && !all}<button type="button" class="more" aria-expanded="false" onclick={() => (all = true)}>All languages</button>{/if}
			</div>
		</div>
	{/each}
	{#if long && all}<button type="button" class="more" aria-expanded="true" onclick={() => (all = false)}>Fewer languages</button>{/if}
</div>
<label class="one-lang">
	<span>{choice.find(({ languages }) => languages.some((l) => l.id === lang))?.from ?? choice[0].from} to</span>
	<select class="search-box" value={lang} onchange={(e) => pick(e.currentTarget.value)}>
		{#each lines as { key, from, group, languages } (key)}
			<optgroup label={group ? `${from}, ${group}` : from}>{#each languages as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</optgroup>
		{/each}
	</select>
</label>

<style>
	.families { display: grid; grid-template-columns: auto auto minmax(0, 1fr); justify-items: start; gap: 0.15rem 1.1rem; margin-bottom: 0.8rem; font-size: 1.15rem; }
	.langs { display: contents; }
	.langs > div { display: flex; flex-wrap: wrap; gap: 0 1.1rem; }
	.langs > .wide { grid-column: span 2; }
	span { padding: 0.15rem 0; color: var(--muted); }
	button { padding: 0.15rem 0; border: 0; border-bottom: 1.5px solid transparent; background: none; color: var(--ink); font: inherit; cursor: pointer; }
	button:hover, .more { color: var(--accent); }
	button[aria-pressed='true'] { color: var(--accent); border-color: var(--accent); }
	.more { font-size: 1rem; }
	.one-lang { display: none; }
	@media (max-width: 640px) {
		/* the names of all languages would fill the screen of a phone */
		.families { display: none; }
		.one-lang { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.8rem; font-size: 1.1rem; }
		.one-lang select { flex: 1; min-width: 0; }
	}
</style>
