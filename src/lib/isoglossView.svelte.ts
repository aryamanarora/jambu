/**
 * isoglossView.svelte.ts — what is chosen on the page of the isoglosses: how the languages are compared
 * and which of them, and one language, group or sound law among them. The map with its key, the small
 * maps, the table of laws and the lists go by the same choices.
 */
import { base } from '$app/paths';
import type { Searched } from './addressedSearch.svelte';
import { FAMILIES, familyOf, groupColours, groupName } from './branches';
import { CLADE_ORDER } from './clades';
import { conditionalOdds, couplingModel } from './coupling';
import {
	clearest,
	coloursOf,
	COMMON,
	EVERYDAY_WORDS,
	groupsOf,
	likeGroups,
	OLD_LANGUAGES,
	partOf,
	unpackComparison,
	type Comparison,
	type Feature,
	type PackedComparison
} from './isoglosses';
import { shadesOf } from './language';
import { LAW_INDEX, lawFolder } from './laws/folder';
import { bordersFor } from './mapPaint';
import { once } from './once';
import { packedFile, pageFile } from './pageFiles';
import { getIsoglossData, type IsoglossData } from './query';
import type { LanguageListRow } from './types';
import { fieldsFrom, fieldsQuery } from './urlParams';

/** By what the languages are compared. */
export const WAYS = { '': 'Sound laws', words: 'Everyday words', old: 'Reflexes' };

const NOTHING = { by: '', in: '', language: '', law: '', areas: '', old: '', least: '' };
export type IsoglossSearch = typeof NOTHING;
/** The families whose languages can be compared by their sound laws. */
export const LAW_FAMILIES = OLD_LANGUAGES.filter(({ laws }) => laws && (!LAW_INDEX || laws in LAW_INDEX)).map(({ family }) => family);

/** What the model of the old words says about a language with fewer of them is mostly chance. Of the small
 *  families not so many are known. */
const LEAST = 150;
const LEAST_OF_FEW = 50;
const FEW = 1000;
/** It is worked out in the browser, which takes too long for more languages. */
const MOST = 200;
/** a language or group with a colour of its own, as a part of all: it can be compared with so many */
const KNOWN = 1 / 3;
/** the colours of a language that does not have a change */
const WITHOUT = { fill: '--a0', ink: '--muted' };
/** The shades for the model: from how many times the odds on. */
export const ODDS = [1.25, 2, 4];
export const MAPS = 12;
/** A law that can be seen on fewer words of each language draws no line that is worth a map. */
const SEEN = 20;

const files = new Map<string, () => Promise<unknown>>();
function fetched<T>(name: string, ask: () => Promise<T>): Promise<T> {
	if (!files.has(name)) files.set(name, once(ask));
	return files.get(name)!() as Promise<T>;
}
const fetchComparison = (name: string) =>
	fetched(name, async () => {
		const file = name === EVERYDAY_WORDS ? `isoglosses/${name}.bin` : `${await lawFolder(name)}/compared.bin`;
		return unpackComparison(await packedFile<PackedComparison>(file));
	});
const fetchModel = (id: string) => fetched(`model ${id}`, () => getIsoglossData(id));

/** What has a colour of its own on the map: a language, or a group of them. */
export interface Unit {
	id: string;
	name: string;
	clade: string;
	/** nobody speaks it today */
	old: boolean;
	words: number;
	languages: LanguageListRow[];
}
const clades = new Map(CLADE_ORDER.map((clade, i) => [clade, i]));
const byClade = (a: string, b: string) => (clades.get(a) ?? clades.size) - (clades.get(b) ?? clades.size);
const oldClades = new Set(FAMILIES.flatMap(({ old }) => old));

export class IsoglossView implements Searched<IsoglossSearch, Place> {
	languages = $state.raw<LanguageListRow[]>([]);
	#comparisons = $state.raw<Record<string, Comparison>>({});
	#models = $state.raw<Record<string, IsoglossData>>({});
	failure = $state.raw<unknown>(null);

	search = $state.raw<IsoglossSearch>(NOTHING);
	/** the language that is pointed at, on the map or in a list */
	hot = $state<string | null>(null);
	/** how many small maps are open */
	maps = $state(MAPS);
	/** all changes stand in the table, also those that can be seen on few words or are the same in all languages */
	everyLaw = $state(false);

