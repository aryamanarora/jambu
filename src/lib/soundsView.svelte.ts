/**
 * soundsView.svelte.ts — what is asked on the page of the sound correspondences: which old sound, in which
 * old words and at which place of them, in which languages, and how what became of it is told apart. One
 * query brings all words with the sound; the table, the map and the lists of words go by the same ones.
 */
import { base } from '$app/paths';
import type { Searched } from './addressedSearch.svelte';
import { groupColours, groupName } from './branches';
import { CLADE_ORDER } from './clades';
import { OLD_LANGUAGES } from './isoglosses';
import { inGroups } from './language';
import { once } from './once';
import { pageFile } from './pageFiles';
import { getProtoFamilies, getSoundLanguages, getSoundObservations, getSoundSegments, type ProtoFamily, type ProtoSeg } from './query';
import { summarizeSounds, type SoundForm, type SoundObservation, type SoundSummary } from './soundExplorer';
import { parseSoundPattern, patternInWords } from './soundPattern';
import {
	buildMatrix,
	categoryLabel,
	CONDITIONS,
	conditionLabel,
	DEFAULT_STUDY,
	groupStudy,
	INPUT_FACET_GROUPS,
	inputColumns,
	LANGUAGE_COUNT_FIELDS,
	languageCountError,
	languageOutcomeCounts,
	loadKey,
	matchesLanguageCounts,
	OUTCOME_GROUPS,
	queryFilters,
	readStudy,
	selectedLanguages,
	studySearch,
	type StudyObservation,
	type StudyState
} from './soundStudy';
import type { Language, LanguageListRow } from './types';
import { buildQuery, paramsFromUrl } from './urlParams';

/** The example that the page opens with. */
const FIRST: StudyState = { ...DEFAULT_STUDY, s: 'kṣ' };
/** Stands in a field for what has been chosen there, which can be several things. */
const CHOSEN = '·';
/** These have an order of their own; of all others the most frequent one comes first. */
const IN_ORDER = ['accent', 'syllables', 'reconstruction', 'weight', 'quantity', 'closed'];
/** what is not known, which has no colour */
const UNKNOWN = ['?', 'unknown', 'unmarked'];
/** A language with fewer of them is not on the map: what became of the sound in one word can be chance. */
const LEAST = 3;
export const COLUMNS = 8;
export const WORDS = 120;

export type Order = 'branch' | 'words' | 'name';
type Fields = Record<'p' | 's' | 'word' | 'meaning' | 'only' | 'langs' | 'facet' | 'groupBy', string>;

/** What became of the sound in the words of a language. */
export interface Line {
	id: string;
	name: string;
	clade: string;
	/** in how many of its words the old word has the sound */
	words: number;
	/** by the groups of the old words */
	cells: Map<string, SoundSummary>;
}
/** A word with the places at which its old word has the sound. */
export interface Match {
	form: SoundForm;
	seen: StudyObservation[];
}

const clades = new Map(CLADE_ORDER.map((clade, i) => [clade, i]));
const rankOf = (clade: string) => clades.get(clade) ?? clades.size;
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
const fetchLanguages = once(() => pageFile<LanguageListRow[]>('languages/list.json'));

export class SoundsView implements Searched<StudyState, Place> {
	#families = $state.raw<ProtoFamily[]>([]);
	#languages = $state.raw<LanguageListRow[]>([]);
	/** the languages that have words from the old one, and its sounds with the number of these words */
	#having = $state.raw<{ of: string; languages: Language[]; sounds: ProtoSeg[] }>({ of: '', languages: [], sounds: [] });
	#found = $state.raw<{ key: string; rows: SoundObservation[] } | null>(null);
	failure = $state.raw<unknown>(null);

	search = $state.raw<StudyState>(FIRST);
	order = $state<Order>('branch');
	/** how many columns and words are shown */
	columnsShown = $state(COLUMNS);
	wordsShown = $state(WORDS);
	/** the language that is pointed at, in the table or on the map */
	hot = $state<string | null>(null);

