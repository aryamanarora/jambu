/**
 * isoglosses.ts — how alike languages are, and where the lines between them run. They are compared by
 * what became of the old sounds in them or by the origins of their everyday words, which
 * src/lib/server/isoglosses.ts collects when the site is built. The page also compares them by the old
 * words that live on in them, with the arithmetic of coupling.ts.
 */
import { mainAxes } from './coupling.ts';
import { isVowel, mainOutcomes, placedName, placedSounds, soundsIn, type LexiconWord, type OlderWord, type PlacedSound } from './language.ts';
import { closeness, type Everyday } from './pair.ts';
import { segmentFeatures } from './phonology.ts';

/** What is not the same in all languages: an old sound at one place of the word, with what became of it,
 *  or a meaning, with the old words that the words for it come from. */
export interface Feature {
	/** ‘k-’ at the start of words, ‘-k-’ in the middle and ‘-k’ at the end, or a meaning */
	name: string;
	/** the number of the meaning; '' for a sound */
	id: string;
	/** sounds ('' if it is lost), or old words */
	outcomes: OldWord[];
	/** what each language has, by its place in the list of languages */
	cells: (Cell | null)[];
	/** old words that show what usually became of the sound, in as many languages as possible */
	examples: OldWord[];
}
export interface OldWord {
	/** '' for a sound */
	id: string;
	word: string;
	gloss?: string;
}
export interface Cell {
	/** how many old words show it */
	total: number;
	/** what became of the sound in how many of them, the most frequent first */
	to: [outcome: number, words: number][];
}
export interface Comparison {
	/** by their ids */
	languages: string[];
	/** in percent, for each two of them; NaN if too little is known of both */
	like: number[][];
	/** the number of old words or meanings that both have */
	common: number[][];
	features: Feature[];
}

/** The old languages whose words live on in the languages of a family. Of Nuristani ones too few are known
 *  to compare them by what became of its sounds. */
export const OLD_LANGUAGES = [
	{ family: 'Indo-Aryan', id: 'Indo-Aryan', name: 'Sanskrit', sounds: true },
	{ family: 'Dravidian', id: 'PDr', name: 'Proto-Dravidian', sounds: true },
	{ family: 'Munda', id: 'PMu', name: 'Proto-Munda', sounds: true },
	{ family: 'Nuristani', id: 'PNur', name: 'Proto-Nuristani', sounds: false }
];
/**
 * The old language with whose sounds those of a language are compared, from the number of its words that
 * go back to each one: the one of the whole family if it has enough of them, so that all languages of the
 * family can be compared, and not a reconstruction of one branch. Otherwise the most frequent one.
 */
export function oldLanguageOf(family: string, words: Map<string, number>): string | undefined {
	const ofFamily = OLD_LANGUAGES.find((old) => old.sounds && old.family === family)?.id ?? '';
	return (words.get(ofFamily) ?? 0) >= 100 ? ofFamily : [...words].sort((a, b) => b[1] - a[1])[0]?.[0];
}
/** The file with the comparison of all languages by their everyday words. */
export const EVERYDAY_WORDS = 'everyday';

// ---- how alike two languages are ----------------------------------------------------

/** What became of each sound of an old word, in their order; several things, if several words come from it. */
type Fates = (Set<string> | undefined)[];

/** The old words that live on in a language with the fates of their sounds. New endings are left out: they
 *  begin where a vowel has become a consonant, and a final vowel can be one as well. */
export function fatesOf(words: Map<LexiconWord, PlacedSound[]>): Map<string, Fates> {
	const isEnding = (old: string, to: string) => to !== '' && segmentFeatures(to[0]).kind === 'C' && !old.normalize('NFD').startsWith('r');
	const fates = new Map<string, Fates>();
	for (const [{ word, sounds }, placed] of words) {
		if (word.includes(' ')) continue;
		const { id } = sounds!.from;
		const own = fates.get(id) ?? fates.set(id, []).get(id)!;
		for (const [i, { name, at, to }] of placed.entries()) {
			if (isVowel(name) && (at === 2 || isEnding(name, to))) break;
			(own[i] ??= new Set()).add(to);
		}
	}
	return fates;
}

/** With fewer old words in common, a percentage says little. */
export const COMMON = 20;

