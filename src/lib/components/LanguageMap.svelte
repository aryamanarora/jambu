<script module lang="ts">
	import { base } from '$app/paths';
	import type { LanguageListRow } from '$lib/types';

	/** The names and places of all languages, which every page of one asks for. */
	let list: Promise<LanguageListRow[]> | undefined;
	const allLanguages = (): Promise<LanguageListRow[]> =>
		(list ??= fetch(`${base}/languages/list.json`)
			.then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
			.catch((error) => {
				list = undefined;
				throw error;
			}));
</script>

<script lang="ts">
	// The map on the page of a language: the languages of today by how much of the basic vocabulary they
	// share with it, or the places of its own dialects. Beside it, what its words come from.
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { BRANCHES, branchOf, cladeTitle, familyOf, FAMILIES } from '$lib/branches';
	import { kindName, placeOf, shadesOf, type LanguageDialect } from '$lib/language';
	import type { LanguageView } from '$lib/languageView.svelte';
	import { project, REGION } from '$lib/coast';
	import AreaMap, { SOUTH_ASIA, type MapMark } from './AreaMap.svelte';

	let { view }: { view: LanguageView } = $props();
	const { language, time, kinds, dialects, compares, values, closest } = $derived(view.page);

	let languages = $state.raw<LanguageListRow[]>([]);
	onMount(() => {
		allLanguages().then((all) => (languages = all)).catch(() => {});
	});

	const number = (n: number) => n.toLocaleString('en');
	const percent = (n: number, of: number) => `${Math.round((100 * n) / of) || '<1'}%`;
	const small = $derived(kinds.filter(({ words }) => words < view.total / 100));
	let all = $state(false);
	const listed = $derived(all || small.length < 3 ? kinds : kinds.filter((kind) => !small.includes(kind)));
	const pageOf = (id: string) => `${base}/languages/${encodeURIComponent(id)}`;

	// ---- the map ---------------------------------------------------------------------

	type Located<T> = T & { long: number; lat: number };
	const located = <T extends { long: number | null; lat: number | null }>(place: T): place is Located<T> => place.long !== null && place.lat !== null;
	const places = $derived(dialects.filter(located));
	/** Where nothing is known about its relatives, its own dialects say more. */
	const canChoose = $derived(places.length > 1);
	/** Where it is spoken: in South Asia, elsewhere on the map, or beyond it. */
	const spoken = $derived.by(() => {
		if (time || !located(language)) return '';
		const { long, lat } = language;
		const [west, east, south, north] = SOUTH_ASIA;
		if (long > west && long < east && lat > south && lat < north) return 'here';
		const [x, y] = project(long, lat);
		return x > 0 && x < REGION.width && y > 0 && y < REGION.height ? 'away' : 'beyond';
	});
	const shows = $derived(view.map ?? (canChoose && compares === 'nothing' ? 'dialects' : 'languages'));

	interface Mark extends MapMark {
		of: { language: LanguageListRow; value?: number } | { dialect: LanguageDialect };
	}
	const cuts = $derived(shadesOf(values.map(([, value]) => value)));
	const step = (value: number) => cuts.filter((cut) => value >= cut).length;
	const shade = (i: number) => `--s${4 - cuts.length + i}`;
	const LONGEST = 21;
	const cut = (name: string) => (name.length > LONGEST ? `${name.slice(0, LONGEST - 1).trimEnd()}…` : name);
	/** a label with a number, which is grey unless its area is dark */
	const labelled = (name: string, value: number, dark = false) => ({
		text: `${cut(name)} ${number(value)}`,
		parts: [`${cut(name)} `, number(value), ''] as MapMark['parts'],
		accent: dark ? '--ink' : '--muted'
	});

	/** the branch of the language, or the family of an old one */
	const hasKin = $derived(familyOf(language.clade) < FAMILIES.length - 1);
	const isKin = $derived.by(() => {
		const [branch, family] = [branchOf(language.clade), familyOf(language.clade)];
		return (clade: string) => hasKin && (branch >= 0 ? branchOf(clade) === branch : familyOf(clade) === family);
	});
	/** Of a few languages the map would say nothing. */
	const hasMap = $derived(hasKin || canChoose || compares !== 'nothing' || spoken === 'here' || spoken === 'away');
	const marks = $derived.by((): Mark[] => {
		if (shows === 'dialects')
			return places.map((dialect) => {
				const { token: id, long, lat, name, words } = dialect;
				return { id, long, lat, words, size: 15, ink: '--ink', fill: '--s2', ...labelled(name, words), of: { dialect } };
			});
		const value = new Map(values);
		return languages.flatMap((row): Mark[] => {
			const [id, name, clade, long, lat, words, age] = row;
			if (long === null || lat === null) return [];
			const mark = { id, long, lat, words, size: words > 4000 ? 15 : words > 900 ? 14 : 13, of: { language: row, value: value.get(id) } };
			if (id === language.id)
				return time === 2 || compares === 'heirs' ? [] : [{ ...mark, size: 17, text: name, ink: '--accent', fill: '--s4' }];
			if (age) return [];
			if (compares === 'nothing') {
				const kin = isKin(clade);
				return [{ ...mark, text: name, ink: kin ? '--ink' : '--muted', fill: kin ? '--s3' : '--s1', quiet: !kin }];
			}
			const its = value.get(id);
			if (its === undefined) return [];
			const near = step(its) >= Math.min(2, cuts.length);
			return [{ ...mark, ...labelled(name, its, near), ink: near ? '--ink' : '--muted', fill: shade(step(its)), quiet: !near }];
		});
	});
	const focus = $derived.by(() => {
		if (shows === 'dialects' || compares === 'heirs') return marks.map(({ id }) => id);
		if (compares === 'origins') return spoken === 'away' ? [language.id] : undefined;
		const kin = marks.filter(({ quiet }) => !quiet).map(({ id }) => id);
		return kin.length ? kin : undefined;
	});

	function open({ of }: Mark) {
		if ('dialect' in of) goto(view.link({ dialect: of.dialect.token }));
		else if (of.language[0] !== language.id) goto(pageOf(of.language[0]));
	}
	const unit = $derived(compares === 'origins' ? '%' : '');
	const legend = $derived(
		cuts.length
			? [`under ${number(cuts[0])}${unit}`, ...cuts.map((cut, i) => (cuts[i + 1] ? `${number(cut)}–${number(cuts[i + 1] - 1)}${unit}` : `${number(cut)}${unit} and more`))]
			: []
	);
	const branchTitle = $derived(BRANCHES[branchOf(language.clade)]?.name ?? FAMILIES[familyOf(language.clade)].name);
