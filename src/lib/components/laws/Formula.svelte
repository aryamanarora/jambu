<script lang="ts">
	// The formula of a law to change: with the letters that few keyboards have, with what is wrong in it,
	// and with how to write one.
	import { tick } from 'svelte';
	import type { Family, LawError } from '$lib/laws/laws';

	let { text = $bindable(), label = 'Formula', errors, fam, keys, onkeep }: {
		text: string;
		label?: string;
		errors: LawError[];
		fam: Family;
		/** the letters, signs of the notation come after them */
		keys: string[];
		/** Ctrl and Enter */
		onkeep: () => void;
	} = $props();

	let area = $state<HTMLTextAreaElement>();
	let help = $state(false);
	const KEYS = $derived([...keys, '∅', '>', '/', '_', '#', '{', '}']);
	async function type(s: string) {
		if (!area) return;
		const a = area.selectionStart ?? text.length, b = area.selectionEnd ?? a;
		text = text.slice(0, a) + s + text.slice(b);
		await tick();
		area.focus();
		area.setSelectionRange(a + s.length, a + s.length);
	}
	const EXAMPLES: [string, string][] = [
		['p > v / V _ V', 'p becomes v between two vowels'],
		['{ā ī ū} > {a i u} / _ C C', 'each long vowel becomes its short one before two consonants'],
		['a > ∅ / _ #', 'a is lost at the end of the word (# is its edge)'],
		['s T1 > T1[plain] T1[asp]', 's and a stop become the stop twice, the second time aspirated'],
		['t > ṭ / _ // _ r | # _', 't becomes ṭ, but not before r and not at the beginning'],
		['V1 C1 C1 > V1[long] C1', 'a double consonant becomes single and the vowel before it long']
	];
</script>

<div>
	<label>{label}
		<textarea class="search-box word-text" rows={Math.max(2, text.split('\n').reduce((n, line) => n + Math.ceil((line.length + 1) / 46), 0))} spellcheck="false" autocapitalize="off" autocomplete="off"
			placeholder="p > v / V _ V" bind:this={area} bind:value={text}
			onkeydown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onkeep(); } }}></textarea>
	</label>
	<div class="keys" role="toolbar" aria-label="Insert a character">
		{#each KEYS as k (k)}<button type="button" class="word-text" tabindex="-1" onpointerdown={(e) => e.preventDefault()} onclick={() => type(k)}>{k}</button>{/each}
	</div>
	{#each errors as e}
		<p class="error" role="alert">{#if text.trim().split('\n').length > 1}Line {e.line + 1}: {/if}{e.msg}.</p>
	{/each}
	<button type="button" class="help" aria-expanded={help} onclick={() => (help = !help)}>{help ? 'Hide the notation' : 'How to write a law'}</button>
	{#if help}
		<dl>
			{#each EXAMPLES as [f, says]}<dt class="word-text">{f}</dt><dd>{says}</dd>{/each}
			<dt>Classes</dt><dd>{#each fam.about.slice(0, 10) as c, i}{i ? ', ' : ''}<b>{c.name}</b> {c.about.split(':')[0]}{/each}</dd>
			<dt>Several lines</dt><dd>are tried in order at each place of the word; the first that fits applies</dd>
		</dl>
	{/if}
</div>

<style>
	div { display: grid; gap: 0.55rem; }
	label { display: grid; gap: 0.15rem; color: var(--muted); font-size: 0.95rem; }
	textarea { width: 100%; padding: 0.35rem 0.5rem; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font-size: 1.05rem; line-height: 1.5; resize: vertical; }
	textarea:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
	.keys { display: flex; flex-wrap: wrap; gap: 0; margin: -0.25rem 0 0 -0.3rem; }
	.keys button { min-width: 1.6rem; padding: 0.1rem 0.3rem; border: 0; border-radius: 2px; background: none; color: var(--muted); font-size: 1.05rem; cursor: pointer; }
	.keys button:hover { color: var(--accent); }
	.error { margin: 0; color: var(--bad); }
	.help { justify-self: start; padding: 0; border: 0; background: none; color: var(--accent); font: inherit; font-size: 0.95rem; cursor: pointer; }
	.help:hover { text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
	dl { display: grid; margin: 0; font-size: 0.95rem; }
	dt { color: var(--ink); }
	dd { margin: 0 0 0.35rem; color: var(--muted); }
	dd b { color: var(--ink); font-weight: 400; }
	@media (max-width: 960px) {
		.keys { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
		.keys button { flex: none; min-width: 40px; min-height: 44px; font-size: 1.15rem; }
		.help { min-height: 44px; }
	}
</style>
