/**
 * isoglosses.ts — how alike languages are, and where the lines between them run. They are compared by
 * their sound laws, as scripts/build_laws.mjs has run them, or by the origins of their everyday words,
 * which src/lib/server/isoglosses.ts collects when the site is built. The page also compares them by the
 * old words that live on in them, with the arithmetic of coupling.ts.
 */
import { mainAxes } from './coupling.ts';
import { closeness, type Everyday } from './pair.ts';

/** What is not the same in all languages: a change of sounds, with the laws that bring it about, or a
 *  meaning, with the old words that the words for it come from. */
export interface Feature {
	/** what the law says, or the meaning */
	name: string;
	/** of the law or the meaning */
	id: string;
	/** the laws, for a change under other conditions in other languages, and NO_LAW for those without it; or old words */
	outcomes: OldWord[];
	/** what each language has, by its place in the list of languages */
	cells: (Cell | null)[];
	/** old words on which a change can be seen in as many languages as possible */
	examples: OldWord[];
}
export interface OldWord {
	id: string;
	word: string;
	gloss?: string;
}
export interface Cell {
	/** the place in the list of outcomes */
	outcome: number;
	/** on how many old words a law can be seen; 1 for an old word itself */
	words: number;
}
export interface Comparison {
	/** by their ids */
	languages: string[];
	/** in percent, for each two of them; NaN if too little is known of both */
	like: number[][];
	/** the number of changes or meanings that both have */
	common: number[][];
	features: Feature[];
	/** the times of the changes, each with the place of its first one */
	stages: Stage[];
}
export interface Stage {
	name: string;
	date: string;
	from: number;
}
/** That a language does not have a change. */
export const NO_LAW: OldWord = { id: '', word: '' };

/** The old languages whose words live on in the languages of a family. `laws`: the name of its sound laws, if
 *  they lead to languages enough for a map. */
export const OLD_LANGUAGES = [
	{ family: 'Indo-Aryan', id: 'Indo-Aryan', name: 'Sanskrit', laws: 'indo-aryan' },
	{ family: 'Dravidian', id: 'PDr', name: 'Proto-Dravidian', laws: 'dravidian' },
	{ family: 'Munda', id: 'PMu', name: 'Proto-Munda', laws: 'munda' },
	{ family: 'Nuristani', id: 'PNur', name: 'Proto-Nuristani', laws: '' }
];
/** The file with the comparison of all languages by their everyday words. */
export const EVERYDAY_WORDS = 'everyday';

// ---- how alike two languages are ----------------------------------------------------

/** With fewer old words in common, a percentage says little. */
export const COMMON = 20;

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

/** A change of sounds, with the laws that bring it about: several, if its conditions are not the same everywhere. */
export interface Change {
	id: string;
	name: string;
	/** for each of the languages that have it, by their places, on how many old words it can be seen */
	laws: { id: string; name: string; seen: Map<number, number> }[];
	examples: OldWord[];
}

/**
 * Compares languages by the sound laws that lead to them from the same old one. Two of them are the more alike
 * the more of the changes that at least one of them has are in both, also if the conditions differ.
 */
export function compareByLaws(languages: string[], changes: Change[], stages: Stage[] = []): Comparison {
	const has = languages.map((_, i) => changes.map(({ laws }) => laws.some(({ seen }) => seen.has(i))));
	const table = (of: (both: number, any: number) => number) =>
		mirrored(has.map((own, a) => has.map((other, b) => (b < a ? of(own.filter((one, k) => one && other[k]).length, own.filter((one, k) => one || other[k]).length) : 0))));
	return {
		languages,
		like: table((both, any) => (any ? Math.round((100 * both) / any) : NaN)),
		common: table((both) => both),
		features: changes.map(({ id, name, laws, examples }, k): Feature => {
			const without = has.some((own) => !own[k]);
			return {
				name,
				id,
				outcomes: [...laws.map(({ id, name }) => ({ id, word: name })), ...(without ? [NO_LAW] : [])],
				cells: languages.map((_, i) => {
					const law = laws.findIndex(({ seen }) => seen.has(i));
					return law < 0 ? { outcome: laws.length, words: 0 } : { outcome: law, words: laws[law].seen.get(i)! };
				}),
				examples
			};
		}),
		stages
	};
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
				cells: lists.map(({ [i]: origin }) => (origin ? { outcome: widespread.indexOf(origin), words: 1 } : null)),
				examples: []
			};
		}),
		stages: []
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

/** What these languages have, the most widespread first, each with the languages that have it. */
export function groupsOf({ cells }: Feature, languages: number[]): { outcome: number; languages: number[] }[] {
	const groups = new Map<number, number[]>();
	for (const language of languages) {
		const cell = cells[language];
		if (!cell) continue;
		const { outcome } = cell;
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
 *  of many. What is known of few languages is left out, and what all have alike. */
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
	return found.filter(({ lines: { known, any } }) => known >= most / 3 && any < 100).sort((a, b) => clear(b) - clear(a));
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
	/** a line for each */
	ids: string;
	/** a line for each, with tabs between them */
	outcomes: string;
	outcomeIds: string;
	/** For each feature and each language that it is known of: how many places after the one before the
	 *  language stands in the list, the place of its outcome, and the number of words unless that is always 1. */
	cells: number[][];
	single: boolean;
	/** places in the list of old words */
	examples: number[][];
	/** a line for each */
	oldIds: string;
	oldWords: string;
	oldGlosses: string;
	stages: Stage[];
}

export function packComparison({ languages, like, common, features, stages }: Comparison): PackedComparison {
	const below = (table: number[][]) => table.flatMap((row, a) => row.slice(0, a)).map((value) => (Number.isNaN(value) ? -1 : value));
	const olds = new Map<string, OldWord>();
	for (const { examples } of features) for (const old of examples) olds.set(old.id, old);
	const place = new Map([...olds.keys()].map((id, i) => [id, i]));
	const single = features.every(({ cells }) => cells.every((cell) => !cell || cell.words === 1));
	return {
		languages,
		like: below(like),
		common: below(common),
		names: features.map(({ name }) => name).join('\n'),
		ids: features.map(({ id }) => id).join('\n'),
		outcomes: features.map(({ outcomes }) => outcomes.map(({ word }) => word).join('\t')).join('\n'),
		outcomeIds: features.map(({ outcomes }) => outcomes.map(({ id }) => id).join('\t')).join('\n'),
		cells: features.map(({ cells }) => {
			let last = -1;
			return cells.flatMap((cell, i) => {
				if (!cell) return [];
				const step = i - last;
				last = i;
				return [step, cell.outcome, ...(single ? [] : [cell.words])];
			});
		}),
		single,
		examples: features.map(({ examples }) => examples.map(({ id }) => place.get(id)!)),
		oldIds: [...olds.keys()].join('\n'),
		oldWords: [...olds.values()].map(({ word }) => word).join('\n'),
		oldGlosses: [...olds.values()].map(({ gloss }) => gloss ?? '').join('\n'),
		stages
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
				const [words, of] = [outcomes[i].split('\t'), outcomeIds[i].split('\t')];
				const cells = languages.map((): Cell | null => null);
				const values = packed.cells[i];
				for (let k = 0, at = -1; k < values.length; ) cells[(at += values[k++])] = { outcome: values[k++], words: single ? 1 : values[k++] };
				return { name, id: ids[i], outcomes: words.map((word, k) => ({ word, id: of[k] })), cells, examples: packed.examples[i].map((place) => olds[place]) };
			});
	return { languages, like: table(packed.like), common: table(packed.common), features, stages: packed.stages };
}
