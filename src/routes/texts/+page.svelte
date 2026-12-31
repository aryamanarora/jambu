<script lang="ts">
	// All texts that words are cited from, by their dates. Each has a line on one axis, from the first
	// year in which it can have been written to the last, or a dot if the year is known.
	import { base } from '$app/paths';
	import { goto } from '$app/navigation';
	import FieldSearch from '$lib/components/FieldSearch.svelte';
	import SortToggle from '$lib/components/SortToggle.svelte';
	import { KIND_GROUPS, kindGroup, kindOf, namesLike, yearLabel, yearMarks, yearsText } from '$lib/texts';

	let { data } = $props();

	const texts = $derived(
		data.texts.map(([id, title, author, language, kind, from, to, circa, words]) => {
			const about = [title.includes(author) ? '' : author, kindOf({ kind, title })].filter(Boolean).join(', ');
			return { id, title, author, about, language: data.languages[language], kind, from, to, words, when: yearsText({ from, to, circa }, 'c.') };
		})
	);
	type Text = (typeof texts)[number];

	/** The last year of each, and its name in the search. */
	const PERIODS: [to: number, name: string][] = [
		[-501, 'Before 500 BCE'],
		[-1, '500 BCE to 1 BCE'],
		[500, '1 to 500 CE'],
		[1000, '500 to 1000'],
		[1300, '1000 to 1300'],
		[1500, '1300 to 1500'],
		[1600, '16th century'],
		[1700, '17th century'],
		[3000, '18th century and later']
	];
	const UNDATED = 'none';

	const nothing = { title: '', author: '', language: '', period: '', kind: '' };
	let search = $state({ ...nothing });
	let sort = $state('');
	export const snapshot = {
		capture: () => ({ search: { ...search }, sort }),
		restore: (before: { search: typeof nothing; sort: string }) => ({ search, sort } = before)
	};

	const found = $derived.by(() => {
		const [title, author] = [search.title.trim(), search.author.trim()].map((typed) => (typed ? namesLike(typed) : null));
		const period = search.period === '' || search.period === UNDATED ? null : Number(search.period);
		const [after, until] = period === null ? [0, 0] : [PERIODS[period - 1]?.[0] ?? -9999, PERIODS[period][0]];
		return texts.filter(
			(text) =>
				(!title || title(text.title)) &&
				(!author || author(text.author)) &&
				(!search.language || text.language === search.language) &&
				(!search.kind || kindGroup(text.kind) === search.kind) &&
				(period === null ? !search.period || text.to === null : text.to !== null && text.to > after && text.from! <= until)
		);
	});
	const by: Record<string, (a: Text, b: Text) => number> = {
		text: (a, b) => a.title.localeCompare(b.title),
		language: (a, b) => a.language.localeCompare(b.language),
		words: (a, b) => a.words - b.words
	};
	const listed = $derived.by(() => {
		const [direction, key] = sort.split('-');
		if (key === 'date') {
			const dated = found.filter(({ to }) => to !== null);
			return direction === 'asc' ? found : [...dated.reverse(), ...found.slice(dated.length)];
		}
		const order = by[key];
		return order ? [...found].sort((a, b) => (direction === 'desc' ? order(b, a) : order(a, b))) : found;
	});

	// The axis spans what was found, in whole centuries. On a phone it is wider than the screen.
	const PHONE_AXIS = 860; // also in the style
	let width = $state(620);
	const axis = $derived.by(() => {
		const dated = found.filter(({ to }) => to !== null);
		const [from, to] = [Math.min(...dated.map((text) => text.from!)), Math.max(...dated.map((text) => text.to!))];
		return dated.length ? { from: Math.floor(from / 100) * 100, to: Math.max(Math.ceil(to / 100), Math.floor(from / 100) + 2) * 100 } : { from: 1000, to: 2000 };
	});
	const place = (year: number) => (year - axis.from) / (axis.to - axis.from);
	const marks = $derived(yearMarks(axis.from, axis.to, width || PHONE_AXIS).map((year) => ({ year, at: place(year) })));

	let chart: HTMLDivElement;
	let body: HTMLElement;
	let shifted = $state(0);
	/** On a phone the axis goes along with the list, so that the lines of the texts in sight are too. */
	function goAlong() {
		if (chart.scrollWidth <= chart.clientWidth) return;
		const { top, height } = body.getBoundingClientRect();
		const text = listed[Math.floor(((innerHeight / 2 - top) / height) * listed.length)];
		if (text?.to) chart.scrollLeft = place(text.to) * chart.scrollWidth - chart.clientWidth * 0.7;
	}

	const count = (n: number, one: string) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;
	const open = ({ id }: Text) => goto(`${base}/texts/${id}`);