	// ---- the question ----------------------------------------------------------------------

	pattern = $derived(parseSoundPattern(this.search.s, ['Indo-Aryan', 'OIA', 'PIA'].includes(this.search.p)));
	/** nothing is typed, which would mean whole words in an address */
	blank = $derived(!this.search.s.trim());
	error = $derived(this.blank ? '' : this.pattern.error || languageCountError(this.search));
	inWords = $derived(patternInWords(this.pattern));
	/** what the query depends on */
	key = $derived(loadKey(this.search));
	waiting = $derived(!this.blank && !this.error && !this.failure && this.#found?.key !== this.key);
	get complete() {
		return !this.waiting;
	}
	old = $derived.by(() => {
		const { p } = this.search;
		return OLD_LANGUAGES.find(({ id }) => id === p)?.name ?? this.#families.find(({ id }) => id === p)?.name ?? p;
	});

	async load() {
		const { key, search, blank, error } = this;
		try {
			const [languages, families, having, sounds] = await Promise.all([
				fetchLanguages(),
				getProtoFamilies(),
				getSoundLanguages(search.p),
				getSoundSegments(search.p)
			]);
			this.#languages = languages;
			this.#families = families;
			if (search.p === this.search.p) this.#having = { of: search.p, languages: having, sounds };
			if (blank || error || this.#found?.key === key) return;
			const rows = await getSoundObservations(search.p, search.s, {
				filters: queryFilters(search),
				entrySearch: search.entry ? paramsFromUrl(new URLSearchParams(search.entry)) : undefined
			});
			if (key !== this.key) return;
			this.#found = { key, rows };
			this.failure = null;
		} catch (failure) {
			if (key === this.key) this.failure = failure;
		}
	}

	// ---- what was found --------------------------------------------------------------------

	#rows = $derived(this.#found?.rows ?? []);
	#inform = $derived(new Map(this.#languages.map((language) => [language[0], language])));
	language = (id: string): LanguageListRow | undefined => this.#inform.get(id);
	nameOf = (id: string): string => this.#inform.get(id)?.[1] ?? id;
	/** in how many words of each language */
	#counts = $derived(languageOutcomeCounts(this.#rows));
	#chosen = $derived(selectedLanguages(this.search));
	#fits = $derived.by(() => {
		const { search } = this;
		const ids = this.#chosen.length ? this.#chosen : [...this.#counts.keys()];
		return new Set(ids.filter((id) => matchesLanguageCounts({ lemma_count: this.#inform.get(id)?.[5] ?? 0 }, this.#counts.get(id) ?? 0, search)));
	});
	#grouped = $derived(
		groupStudy(
			this.#rows.filter(({ form }) => this.#fits.has(form.language)),
			this.search
		)
	);
	summary = $derived(summarizeSounds(this.#grouped, this.search.unit));
	columns = $derived.by((): string[] => {
		const columns = inputColumns(this.#grouped);
		if (columns.length < 2 || IN_ORDER.includes(this.search.facet)) return columns;
		const often = new Map<string, number>();
		for (const { input } of this.#grouped) often.set(input, (often.get(input) ?? 0) + 1);
		return columns.sort((a, b) => often.get(b)! - often.get(a)!);
	});
	/** what a column is called */
	columnName = (column: string): string => (column === 'all' ? '' : categoryLabel(column));
	/** the one that the map shows */
	column = $derived(this.columns.includes(this.search.mapGroup) ? this.search.mapGroup : (this.columns[0] ?? 'all'));

	#matrix = $derived(buildMatrix(this.#grouped, this.search.unit));
	lines = $derived.by((): Line[] => {
		const lines = [...this.#fits].map((id): Line => {
			const [, name = id, clade = ''] = this.#inform.get(id) ?? [];
			return { id, name, clade, words: this.#counts.get(id) ?? 0, cells: this.#matrix.get(id) ?? new Map() };
		});
		if (this.order === 'words') return lines.sort((a, b) => b.words - a.words || byName(a, b));
		if (this.order === 'name') return lines.sort(byName);
		return lines.sort((a, b) => rankOf(a.clade) - rankOf(b.clade) || byName(a, b));
	});
	groups = $derived.by((): { title: string; lines: Line[] }[] => {
		if (this.order !== 'branch') return [{ title: '', lines: this.lines }];
		const groups: { title: string; lines: Line[] }[] = [];
		for (const line of this.lines) {
			const title = groupName(line.clade);
			if (groups.at(-1)?.title !== title) groups.push({ title, lines: [] });
			groups.at(-1)!.lines.push(line);
		}
		return groups;
	});

	/** What became of the sound, first what is most frequent in the most languages. */
	outcomes = $derived.by((): string[] => {
		const often = new Map<string, number>();
		for (const { cells } of this.lines)
			for (const { total, outcomes } of cells.values())
				outcomes.forEach(({ sound, percent }, i) => often.set(sound, (often.get(sound) ?? 0) + (!i && total >= LEAST ? 1 : percent / 1e5)));
		for (const sound of UNKNOWN) if (often.has(sound)) often.set(sound, -1);
		return [...often].sort((a, b) => b[1] - a[1]).map(([sound]) => sound);
	});
	#ranks = $derived(new Map(this.outcomes.map((sound, i) => [sound, i])));
	rank = (sound: string): number => (UNKNOWN.includes(sound) ? Infinity : (this.#ranks.get(sound) ?? Infinity));
	colours = (sound: string) => groupColours(this.rank(sound));

	/** the languages on the map, with what became of the sound in the column that it shows */
	onMap = $derived(
		this.lines.flatMap(({ id, cells }) => {
			const language = this.#inform.get(id);
			const cell = cells.get(this.column);
			if (!language || !cell || (cell.total < LEAST && !this.#chosen.length)) return [];
			const [, , , long, lat, , time] = language;
			return time || long === null || lat === null ? [] : [{ id, long, lat, language, cell }];
		})
	);
	/** in how many of them each outcome is the most frequent one */
	usual = $derived.by(() => {
		const often = new Map<string, number>();
		for (const { cell } of this.onMap) often.set(cell.outcomes[0].sound, (often.get(cell.outcomes[0].sound) ?? 0) + 1);
		return [...often].map(([sound, languages]) => ({ sound, languages })).sort((a, b) => b.languages - a.languages || this.rank(a.sound) - this.rank(b.sound));
	});

	// ---- the words -------------------------------------------------------------------------

	/** They are shown instead of the table. */
	listing = $derived(!!this.search.detail);
	/** all matches in the words of the language, before one outcome is chosen */
	#listed = $derived.by(() => {
		const { detail, cellInput } = this.search;
		if (!detail) return [];
		return this.#grouped.filter(({ form, input }) => (detail === '*' || form.language === detail) && (!cellInput || input === cellInput));
	});
	became = $derived(summarizeSounds(this.#listed, this.search.unit));
	matches = $derived.by(() => {
		const { r, text } = this.search;
		const typed = text.trim().toLowerCase();
		return this.#listed.filter(
			({ outcome, form: { word, parentWord, gloss, id } }) =>
				(!r || outcome === r) && (!typed || [word, parentWord, gloss, id].some((one) => one.toLowerCase().includes(typed)))
		);
	});
	words = $derived.by((): Match[] => {
		const words = new Map<string, Match>();
		for (const one of this.matches) (words.get(one.form.id) ?? words.set(one.form.id, { form: one.form, seen: [] }).get(one.form.id)!).seen.push(one);
		return [...words.values()];
	});

	// ---- the fields ------------------------------------------------------------------------

	#entry = $derived(new URLSearchParams(this.search.entry));
	/** What is asked beside the fields, each with what it would be without it. */
	conditions = $derived.by((): { text: string; without: Partial<StudyState> }[] => {
		const { search } = this;
		const having = this.#having.of === search.p ? this.#having.languages : [];
		const without = (ids: string[]) => ({ langs: this.#chosen.filter((id) => !ids.includes(id)).join('|') });
		const branches = [...new Set(having.map(({ clade }) => clade))]
			.map((clade) => ({ clade, ids: having.filter((language) => language.clade === clade).map(({ id }) => id) }))
			.filter(({ ids }) => ids.length > 1 && ids.every((id) => this.#chosen.includes(id)));
		const whole = new Set(branches.flatMap(({ ids }) => ids));
		const limit = (min: string, max: string, of: string) => `${min && max ? `${min} to ${max}` : min ? `at least ${min}` : `at most ${max}`} ${of}`;
		return [
			...Object.entries(queryFilters(search)).map(([key, value]) => ({ text: conditionLabel(key, String(value)), without: { [key]: '' } })),
			...[...this.#entry]
				.filter(([key]) => !['form', 'gloss', 'relaxed', 'page', 'sort'].includes(key))
				.map(([key, value]) => ({ text: `${ENTRY_FIELDS[key] ?? key}: ${value}`, without: { entry: buildQuery(this.#entry, { [key]: '' }).slice(1) } })),
			...branches.map(({ clade, ids }) => ({ text: groupName(clade), without: without(ids) })),
			...this.#chosen.filter((id) => !whole.has(id)).map((id) => ({ text: this.nameOf(id), without: without([id]) })),
			...(search.outcomeMin || search.outcomeMax
				? [{ text: `Languages with ${limit(search.outcomeMin, search.outcomeMax, 'such words')}`, without: { outcomeMin: '', outcomeMax: '' } }]
				: []),
			...(search.totalMin || search.totalMax
				? [{ text: `Languages with ${limit(search.totalMin, search.totalMax, 'words in all')}`, without: { totalMin: '', totalMax: '' } }]
				: [])
		];
	});
	/** The sounds of the old language as its grammars order them, without what is hardly ever found. */
	sounds = $derived.by((): string[][] => {
		const { of, sounds } = this.#having;
		if (of !== this.search.p || !sounds.length) return [];
		return inGroups(sounds.filter(({ seg, total }) => /^\p{Ll}/u.test(seg) && 500 * total >= sounds[0].total).map(({ seg }) => seg));
	});
	#filters = $derived(Object.entries(queryFilters(this.search)).map(([key, value]) => conditionLabel(key, String(value))));
	choices = $derived.by(() => {
		const having = this.#having.of === this.search.p ? this.#having.languages : [];
		const branches = [...new Set(having.map(({ clade }) => clade))].sort((a, b) => rankOf(a) - rankOf(b));
		const chosen = (texts: string[]) => (texts.length ? [{ value: CHOSEN, text: texts.join(', ') }] : []);
		return {
			families: this.#families.length
				? this.#families.map(({ id, name }) => ({ value: id, text: OLD_LANGUAGES.find((old) => old.id === id)?.name ?? name }))
				: [{ value: this.search.p, text: this.old }],
			only: [
				{ value: '', text: 'Any' },
				...chosen(this.#filters),
				...CONDITIONS.flatMap(({ key, label, values }) => values.map(([value, text]) => ({ value: `${key}:${value}`, text, group: label })))
			],
			languages: [
				{ value: '', text: 'All' },
				...chosen(this.#chosen.map(this.nameOf)),
				...branches.map((clade) => ({ value: `branch:${clade}`, text: groupName(clade), group: 'Branches' })),
				...having.map(({ id, name }) => ({ value: id, text: name, group: 'Languages' }))
			],
			columns: [
				{ value: '', text: 'One for all' },
				...INPUT_FACET_GROUPS.flatMap(({ label, options }) => options.map(([value, text]) => ({ value, text, group: label })))
			],
			outcomes: OUTCOME_GROUPS.map(([value, text]) => ({ value: value === DEFAULT_STUDY.groupBy ? '' : value, text }))
		};
	});
	fields = $derived.by((): Fields => {
		const { p, s, facet, groupBy } = this.search;
		return {
			p,
			s,
			word: this.#entry.get('form') ?? '',
			meaning: this.#entry.get('gloss') ?? '',
			only: this.#filters.length ? CHOSEN : '',
			langs: this.#chosen.length ? CHOSEN : '',
			facet: facet === DEFAULT_STUDY.facet ? '' : facet,
			groupBy: groupBy === DEFAULT_STUDY.groupBy ? '' : groupBy
		};
	});
	/** The search for what stands in the fields now. */
	asked(next: Fields): StudyState {
		const { search, fields: before } = this;
		const asked: StudyState = {
			...search,
			p: next.p || DEFAULT_STUDY.p,
			s: next.s,
			entry: buildQuery(this.#entry, { form: next.word, gloss: next.meaning, relaxed: next.word.trim() || next.meaning.trim() ? '1' : '' }).slice(1),
			facet: next.facet || DEFAULT_STUDY.facet,
			groupBy: next.groupBy || DEFAULT_STUDY.groupBy
		};
		if (next.only !== before.only) {
			const [key, value] = next.only.split(':');
			if (next.only) Object.assign(asked, { [key]: value });
			else for (const key of Object.keys(queryFilters(search))) Object.assign(asked, { [key]: '' });
		}
		if (next.langs !== before.langs) {
			const [, clade] = next.langs.split('branch:');
			const added = clade ? this.#having.languages.filter((language) => language.clade === clade).map(({ id }) => id) : [next.langs];
			asked.langs = next.langs ? [...new Set([...this.#chosen, ...added])].join('|') : '';
		}
		if (next.p !== before.p) Object.assign(asked, { langs: '', detail: '', dialect: '' });
		// what was chosen among the results of another question
		if (['p', 's', 'facet', 'groupBy', 'only', 'word', 'meaning'].some((key) => next[key as keyof Fields] !== before[key as keyof Fields]))
			Object.assign(asked, { mapGroup: '', cellInput: '', r: '', text: '' });
		return asked;
	}

	// ---- the address -----------------------------------------------------------------------

	/** What is chosen, unless it says something else. */
	with = (search: Partial<StudyState>): StudyState => ({ ...this.search, ...search });
	link(search: Partial<StudyState> = {}): string {
		const asked = this.with(search);
		const query = new URLSearchParams(studySearch(asked));
		// without it the page opens with its example
		if (asked.s === DEFAULT_STUDY.s) query.set('s', asked.s);
		const text = query.toString();
		return `${base}/correspondences${text && `?${text}`}`;
	}
	get searching() {
		return JSON.stringify(this.search) !== JSON.stringify(FIRST);
	}
	ask(search: StudyState) {
		if (search.detail !== this.search.detail || search.r !== this.search.r) this.wordsShown = WORDS;
		this.search = search;
	}
	address() {
		return this.link();
	}
	read(address: URLSearchParams) {
		const search = address.size ? readStudy(address) : FIRST;
		if (JSON.stringify(search) !== JSON.stringify(this.search)) this.ask(search);
	}
	place() {
		const { search, order, columnsShown, wordsShown } = this;
		return { search, order, columnsShown, wordsShown, y: Math.round(scrollY) };
	}
	back({ y: _, ...place }: Place) {
		Object.assign(this, place);
	}
}
export type Place = ReturnType<SoundsView['place']>;

/** What else the old words can be searched by in an address, with its name. */
const ENTRY_FIELDS: Record<string, string> = {
	word: 'Old words with',
	etymology: 'Etymology',
	notes: 'Note',
	source: 'Source',
	source_ids: 'Source',
	tags: 'Tag',
	roots: 'Only roots',
	sections: 'Only headings',
	loans: 'Only sources of loans',
	comparisons: 'Only compared across families',
	earliest: 'Only the earliest'
};