	/** Fetches what the choices need. */
	async load() {
		const [modelled, file] = [this.search.by === 'old', this.#file];
		try {
			const [languages, found] = await Promise.all([
				pageFile<LanguageListRow[]>('languages/list.json'),
				modelled ? fetchModel(file) : fetchComparison(file)
			]);
			this.languages = languages;
			if (modelled) this.#models = { ...this.#models, [file]: found as IsoglossData };
			else this.#comparisons = { ...this.#comparisons, [file]: found as Comparison };
			this.failure = null;
		} catch (error) {
			this.failure = error;
		}
	}

	// ---- what is compared -----------------------------------------------------------------

	/** '' for all of them, which can only be compared by their everyday words */
	family = $derived(this.search.in || (this.search.by === 'words' ? '' : 'Indo-Aryan'));
	/** the language that the old words are from and the laws start with */
	old = $derived(OLD_LANGUAGES.find(({ family }) => family === this.family) ?? OLD_LANGUAGES[0]);
	#file = $derived(this.search.by === 'words' ? EVERYDAY_WORDS : this.search.by === 'old' ? this.old.id : this.old.laws);
	comparison = $derived(this.search.by === 'old' ? null : (this.#comparisons[this.#file] ?? null));
	model = $derived(this.search.by === 'old' ? (this.#models[this.#file] ?? null) : null);
	get complete() {
		return this.comparison !== null || this.model !== null;
	}
	#family = $derived(this.family ? FAMILIES.findIndex(({ name }) => name.startsWith(this.family)) : -1);
	/** Of one or two groups alone there is nothing to compare. */
	hasGroups = $derived(this.#family < 0 || FAMILIES[this.#family].branches.flatMap(({ clades }) => clades).length > 2);
	/** Has each group a colour, or each language? Aryaman's model compares groups, unless it is asked for languages. */
	grouped = $derived(this.hasGroups && (this.search.by === 'old' ? this.search.areas !== 'languages' : this.search.areas === 'groups'));

	#inform = $derived(new Map(this.languages.map((language) => [language[0], language])));
	/** the languages of the comparison by their branches, with their places in it */
	compared = $derived.by(() => {
		const family = this.search.by === 'words' ? this.#family : -1;
		return (this.comparison?.languages ?? [])
			.flatMap((id, place) => {
				const language = this.#inform.get(id);
				return language && (family < 0 || familyOf(language[2]) === family) ? [{ id, place, language }] : [];
			})
			.sort(({ language: a }, { language: b }) => byClade(a[2], b[2]) || a[1].localeCompare(b[1]));
	});
	/** those that are spoken today and have a place on the map */
	onMap = $derived(
		this.compared.flatMap((one) => {
			const [, , , long, lat, , time] = one.language;
			return time || long === null || lat === null ? [] : [{ ...one, long, lat }];
		})
	);

	/** For the model: which languages, or groups, each old word lives on in. */
	#sets = $derived.by((): string[][] => {
		if (!this.model) return [];
		const { cladeSets, langSets } = this.model;
		const sets = this.grouped ? cladeSets : langSets;
		if (this.search.old !== 'without') return sets;
		const old = (id: string) => (this.grouped ? oldClades.has(id) : !!this.#inform.get(id)?.[6]);
		return sets.map((set) => set.filter((id) => !old(id))).filter((set) => set.length);
	});
	/** how many old words are compared */
	get oldWords(): number {
		return this.#sets.length;
	}
	usualLeast = $derived(this.model && this.model.langSets.length < FEW ? LEAST_OF_FEW : LEAST);
	/** how many languages have enough old words for the model, of which only the first ones are in it */
	enough = $derived.by(() => {
		const least = Number(this.search.least) || this.usualLeast;
		const without = this.search.old === 'without';
		return (this.model?.langCount ?? [])
			.filter(([id, count]) => count >= least && !(without && this.#inform.get(id)?.[6]))
			.sort((a, b) => b[1] - a[1])
			.map(([id]) => id);
	});

	units = $derived.by((): Unit[] => {
		const languages = this.model
			? (this.grouped ? this.model.langCount.map(([id]) => id) : this.enough.slice(0, MOST)).flatMap((id) => {
					const language = this.#inform.get(id);
					return language ? [language] : [];
				})
			: this.compared.map(({ language }) => language);
		if (!this.grouped)
			return languages.map((language) => {
				const [id, name, clade, , , words, time] = language;
				return { id, name, clade, old: time > 0, words, languages: [language] };
			});
		const groups = new Map<string, LanguageListRow[]>();
		for (const language of languages) (groups.get(language[2]) ?? groups.set(language[2], []).get(language[2])!).push(language);
		const tooFew = (clade: string) => !!this.model && this.model.cladeSets.filter((set) => set.includes(clade)).length < COMMON;
		return [...groups]
			.map(([clade, languages]) => {
				const words = languages.reduce((sum, [, , , , , words]) => sum + words, 0);
				return { id: clade, name: groupName(clade), clade, old: oldClades.has(clade), words, languages };
			})
			.filter(({ clade, old }) => clade !== 'Other' && !tooFew(clade) && !(old && this.search.old === 'without'))
			.sort((a, b) => byClade(a.clade, b.clade));
	});
	/** the place of its unit for each language */
	unitOf = $derived(new Map(this.units.flatMap(({ languages }, i) => languages.map(([id]): [string, number] => [id, i]))));

	/** How close the units are to each other: in percent, or by the model. NaN if too little is known. */
	like = $derived.by((): number[][] => {
		const { units } = this;
		if (this.model) return couplingModel(this.#sets, units.map(({ id }) => id));
		if (!this.comparison) return [];
		const like = partOf(this.comparison.like, this.compared.map(({ place }) => place));
		return this.grouped ? likeGroups(like, this.compared.map(({ id }) => this.unitOf.get(id) ?? -1), units.length) : like;
	});
	/** how many meanings tell how close two units are, or how many changes both have; for a comparison of languages alone */
	common(a: number, b: number): number {
		return this.comparison!.common[this.compared[a].place][this.compared[b].place];
	}
	/** a number of the table, as the page shows it */
	close = (value: number): string => (Number.isNaN(value) ? '' : this.model ? value.toFixed(2) : `${value}%`);
	/** the living unit that each is closest to */
	closest = $derived(
		this.like.map((row, i) => {
			let best: { unit: Unit; value: number } | null = null;
			row.forEach((value, k) => {
				if (k !== i && !this.units[k].old && !Number.isNaN(value) && value > (best?.value ?? -Infinity)) best = { unit: this.units[k], value };
			});
			return best as { unit: Unit; value: number } | null;
		})
	);
	/** Alike units have alike colours. Those of which too little is known have none, and the old ones neither. */
	colours = $derived.by((): (string | null)[] => {
		const { like, units } = this;
		const living = units.flatMap(({ old }, i) => (old ? [] : [i]));
		const known = living.filter((i) => living.filter((k) => k !== i && !Number.isNaN(like[i][k])).length >= KNOWN * (living.length - 1));
		const colours = coloursOf(partOf(like, known));
		const all: (string | null)[] = units.map(() => null);
		known.forEach((i, k) => (all[i] = colours[k]));
		return all;
	});

	// ---- one language or group ---------------------------------------------------------------

	chosen = $derived(this.search.language ? this.units.findIndex(({ id }) => id === this.search.language) : -1);
	/** how close each unit is to the chosen one; by the model, the logarithm of the odds */
	values = $derived.by((): number[] => {
		if (this.chosen < 0) return [];
		return this.model ? conditionalOdds(this.#sets, this.units.map(({ id }) => id), this.units[this.chosen].id) : this.like[this.chosen];
	});
	ranked = $derived(
		this.values
			.map((value, i) => ({ value, unit: this.units[i], i }))
			.filter(({ value, i }) => i !== this.chosen && !Number.isNaN(value))
			.sort((a, b) => b.value - a.value)
	);
	/** where the shades of the map begin, in percent */
	cuts = $derived(this.model ? [] : shadesOf(this.ranked.filter(({ unit }) => !unit.old).map(({ value }) => value)));
	shade(value: number): string {
		if (!this.model) return `--s${4 - this.cuts.length + this.cuts.filter((cut) => value >= cut).length}`;
		const step = ODDS.filter((odds) => Math.abs(value) >= Math.log(odds)).length;
		return step ? `--${value > 0 ? 's' : 'o'}${step + 1}` : '--a0';
	}

	/** How many times higher the odds are, and the logarithm of that: the coupling J. */
	odds(value: number): string {
		const times = Math.exp(value);
		return `×${times.toFixed(times >= 9.95 ? 0 : times >= 0.995 ? 1 : 2)}`;
	}
	coupling = (value: number): string => `${value <= -0.005 ? '−' : '+'}${Math.abs(value).toFixed(2)}`;

	// ---- one law, and the lines that each law or meaning draws -----------------------------------

	features = $derived(this.comparison?.features ?? []);
	/** the changes by their times */
	stages = $derived((this.comparison?.stages ?? []).map(({ name, date, from }, i, all) => ({ name, date, features: this.features.slice(from, all[i + 1]?.from) })));
	feature = $derived(this.search.by === '' ? (this.features.find(({ outcomes }) => this.search.law && outcomes.some(({ id }) => id === this.search.law)) ?? null) : null);
	/** the change under each of its conditions, and last that a language does not have it, each with its languages on the map */
	groups = $derived(this.feature ? this.groupsOf(this.feature) : []);
	groupsOf(feature: Feature) {
		const groups = groupsOf(feature, this.onMap.map(({ place }) => place));
		return this.search.by ? groups : groups.sort((a, b) => a.outcome - b.outcome);
	}
	/** The colours of what a language has. The first is that of the change as most languages have it, or of the most widespread origin. */
	coloursOf(feature: Feature): (outcome: number) => { fill: string; ink: string } {
		if (!this.search.by) return (outcome) => (feature.outcomes[outcome].id ? groupColours(outcome) : WITHOUT);
		const place = new Map(this.groupsOf(feature).map(({ outcome }, i) => [outcome, i]));
		return (outcome) => groupColours(place.get(outcome)!);
	}

	#neighbours = $derived(bordersFor(this.onMap).map(({ between }) => between));
	/** The place of the chosen language in the comparison: the small maps show what it has in common with others. */
	ownPlace = $derived(this.grouped || this.chosen < 0 ? -1 : (this.compared[this.chosen]?.place ?? -1));
	/** what each language on the map has: its usual outcome, or whether that is the same as in the chosen one */
	#valuesOf(feature: Feature): (number | null)[] | null {
		const own = this.ownPlace < 0 ? null : feature.cells[this.ownPlace]?.outcome;
		if (own === undefined) return null;
		return this.onMap.map(({ place }) => {
			const outcome = feature.cells[place]?.outcome ?? null;
			return outcome === null || own === null ? outcome : Number(outcome === own);
		});
	}
	#often({ cells }: Feature): boolean {
		return !!this.search.by || this.onMap.some(({ place }) => cells[place]!.words >= SEEN);
	}
	/** all changes or meanings that draw a line between languages, those with the clearest ones first */
	lines = $derived(clearest(this.features.filter((feature) => this.#often(feature)), (feature) => this.#valuesOf(feature), this.#neighbours));

	// ---- the address -------------------------------------------------------------------------

	get searching() {
		return !!(this.search.language || this.search.law);
	}
	/** A search has either a language or a law, and another comparison has others to choose from. */
	ask(search: IsoglossSearch) {
		const next = { ...NOTHING, ...search }; // Clear leaves out what is no field
		const changed = (...keys: (keyof IsoglossSearch)[]) => keys.some((key) => next[key] !== this.search[key]);
		const clear = (...keys: (keyof IsoglossSearch)[]) => keys.forEach((key) => (next[key] = ''));
		if (changed('by')) {
			clear('areas', 'old', 'least');
			if (!LAW_FAMILIES.slice(1).includes(next.in)) clear('in'); // the others are not in each of the comparisons
			if ([next.by, this.search.by].includes('old')) clear('language'); // it goes by groups
		}
		if (changed('in')) clear('least'); // the usual number is another one
		if (changed('in', 'areas')) clear('language');
		if (changed('by', 'in', 'language')) clear('law');
		else if (changed('law')) clear('language');
		this.search = next;
		this.maps = MAPS;
	}
	/** The address of a choice, with the same comparison unless it says something else. */
	link(search: Partial<IsoglossSearch> = {}): string {
		const { by, in: family, areas, old, least } = this.search;
		return `${base}/isoglosses${fieldsQuery({ by, in: family, areas, old, least, ...search })}`;
	}
	address() {
		return this.link(this.search);
	}
	read(address: URLSearchParams) {
		const search = fieldsFrom(address, NOTHING);
		if (JSON.stringify(search) === JSON.stringify(this.search)) return;
		this.search = search;
		this.maps = MAPS;
	}
	place() {
		return { search: this.search, maps: this.maps, everyLaw: this.everyLaw, y: Math.round(scrollY) };
	}
	back({ y: _, ...place }: Place) {
		Object.assign(this, place);
	}
}
export type Place = ReturnType<IsoglossView['place']>;