</script>

{#snippet origins()}
	{#if view.told}
		<section>
			<h2>Where its words come from</h2>
			{#each listed as { name, words } (name)}
				<a class="row count" href={view.link({ kind: name })}>
					<span class="text">{kindName(name, time)}</span><span class="n">{number(words)}</span><span class="n">{percent(words, view.total)}</span>
				</a>
			{/each}
			{#if listed.length < kinds.length}<button class="all" onclick={() => (all = true)}>{small.length} more with less than 1%</button>{/if}
		</section>
	{/if}
{/snippet}

{#if hasMap}
	<div class="map-spread">
		<div class="map-plate">
			<AreaMap
				{marks}
				names
				{focus}
				own={shows === 'languages' ? language.id : undefined}
				label={shows === 'dialects'
					? `Map of the dialects of ${language.name}. All of them are listed below.`
					: `Map of the languages that are related to ${language.name}. The closest are listed beside it.`}
				bind:hot={view.hot}
				onpick={open}
			>
				{#snippet tip({ of })}
					{#if 'dialect' in of}
						{@const { name, words } = of.dialect}
						{@const place = placeOf(of.dialect)}
						<div>{name}{#if place}<span class="muted">, {place}</span>{/if}</div>
						<div class="muted">{number(words)} {words === 1 ? 'word' : 'words'}</div>
						<div class="again">Tap again to list them</div>
					{:else}
						{@const [id, name, clade] = of.language}
						{@const title = cladeTitle(clade, name)}
						<div>{name}{#if title}<span class="muted">, {title}</span>{/if}</div>
						{#if of.value !== undefined}
							<div class="muted">
								{#if compares === 'origins'}{of.value}% of the everyday meanings that both have a word for go back to the same old word{:else}{number(
										of.value
									)} of these old words live on in it{/if}
							</div>
						{/if}
						{#if id !== language.id}<div class="again">Tap again to open it</div>{/if}
					{/if}
				{/snippet}
			</AreaMap>
		</div>

		<div class="map-key">
			{@render origins()}
			<section>
				{#if canChoose}
					<p class="choice" role="group" aria-label="What the map shows">
						<button aria-pressed={shows === 'languages'} onclick={() => (view.map = 'languages')}
							>{compares === 'origins' ? 'Closest languages' : compares === 'heirs' ? 'Where its words live on' : 'Its place'}</button
						>
						<button aria-pressed={shows === 'dialects'} onclick={() => (view.map = 'dialects')}>{places.length} dialects</button>
					</p>
				{:else if closest.length}
					<h2>{compares === 'heirs' ? 'Where its words live on' : 'Closest languages'}</h2>
				{/if}
				{#if shows === 'dialects'}
					<p class="note">Choose a place on the map for its words. All dialects are listed below.</p>
				{:else}
					{#each closest as { id, name, value } (id)}
						<!-- svelte-ignore a11y_no_static_element_interactions (it only shows the same language on the map) -->
						<div class="row close" class:hot={view.hot === id} onpointerenter={() => (view.hot = id)} onpointerleave={() => (view.hot = null)}>
							<a class="text" href={pageOf(id)}>{name}</a>
							<a class="n" href="{pageOf(language.id)}/{encodeURIComponent(id)}" title="Compare the words of both">{number(value)}{unit}</a>
						</div>
					{/each}
					{#if legend.length}
						<ul class="legend">
							{#each legend as text, i (text)}<li><i style:background="var({shade(i)})"></i>{text}</li>{/each}
						</ul>
					{/if}
					<p class="note">
						{#if compares === 'origins'}
							Of the 150 commonest meanings, as far as both have a word for them, the percentage whose two words go back to the same old
							one. Some origins are guessed from the spelling.
						{:else if compares === 'heirs'}
							The number says how many of its words have a descendant in the language.
						{:else if isKin(language.clade)}
							Too few of its words are linked to older ones to compare it with others, so the map shows its branch, {branchTitle}.
						{:else}
							Too few of its words are linked to older ones to compare it with others.
						{/if}
						{#if spoken === 'beyond'}Its own place is outside this map.{/if}
					</p>
				{/if}
				{#if languages.length && compares === 'origins'}
					<label class="with"
						>Compare it with
						<select onchange={(event) => event.currentTarget.value && goto(`${pageOf(language.id)}/${encodeURIComponent(event.currentTarget.value)}`)}>
							<option value="">another language…</option>
							{#each languages.filter(([id]) => id !== language.id) as [id, name] (id)}<option value={id}>{name}</option>{/each}
						</select></label
					>
				{/if}
			</section>
		</div>
	</div>
{:else}
	<div class="map-key alone">{@render origins()}</div>
{/if}

<style>
	.alone {
		max-width: 26rem;
		padding: 0 var(--side);
	}
	section + section {
		margin-top: 0.7rem;
	}
	.row.count {
		grid-template-columns: minmax(0, 1fr) auto 3.1em;
	}
	.row.close {
		grid-template-columns: minmax(0, 1fr) auto;
	}
	.count .n,
	.close .n {
		text-align: right;
	}
	.count:hover .text,
	.close .text:hover,
	.close .n:hover,
	.close.hot .text {
		color: var(--accent);
	}
	.close .text {
		color: var(--ink);
	}
	.legend {
		display: grid;
		grid-template-columns: repeat(2, max-content);
		grid-auto-flow: column;
		grid-template-rows: repeat(2, auto);
		gap: 0 1.5rem;
		margin: 0;
		padding: 0.5rem 0 0;
		color: var(--muted);
		font-size: 0.9rem;
		line-height: 22px;
		list-style: none;
	}
	.legend i {
		display: inline-block;
		width: 13px;
		height: 13px;
		margin-right: 5px;
		border-radius: 2px;
		transform: translateY(1.5px);
	}
	.with {
		display: flex;
		gap: 0.4rem;
		margin-top: 0.5rem;
		color: var(--muted);
	}
	.with select {
		flex: 1;
		min-width: 0;
		padding: 0 18px 0 0;
		border: 0;
		border-radius: 0;
		background:
			linear-gradient(45deg, transparent 50%, var(--accent) 50%) right 5px center / 5px 5px no-repeat,
			linear-gradient(-45deg, transparent 50%, var(--accent) 50%) right 0 center / 5px 5px no-repeat;
		color: var(--accent);
		appearance: none;
		font: inherit;
		line-height: 26px;
		cursor: pointer;
	}
	.with option {
		background: var(--paper);
		color: var(--ink);
	}
	.again {
		display: none;
		color: var(--accent);
	}
	@media (hover: none) {
		.again {
			display: block;
		}
	}
	@media (max-width: 960px) {
		section {
			break-inside: avoid;
		}
	}
</style>