/**
 * In how many percent of the sounds of their common old words two languages have the same. What nearly all
 * languages with the word have brings no two of them closer to each other, so it counts little, and what
 * only the two have counts in full. A sound that both have lost does not count at all.
 */
export function likeSounds(languages: Map<string, Fates>[]): Pick<Comparison, 'like' | 'common'> {
	const n = languages.length;
	const table = () => Array.from({ length: n }, () => new Array<number>(n).fill(0));
	const [alike, compared, common] = [table(), table(), table()];
	const having = new Map<string, [language: number, fates: Fates][]>();
	languages.forEach((words, language) => {
		for (const [id, fates] of words) (having.get(id) ?? having.set(id, []).get(id)!).push([language, fates]);
	});
	for (const all of having.values()) {
		all.forEach(([a], i) => all.slice(0, i).forEach(([b]) => common[a][b]++));
		const longest = Math.max(...all.map(([, fates]) => fates.length));
		for (let k = 0; k < longest; k++) {
			const known = all.flatMap(([language, { [k]: fate }]) => (fate ? [{ language, to: [...fate] }] : []));
			const often = new Map<string, number>();
			for (const { to } of known) for (const one of to) often.set(one, (often.get(one) ?? 0) + 1);
			known.forEach(({ language: a, to }, i) => {
				for (const { language: b, to: other } of known.slice(0, i)) {
					const same = to.filter((one) => other.includes(one));
					const kept = same.filter(Boolean);
					if (same.length && !kept.length) continue;
					const weight = same.length ? 1 - (Math.min(...kept.map((one) => often.get(one)!)) - 2) / known.length : 1;
					compared[a][b] += weight;
					if (same.length) alike[a][b] += weight;
				}
			});
		}
	}
	return {
		like: mirrored(alike.map((row, a) => row.map((sum, b) => (common[a][b] < COMMON || !compared[a][b] ? NaN : Math.round((100 * sum) / compared[a][b]))))),
		common: mirrored(common)
	};
}
/** A table of which only the part below the diagonal is filled, with the same above it. */
const mirrored = (table: number[][]): number[][] => table.map((row, a) => row.map((_, b) => (a === b ? 100 : table[Math.max(a, b)][Math.min(a, b)])));

/** The part of such a table for some of the languages. */
export const partOf = (table: number[][], languages: number[]): number[][] => languages.map((a) => languages.map((b) => table[a][b]));

/** How alike groups of languages are: the average of all pairs. */
export function likeGroups(like: number[][], groups: number[], count: number): number[][] {
	const sums = Array.from({ length: count }, () => Array.from({ length: count }, () => [0, 0]));
	like.forEach((row, a) =>
		row.forEach((value, b) => {
			if (a === b || Number.isNaN(value) || groups[a] < 0 || groups[b] < 0) return;
			const sum = sums[groups[a]][groups[b]];
			sum[0] += value;
			sum[1]++;
		})
	);
	return sums.map((row, a) => row.map(([sum, pairs], b) => (a === b ? 100 : pairs ? Math.round(sum / pairs) : NaN)));
}

/** A sound says nothing about a language that shows it in fewer old words. */
const IN_WORDS = 3;
/** It is worth a map if one in so many languages shows it, and at least a few. */
const IN_LANGUAGES = 12;
const FEW = 5;
const EXAMPLES = 5;