</script>

<svelte:head>
	<title>Texts — Jambu</title>
	<meta
		name="description"
		content="The {texts.length} texts that the dictionaries in Jambu cite words from, from the R̥gveda to the early 20th century, with their dates."
	/>
</svelte:head>

<svelte:window onscroll={goAlong} />

<div class="page-strip">
	<FieldSearch
		label="Search the texts"
		bind:values={search}
		onsubmit={() => found.length && found.length < texts.length && open(listed[0])}
		fields={[
			{ key: 'title', label: 'Title', hint: 'Rigveda' },
			{ key: 'author', label: 'Author', hint: 'Tulsidas' },
			{
				key: 'language',
				label: 'Language',
				choices: [
					{ value: '', text: 'Any' },
					...[...data.languages].sort((a, b) => a.localeCompare(b)).map((name) => ({ value: name, text: name }))
				],
				more: true
			},
			{
				key: 'period',
				label: 'Written',
				choices: [
					{ value: '', text: 'At any time' },
					...PERIODS.map(([, text], i) => ({ value: String(i), text })),
					{ value: UNDATED, text: 'Date not known' }
				],
				more: true
			},
			{ key: 'kind', label: 'Kind', choices: [{ value: '', text: 'Any' }, ...KIND_GROUPS.map((text) => ({ value: text, text }))], more: true }
		]}
	/>
</div>

