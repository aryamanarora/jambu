<script lang="ts">
	// What the reader has changed in the lab, to take along or to give up.
	import type { LabState } from '$lib/laws/labState.svelte';

	let { lab }: { lab: LabState } = $props();
	const laws = $derived(Object.keys(lab.changes).length);
	const notes = $derived(Object.keys(lab.notes).length);
	const some = (n: number, one: string) => (n ? `${n} ${n === 1 ? one : one + 's'}` : '');
	const what = $derived([some(laws, 'law'), some(notes, 'reason')].filter(Boolean).join(' and '));
	let copied = $state(false);
	let text = $state(''); // shown where the browser does not let a page copy
	let sure = $state(false);

	async function copy() {
		try {
			await navigator.clipboard.writeText(lab.mine());
			copied = true;
			setTimeout(() => (copied = false), 1800);
		} catch {
			text = lab.mine();
		}
	}
</script>

{#if what}
	<p>
		{#if sure}
			Remove {what}? They can’t be brought back.
			<button type="button" onclick={() => { sure = false; text = ''; void lab.drop(); }}>Remove</button>
			<button type="button" onclick={() => (sure = false)}>Keep</button>
		{:else}
			You have changed {what}, kept {lab.source.place}.
			<button type="button" onclick={copy}>{copied ? 'Copied' : 'Copy the changes'}</button>
			<button type="button" onclick={() => (sure = true)}>Remove them</button>
		{/if}
	</p>
	{#if text}<textarea class="search-box" readonly rows="8" aria-label="The changes" onfocus={(e) => e.currentTarget.select()}>{text}</textarea>{/if}
{/if}

<style>
	p { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 1rem; margin: 0.2rem 0 0; }
	button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
	button:hover { text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
	textarea { width: 100%; max-width: 46rem; margin-top: 0.4rem; font-size: 0.95rem; }
	@media (max-width: 960px) { button { min-height: 44px; } }
</style>