/** Compares languages by what became of the sounds of old words that live on in them. */
export function compareSounds(
	languages: { id: string; living: boolean; words: LexiconWord[] }[],
	glossOf: (id: string) => string
): Comparison {
	const placed = languages.map(({ words, living }) => placedSounds(words, living));
	type Place = { total: number; outcomes: { to: string; count: number }[] };
	const known = new Map<string, { places: (Place | null)[]; shown: Map<string, number> }>();
	const olds = new Map<string, OlderWord>();
	placed.forEach((words, language) => {
		for (const { name, places } of soundsIn(words))
			places.forEach((place, at) => {
				if (!place || place.total < IN_WORDS) return;
				const outcomes = mainOutcomes(place);
				if (!outcomes.length) return;
				const key = placedName(name, at);
				const sound = known.get(key) ?? known.set(key, { places: languages.map(() => null), shown: new Map() }).get(key)!;
				sound.places[language] = { total: place.total, outcomes };
				// the old words in which it became what is usual here, and the others
				const regular = new Set(outcomes[0].words.map(({ sounds }) => sounds!.from.id));
				const all = new Map(place.outcomes.flatMap(({ words }) => words.map(({ sounds }) => [sounds!.from.id, sounds!.from])));
				for (const [id, old] of all) {
					olds.set(id, old);
					sound.shown.set(id, (sound.shown.get(id) ?? 0) + (regular.has(id) ? 1 : -1));
				}
			});
	});
	const living = languages.filter((language) => language.living).length;
	const features = [...known]
		.filter(([, { places }]) => places.filter((place, i) => place && languages[i].living).length >= Math.max(FEW, living / IN_LANGUAGES))
		.map(([name, { places, shown }]): Feature => {
			const often = new Map<string, number>();
			for (const place of places) place?.outcomes.forEach(({ to }, i) => often.set(to, (often.get(to) ?? 0) + (i ? 0.01 : 1)));
			const outcomes = [...often].sort((a, b) => b[1] - a[1]).map(([to]) => to);
			return {
				name,
				id: '',
				outcomes: outcomes.map((word) => ({ id: '', word })),
				cells: places.map((place) => place && { total: place.total, to: place.outcomes.map(({ to, count }) => [outcomes.indexOf(to), count]) }),
				examples: [...shown]
					.sort((a, b) => b[1] - a[1])
					.slice(0, EXAMPLES)
					.map(([id]) => ({ id, word: olds.get(id)!.word, gloss: glossOf(id) }))
			};
		});
	return { languages: languages.map(({ id }) => id), ...likeSounds(placed.map(fatesOf)), features };
}

/** Compares languages by the old words that their words for the same meanings come from. The list of a
 *  language refers to them by their places, from 1 on. */
export function compareWords(meanings: { id: string; name: string; origins: OldWord[] }[], everyday: Everyday): Comparison {
	const languages = Object.keys(everyday);
	const lists = Object.values(everyday);
	const close = lists.map((own, a) => lists.map((other, b) => (b < a ? closeness(own, other) : null)));
	return {
		languages,
		like: mirrored(close.map((row) => row.map((one) => one?.percent ?? NaN))),
		common: mirrored(close.map((row) => row.map((one) => one?.both ?? 0))),
		features: meanings.map(({ id, name, origins }, i): Feature => {
			const often = new Map<number, number>();
			for (const { [i]: origin } of lists) if (origin) often.set(origin, (often.get(origin) ?? 0) + 1);
			const widespread = [...often].sort((a, b) => b[1] - a[1]).map(([origin]) => origin);
			return {
				name,
				id,
				outcomes: widespread.map((origin) => origins[origin - 1]),
				cells: lists.map(({ [i]: origin }) => (origin ? { total: 1, to: [[widespread.indexOf(origin), 1]] } : null)),
				examples: []
			};
		})
	};
}

// ---- colours ------------------------------------------------------------------------

/** What is not known of two languages is taken to be as usual for the two. */
function completed(like: number[][]): number[][] {
	const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);
	const known = like.map((row) => mean(row.filter((value) => !Number.isNaN(value))));
	const all = mean(known);
	return like.map((row, a) => row.map((value, b) => (Number.isNaN(value) ? known[a] + known[b] - all : value)));
}
/** The table with the average of each row and column taken out, so that only the differences count. */
function centred(table: number[][]): number[][] {
	const means = table.map((row) => row.reduce((sum, value) => sum + value, 0) / row.length);
	const all = means.reduce((sum, value) => sum + value, 0) / means.length;
	return table.map((row, a) => row.map((value, b) => value - means[a] - means[b] + all));
}
/** From 0 to 1. The few that differ most from all others do not take the room from the rest. */
function stretched(values: number[]): number[] {
	const inOrder = [...values].sort((a, b) => a - b);
	const aside = Math.floor(values.length * 0.04);
	const [low, high] = [inOrder[aside], inOrder.at(-1 - aside)!];
	return values.map((value) => (high > low ? Math.max(0, Math.min(1, (value - low) / (high - low))) : 0.5));
}

/**
 * A colour for each language, so that alike colours stand for alike languages. The two axes along which
 * they differ most give the hue and its strength, the third how much of the paper shows through: so the
 * same colours are pale on white paper and dark on black.
 */
