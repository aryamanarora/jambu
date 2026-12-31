<script lang="ts">
	import { dbUI, forgetDatabase, measureSaved, saveDatabase } from '$lib/db.svelte';
	import { DB_VERSION } from '$lib/dbMeta';

	let menu: HTMLDetailsElement;
	let confirmDelete = $state(false);
	let deleting = $state(false);
	let actionError = $state<string | null>(null);

	const mb = (bytes: number) => (bytes / 1e6).toFixed(bytes < 10e6 ? 1 : 0);
	const total = $derived(dbUI.totalBytes);
	const saved = $derived(dbUI.savedBytes ?? 0);
	const complete = $derived(total > 0 && saved > total * 0.99);
	const done = $derived(dbUI.saving ? saved + dbUI.progress.received : saved);
	const statusLabel = $derived(
		dbUI.error ? 'Error' : dbUI.saving ? 'Saving' : complete ? 'Saved in full' : 'Loads as you read'
	);

	async function act(action: () => Promise<void>) {
		actionError = null;
		try {
			await action();
			confirmDelete = false;
		} catch (error) {
			actionError = error instanceof Error ? error.message : String(error);
		}
	}
	async function remove() {
		deleting = true;
		await act(forgetDatabase);
		deleting = false;
	}
</script>

<!-- A row of the More menu that opens in place. -->
<details
	class="db-menu"
	bind:this={menu}
	ontoggle={() => {
		if (menu.open) void act(measureSaved);
		else confirmDelete = false;
	}}
>
	<summary class="menu-row">Dictionary data <small class:bad={dbUI.error}>{statusLabel}</small></summary>

	<div class="panel">
		<p>Pages fetch what they need and keep it in this browser. This is version {DB_VERSION} of the data.</p>
		{#if dbUI.error}
			<p class="bad">{dbUI.error}</p>
		{:else}
			<p class="saved">{mb(done)}{total ? ` of ${mb(total)}` : ''} MB saved on this device</p>
		{/if}

		{#if dbUI.saving}
			<div class="progress"><span style="width: {total ? (done / total) * 100 : 0}%"></span></div>
		{:else if !complete}
			<button class="btn primary" onclick={() => act(saveDatabase)}>
				Save all of it{total ? ` (${mb(total - saved)} MB)` : ''}
			</button>
		{/if}

		{#if saved && !dbUI.saving}
			{#if confirmDelete}
				<p>Remove the saved dictionary data from this browser? Pages will fetch it again.</p>
				<div class="actions">
					<button class="btn danger" onclick={remove} disabled={deleting}>
						{deleting ? 'Removing…' : 'Remove'}
					</button>
					<button class="btn" onclick={() => (confirmDelete = false)} disabled={deleting}>Cancel</button>
				</div>
			{:else}
				<button class="delete-link" onclick={() => (confirmDelete = true)}>Remove saved data…</button>
			{/if}
		{/if}

		{#if actionError}<p class="bad">That did not work: {actionError}</p>{/if}
	</div>
</details>

<style>
	.panel {
		display: grid;
		justify-items: start;
		gap: 0.5rem;
		margin: 0.1rem 0.6rem 0.6rem;
		padding-left: 0.7rem;
		border-left: 1px solid var(--border-strong);
		color: var(--muted);
		font-size: 0.96rem;
	}
	p {
		margin: 0;
	}
	.saved {
		color: var(--ink);
	}
	.bad {
		color: var(--bad);
	}
	.progress {
		width: 100%;
		height: 3px;
		background: var(--border);
	}
	.progress span {
		display: block;
		height: 100%;
		background: var(--accent);
		transition: width 0.2s ease;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
	}
	.danger {
		border-color: var(--bad);
		color: var(--bad);
	}
	.danger:hover {
		border-color: var(--bad);
		background: var(--bad);
		color: var(--on-accent);
	}
	button:disabled {
		opacity: 0.55;
		cursor: wait;
	}
	.delete-link {
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--bad);
		font: inherit;
		cursor: pointer;
	}
</style>
