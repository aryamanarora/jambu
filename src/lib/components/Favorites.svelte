<script lang="ts">
	// Global favourites setting: pin and order languages / clades so they sort first on the entry
	// and Sounds pages. A row of the More menu; opens a modal.
	import { favorites, type FavToken } from '$lib/prefs.svelte';
	import { getAllDialects, getAllLanguages } from '$lib/query';
	import { CLADE_ORDER, cladeColor } from '$lib/clades';
	import type { Dialect, Language } from '$lib/types';
	import { languageOptions, type SelectOption } from '$lib/languageOptions';
	import SearchableOptions from './SearchableOptions.svelte';

	let open = $state(false);
	let query = $state('');
	let langs = $state<Language[]>([]);
	let dialects = $state<Dialect[]>([]);
	let loaded = $state(false);

	async function ensureLangs() {
		if (loaded) return;
		[langs, dialects] = await Promise.all([getAllLanguages(), getAllDialects()]);
		loaded = true;
	}
	function show() {
		open = true;
		query = '';
		ensureLangs();
	}

	// Keep pinning/reordering here; search and option rows are shared with form filters.
	const results = $derived.by(() => {
		const options: Array<SelectOption & { token: FavToken }> = CLADE_ORDER
			.filter(c => !favorites.has('clade', c))
			.map(c => ({ value: `clade:${c}`, label: c, sub: 'clade', swatch: cladeColor(c), token: { kind: 'clade', id: c, label: c } }));
		const byId = new Map(langs.map(l => [l.id, l]));
		const dialectById = new Map(dialects.map(d => [d.token, d]));
		for (const option of languageOptions(langs, dialects)) {
			const dialect = dialectById.get(option.value);
			const language = byId.get(dialect?.language_id ?? option.value);
			if (!language || favorites.has('lang', language.id)) continue;
			options.push({ ...option, value: `lang:${option.value}`, token: { kind: 'lang', id: language.id, label: language.name, clade: language.clade } });
		}
		return options;
	});
	function add(value: string) {
		const result = results.find(o => o.value === value);
		if (result) favorites.add(result.token);
		query = '';
	}
</script>

<svelte:window onkeydown={event => { if (open && event.key === 'Escape') open = false; }} />

<button class="menu-row" onclick={show}>
	Favorite languages
	{#if favorites.count}<small>{favorites.count}</small>{/if}
</button>

{#if open}
	<div
		class="overlay"
		role="button"
		tabindex="-1"
		aria-label="Close"
		onclick={() => (open = false)}
		onkeydown={(e) => e.key === 'Escape' && (open = false)}
	></div>
	<div class="modal" role="dialog" aria-modal="true" aria-label="Favorites">
		<div class="m-head">
			<h2>Favorites</h2>
			<button class="close" onclick={() => (open = false)} aria-label="Close">✕</button>
		</div>

		{#if favorites.list.length}
			<ul class="pinned">
				{#each favorites.list as t, i (t.kind + t.id)}
					<li>
						<span class="rank">{i + 1}</span>
						<span class="sw" style="background:{cladeColor(t.kind === 'clade' ? t.id : t.clade)}"
						></span>
						<span class="lbl">{t.label}</span>
						<span class="kind">{t.kind}</span>
						<span class="ctrls">
							<button
								onclick={() => favorites.move(i, -1)}
								disabled={i === 0}
								aria-label="Move up">↑</button
							>
							<button
								onclick={() => favorites.move(i, 1)}
								disabled={i === favorites.list.length - 1}
								aria-label="Move down">↓</button
							>
							<button class="rm" onclick={() => favorites.remove(t.kind, t.id)} aria-label="Remove"
								>✕</button
							>
						</span>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">No favourites yet — search below to add some.</p>
		{/if}

		<SearchableOptions options={results} bind:query placeholder="Add a language or clade…" searchLabel="Add a language or clade" requireQuery limit={40} action="+" onSelect={add} focusOnMount />
	</div>
{/if}

<style>
	.overlay {
		position: fixed;
		inset: 0;
		background: rgba(22, 18, 24, 0.28);
		z-index: 1190;
	}
	.modal {
		position: fixed;
		z-index: 1191;
		top: 62px;
		left: 50%;
		transform: translateX(-50%);
		width: min(380px, calc(100vw - 32px));
		max-height: calc(100vh - 84px);
		overflow-y: auto;
		background: var(--surface);
		color: var(--ink);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		box-shadow: var(--shadow-md);
		padding: 14px 16px 16px;
	}
	.m-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 12px;
	}
	.m-head h2 {
		margin: 0;
		font-size: 1.15rem;
	}
	.close {
		background: none;
		border: none;
		color: var(--muted);
		cursor: pointer;
		font-size: 0.95rem;
	}
	.close:hover {
		color: var(--ink);
	}
	.pinned {
		list-style: none;
		margin: 0 0 12px;
		padding: 0;
	}
	.pinned li {
		display: flex;
		align-items: center;
		gap: 7px;
		padding: 4px 0;
	}
	.rank {
		font-size: 0.87rem;
		color: var(--muted);
		width: 1.1em;
		text-align: right;
	}
	.sw {
		width: 11px;
		height: 11px;
		border-radius: 2px;
		flex: none;
	}
	.pinned .lbl {
		flex: 1;
		font-size: 0.98rem;
	}
	.kind {
		font-size: 0.82rem;
		color: var(--muted);
	}
	.ctrls {
		display: inline-flex;
		gap: 2px;
	}
	.ctrls button {
		background: none;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		width: 22px;
		height: 22px;
		cursor: pointer;
		color: var(--ink);
		font-size: 0.9rem;
		line-height: 1;
	}
	.ctrls button:hover:not(:disabled) {
		border-color: var(--berry);
	}
	.ctrls button:disabled {
		opacity: 0.3;
		cursor: default;
	}
	.ctrls .rm:hover {
		border-color: var(--bad);
		color: var(--bad);
	}
	.empty {
		font-size: 0.94rem;
		color: var(--muted);
		margin: 4px 0 12px;
	}

	@media (max-width: 760px) {
		.modal {
			top: 1rem;
			max-height: calc(100dvh - 2rem);
		}
	}
</style>