export function coloursOf(like: number[][]): string[] {
	if (like.length < 2) return like.map(() => colour(0, 0, 0.4));
	const places = mainAxes(centred(completed(like)));
	const [x, y, z] = [0, 1, 2].map((axis) => stretched(places.map((place) => place[axis] ?? 0)));
	return places.map((_, i) => {
		const [across, up] = [x[i] - 0.5, y[i] - 0.5];
		return colour(Math.atan2(up, across), Math.min(1, 1.7 * Math.hypot(across, up)), 0.56 - 0.26 * z[i]);
	});
}
/** A colour of this hue and strength, all of them equally bright (OKLCH). */
function colour(hue: number, strength: number, cover: number): string {
	const [light, a, b] = [0.66, 0.16 * strength * Math.cos(hue), 0.16 * strength * Math.sin(hue)];
	const [l, m, s] = [
		light + 0.3963377774 * a + 0.2158037573 * b,
		light - 0.1055613458 * a - 0.0638541728 * b,
		light - 0.0894841775 * a - 1.291485548 * b
	].map((root) => root ** 3);
	const channels = [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
	].map((linear) => {
		const value = linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055;
		return Math.round(255 * Math.max(0, Math.min(1, value)));
	});
	return `rgba(${channels.join(', ')}, ${cover.toFixed(2)})`;
}

// ---- lines --------------------------------------------------------------------------

/** What a language usually has: the most frequent, and others that are in every third old word. */
export const usual = ({ total, to }: Cell): number[] => to.filter(([, words], i) => !i || 3 * words >= total).map(([outcome]) => outcome);

/** What is usual in these languages, the most widespread first, each with the languages that have it. */
export function groupsOf({ cells }: Feature, languages: number[]): { outcome: number; languages: number[] }[] {
	const groups = new Map<number, number[]>();
	for (const language of languages) {
		const cell = cells[language];
		if (!cell) continue;
		const [[outcome]] = cell.to;
		(groups.get(outcome) ?? groups.set(outcome, []).get(outcome)!).push(language);
	}
	return [...groups]
		.map(([outcome, languages]) => ({ outcome, languages }))
		.sort((a, b) => b.languages.length - a.languages.length || a.outcome - b.outcome);
}

/** How clear the lines are that something draws between languages. */
export interface Clearness {
	/** how many languages it is known of */
	known: number;
	/** in how many percent of all neighbours both have the same */
	near: number;
	/** and in how many percent of any two languages */
	any: number;
}
/** What each language has, by a number, or null if nobody knows; and which of them are neighbours. */
export function clearness(values: (number | null)[], neighbours: [number, number][]): Clearness {
	const count = new Map<number, number>();
	for (const value of values) if (value !== null) count.set(value, (count.get(value) ?? 0) + 1);
	const known = [...count.values()].reduce((sum, n) => sum + n, 0);
	const both = neighbours.filter(([a, b]) => values[a] !== null && values[b] !== null);
	const same = both.filter(([a, b]) => values[a] === values[b]);
	const pairs = [...count.values()].reduce((sum, n) => sum + n * (n - 1), 0);
	const percent = (part: number, whole: number) => (whole ? (100 * part) / whole : 0);
	return { known, near: percent(same.length, both.length), any: percent(pairs, known * (known - 1)) };
}

/** What has clear lines comes first: neighbours mostly agree, any two languages often do not, and it is known
 *  of many. What is known of few languages is left out. */
export function clearest(
	features: Feature[],
	valuesOf: (feature: Feature) => (number | null)[] | null,
	neighbours: [number, number][]
): { feature: Feature; lines: Clearness }[] {
	const found = features.flatMap((feature) => {
		const values = valuesOf(feature);
		return values ? [{ feature, lines: clearness(values, neighbours) }] : [];
	});
	const most = Math.max(0, ...found.map(({ lines }) => lines.known));
	const clear = ({ lines: { known, near, any } }: { lines: Clearness }) => near * (near - any) * Math.sqrt(known);
	return found.filter(({ lines }) => lines.known >= most / 3).sort((a, b) => clear(b) - clear(a));
}

// ---- the file -----------------------------------------------------------------------