<article>
	<div class="map-head">
		<h1>Texts</h1>
		<p class="facts">
			{#if found.length < texts.length}{found.length} of {count(texts.length, 'text')}{:else}{count(texts.length, 'text')} in {data.languages.length} languages, {count(data.words, 'word')}{/if}
		</p>
		<p class="definition">
			What dictionaries cite words from, the oldest first. A line covers the years in which a text can have been written, a dot
			is a year that is known.
		</p>
	</div>

	{#snippet years()}
		{#each marks as { year, at } (year)}<span style:left="{at * 100}%">{yearLabel(year)}</span>{/each}
	{/snippet}
	{#snippet head(label: string, key: string)}
		<span>{label}<SortToggle {label} sortKey={key} activeSort={sort} onSort={(value) => (sort = value)} /></span>
	{/snippet}

	<!-- the axis of the phone, since the one in the table could not stay in view there -->
	<div class="ruler" aria-hidden="true"><div style:transform="translateX(-{shifted}px)">{@render years()}</div></div>

	<!-- behind the rows, a line for each year on the axis -->
	<div
		class="chart"
		bind:this={chart}
		onscroll={() => (shifted = chart.scrollLeft)}
		style:background-image={marks.map(() => 'linear-gradient(var(--border), var(--border))').join()}
		style:background-position={marks.map(({ at }) => `calc(var(--before) + (100% - var(--before) - var(--after)) * ${at.toFixed(4)}) 0`).join()}
	>
		<table>
			<colgroup><col class="date" /><col class="text" /><col class="language" /><col class="words" /><col /></colgroup>
			<thead>
				<tr>
					<th>{@render head('Date', 'date')}</th>
					<th>{@render head('Text', 'text')}</th>
					<th>{@render head('Language', 'language')}</th>
					<th class="n">{@render head('Words', 'words')}</th>
					<th class="years" aria-label="Timeline">
						<div bind:clientWidth={width}>{@render years()}</div>
					</th>
				</tr>
			</thead>
			<tbody bind:this={body}>
				{#each listed as { id, title, about, language, words, from, to, when } (id)}
					<tr {id}>
						<td class="when">{#if when}{when}{:else}<span class="muted">undated</span>{/if}</td>
						<td class="name">
							<a href="{base}/texts/{id}">{title}</a>{#if about}<span class="muted">{about}</span>{/if}
							<div class="below muted">{when || 'undated'}, {language}, {count(words, 'word')}</div>
						</td>
						<td class="muted">{language}</td>
						<td class="n">{words.toLocaleString('en')}</td>
						<td class="years">
							{#if from !== null && to !== null}
								{@const start = place(from)}
								<div><i class:dot={to - from < 3} style:left="{start * 100}%" style:width="{(place(to) - start) * 100}%"></i></div>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if !found.length}<p class="none muted">No such text.</p>{/if}
</article>

<style>
	article {
		padding-bottom: 4rem;
	}
	.chart {
		--date: 176px;
		--text: clamp(280px, 29vw, 560px);
		--language: 150px;
		--words: 74px;
		--gap: 54px;
		--before: calc(var(--date) + var(--text) + var(--language) + var(--words) + var(--gap));
		--after: 24px;
		margin: 0.4rem var(--side) 0;
		background-size: 1px 100%;
		background-repeat: no-repeat;
	}
	table {
		width: 100%;
		border-spacing: 0;
		table-layout: fixed;
		line-height: 24px;
	}
	.date {
		width: var(--date);
	}
	.text {
		width: var(--text);
	}
	.language {
		width: var(--language);
	}
	.words {
		width: var(--words);
	}
	th,
	td {
		padding: 0;
		overflow: hidden;
		font-weight: 400;
		text-align: left;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	th {
		position: sticky;
		top: calc(var(--bar) + var(--strip));
		z-index: 2;
		height: 34px;
		border-bottom: 1px solid var(--rule);
		background: var(--paper);
		color: var(--muted);
	}
	th > span {
		display: inline-flex;
		align-items: center;
	}
	.n {
		text-align: right;
	}
	td.n,
	.when,
	.years {
		font-variant-numeric: lining-nums tabular-nums;
	}
	td a {
		color: var(--ink);
	}
	.name span {
		margin-left: 0.6rem;
	}
	.years {
		padding: 0 var(--after) 0 var(--gap);
		overflow: visible;
	}
	.years div {
		position: relative;
		height: 24px;
	}
	.years span,
	.ruler span {
		position: absolute;
		transform: translateX(-50%);
	}
	i {
		position: absolute;
		top: 11px;
		min-width: 5px;
		height: 2px;
		background: var(--faint);
	}
	i.dot {
		top: 9px;
		width: 6px !important;
		height: 6px;
		border-radius: 50%;
		transform: translateX(-3px);
	}
	tr:hover a,
	tr:target a {
		color: var(--accent);
	}
	tr:hover i,
	tr:target i {
		background: var(--accent);
	}
	tr {
		scroll-margin-top: calc(var(--bar) + var(--strip) + 3rem);
	}
	.below,
	.ruler {
		display: none;
	}

	@media (max-width: 1180px) {
		.chart {
			--date: 168px;
			--text: 26vw;
			--language: 130px;
			--words: 0px;
			--gap: 24px;
		}
		.words,
		.n {
			display: none;
		}
	}
	@media (max-width: 900px) {
		.chart {
			--date: 150px;
			--text: 27vw;
			--language: 96px;
			--gap: 20px;
			--after: 20px;
		}
		td {
			vertical-align: top;
		}
		.name {
			padding-right: 12px;
			white-space: normal;
		}
	}
	/* On a phone, each line of time stands below its text, on an axis that is wider than the screen
	   and scrolls sideways while the names stay. */
	@media (max-width: 700px) {
		.chart,
		.ruler {
			--inset: 1.7rem; /* half of a year’s name */
		}
		.chart {
			overflow-x: auto;
			background: none !important;
		}
		.ruler {
			display: block;
			position: sticky;
			top: var(--bar);
			z-index: 2;
			overflow: hidden;
			padding: 6px var(--side) 0;
			border-bottom: 1px solid var(--rule);
			background: var(--paper);
			color: var(--muted);
			font-variant-numeric: lining-nums;
		}
		.ruler div {
			position: relative;
			width: calc(860px - 2 * var(--inset));
			height: 28px;
			margin-left: var(--inset);
			white-space: nowrap;
		}
		table,
		tbody,
		tr,
		.years {
			display: block;
		}
		table {
			width: 860px;
		}
		thead,
		.when,
		.name ~ td:not(.years) {
			display: none;
		}
		.name {
			display: block;
			position: sticky;
			left: 0;
			width: calc(100vw - 2 * var(--side));
			padding: 7px 0 0;
			white-space: nowrap;
		}
		.below {
			display: block;
			line-height: 21px;
		}
		.years {
			height: 14px;
			padding: 0 var(--inset);
		}
		i {
			top: 5px;
		}
		i.dot {
			top: 3px;
		}
	}
</style>
