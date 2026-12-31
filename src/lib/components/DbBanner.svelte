<script lang="ts">
	// Pages fetch the parts of the dictionary they need by themselves. This slim banner only appears
	// when that fails, or while a large part is on its way.
	import { dbUI } from '$lib/db.svelte';

	const LARGE = 1_500_000;
	const mb = (bytes: number) => (bytes / 1e6).toFixed(1);
	const { received, expected } = $derived(dbUI.progress);
	const busy = $derived(expected > LARGE && !dbUI.saving);
</script>

{#if dbUI.outdated || dbUI.error || busy}
	<div class="db-banner" role={busy ? undefined : 'alert'}>
		{#if dbUI.outdated}
			<span class="msg">Jambu was updated while this page was open.</span>
			<button class="load" onclick={() => location.reload()}>Reload</button>
		{:else if dbUI.error}
			<span class="msg">
				<span class="err">Couldn’t reach the dictionary data</span>
				<span class="muted">({dbUI.error})</span>.
			</span>
			<button class="load" onclick={() => location.reload()}>Try again</button>
		{:else}
			<div class="bar" style="--p:{(received / expected) * 100}%"></div>
			<span class="msg">Loading dictionary… <b>{mb(received)}</b> of {mb(expected)} MB</span>
		{/if}
	</div>
{/if}

<style>
	.db-banner {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 12px;
		flex-wrap: wrap;
		padding: 8px 16px;
		background: var(--surface);
		border-bottom: 1px solid var(--border-strong);
		font-size: 0.98rem;
		overflow: hidden;
	}
	.bar {
		position: absolute;
		inset: 0 auto 0 0;
		width: var(--p, 0%);
		background: color-mix(in srgb, var(--berry) 16%, transparent);
		transition: width 0.2s ease;
		z-index: 0;
	}
	.msg {
		position: relative;
		z-index: 1;
	}
	.muted {
		color: var(--muted);
	}
	.err {
		color: var(--bad);
	}
	.load {
		position: relative;
		z-index: 1;
		border: 1px solid var(--accent);
		background: none;
		color: var(--accent);
		border-radius: var(--radius-sm);
		padding: 4px 14px;
		font-size: 0.96rem;
		cursor: pointer;
		white-space: nowrap;
	}
	.load:hover {
		color: var(--plum-hover);
		border-color: var(--plum-hover);
	}
</style>