/** The comparison as columns, for the page to fetch. */
export interface PackedComparison {
	languages: string[];
	/** for each language with every one before it in the list; -1 if too little is known */
	like: number[];
	common: number[];
	/** a line for each feature */
	names: string;
	/** a line for each, or '' if they have none */
	ids: string;
	/** a line for each, with tabs between them */
	outcomes: string;
	outcomeIds: string;
	/** For each feature: how many places after the one before a language stands in the list, how many words
	 *  show something rare that is not listed, how many outcomes are listed, and these with their words. If
	 *  every language has one thing alone: the step and the place of the outcome. */
	cells: number[][];
	single: boolean;
	/** places in the list of old words */
	examples: number[][];
	/** a line for each */
	oldIds: string;
	oldWords: string;
	oldGlosses: string;
}

export function packComparison({ languages, like, common, features }: Comparison): PackedComparison {
	const below = (table: number[][]) => table.flatMap((row, a) => row.slice(0, a)).map((value) => (Number.isNaN(value) ? -1 : value));
	const olds = new Map<string, OldWord>();
	for (const { examples } of features) for (const old of examples) olds.set(old.id, old);
	const place = new Map([...olds.keys()].map((id, i) => [id, i]));
	const single = features.every(({ cells }) => cells.every((cell) => !cell || (cell.total === 1 && cell.to.length === 1)));
	return {
		languages,
		like: below(like),
		common: below(common),
		names: features.map(({ name }) => name).join('\n'),
		ids: features.some(({ id }) => id) ? features.map(({ id }) => id).join('\n') : '',
		outcomes: features.map(({ outcomes }) => outcomes.map(({ word }) => word).join('\t')).join('\n'),
		outcomeIds: features.some(({ id }) => id) ? features.map(({ outcomes }) => outcomes.map(({ id }) => id).join('\t')).join('\n') : '',
		cells: features.map(({ cells }) => {
			let last = -1;
			return cells.flatMap((cell, i) => {
				if (!cell) return [];
				const step = i - last;
				last = i;
				if (single) return [step, cell.to[0][0]];
				const listed = cell.to.reduce((sum, [, words]) => sum + words, 0);
				return [step, cell.total - listed, cell.to.length, ...cell.to.flat()];
			});
		}),
		single,
		examples: features.map(({ examples }) => examples.map(({ id }) => place.get(id)!)),
		oldIds: [...olds.keys()].join('\n'),
		oldWords: [...olds.values()].map(({ word }) => word).join('\n'),
		oldGlosses: [...olds.values()].map(({ gloss }) => gloss ?? '').join('\n')
	};
}

export function unpackComparison(packed: PackedComparison): Comparison {
	const { languages, single } = packed;
	const lines = (text: string) => text.split('\n');
	const table = (values: number[]) => {
		let at = 0;
		return mirrored(languages.map((_, a) => languages.map((_, b) => (b < a ? (values[at] < 0 ? (at++, NaN) : values[at++]) : 0))));
	};
	const [ids, outcomes, outcomeIds] = [lines(packed.ids), lines(packed.outcomes), lines(packed.outcomeIds)];
	const [oldWords, oldGlosses] = [lines(packed.oldWords), lines(packed.oldGlosses)];
	const olds = lines(packed.oldIds).map((id, i): OldWord => ({ id, word: oldWords[i], gloss: oldGlosses[i] }));
	const features = !packed.names
		? []
		: lines(packed.names).map((name, i): Feature => {
				const [words, of] = [outcomes[i].split('\t'), (outcomeIds[i] ?? '').split('\t')];
				const cells = languages.map((): Cell | null => null);
				const values = packed.cells[i];
				for (let k = 0, at = -1; k < values.length; ) {
					at += values[k++];
					if (single) {
						cells[at] = { total: 1, to: [[values[k++], 1]] };
						continue;
					}
					const [rest, count] = [values[k++], values[k++]];
					const to = Array.from({ length: count }, (): [number, number] => [values[k++], values[k++]]);
					cells[at] = { total: to.reduce((sum, [, words]) => sum + words, rest), to };
				}
				return {
					name,
					id: ids[i] ?? '',
					outcomes: words.map((word, k) => ({ word, id: of[k] ?? '' })),
					cells,
					examples: (packed.examples[i] ?? []).map((place) => olds[place])
				};
			});
	return { languages, like: table(packed.like), common: table(packed.common), features };
}
