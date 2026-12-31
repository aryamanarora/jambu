/**
 * pair.ts — what the page of two languages shows: which of the two each other language is closer to,
 * which sounds of the one stand for which of the other, their words for the same meanings, and the old
 * words that both have. It is worked out in the browser from the words of the two languages
 * (language.ts) and two files that src/lib/server/meanings.ts writes.
 */
import { glossKey, isVowel, letterOf, placedSounds, sortKey, type Lexicon, type LexiconWord, type OlderWord, type PlacedSound } from './language.ts';
import { meaningName, type MeaningList } from './meaning.ts';
import { segmentFeatures } from './phonology.ts';
import { looseSpelling } from './spelling.ts';

/** One thing for the first language and one for the second. */
export type Two<T> = [T, T];
const both = <A, B>([a, b]: Two<A>, make: (one: A, side: 0 | 1) => B): Two<B> => [make(a, 0), make(b, 1)];

// ---- how close two languages are ----------------------------------------------------

/** For each of the commonest meanings: which old word the word of a language comes from, by its place
 *  in the list of that meaning. It is 0 where nobody knows, or the language has no word for it. */
export type Everyday = Record<string, number[]>;
/** How many of them there are. */
export const EVERYDAY = 150;
/** With fewer in common, a percentage says little about two languages. */
export const ENOUGH = 50;

export interface Closeness {
	/** the meanings that both have a word of known origin for */
	both: number;
	/** those of them for which both words come from the same old one, in percent */
	percent: number;
}
export function closeness(a: number[] = [], b: number[] = []): Closeness | null {
	let [known, same] = [0, 0];
	a.forEach((origin, i) => {
		if (!origin || !b[i]) return;
		known++;
		if (origin === b[i]) same++;
	});
	return known >= ENOUGH ? { both: known, percent: Math.round((100 * same) / known) } : null;
}

/** The map: from how many points on a language counts as closer to one of the two, much closer and so on. */
export const STEPS = [5, 10, 20];
/** With less than this in common with both, it is close to neither: what they share is mostly loans. */
export const SOME = 20;
/** -3 to -1 closer to the first, 0 as close to both, 1 to 3 closer to the second */
export function lean([a, b]: Two<number>): number {
	const steps = Math.max(a, b) < SOME ? 0 : STEPS.filter((step) => Math.abs(b - a) >= step).length;
	return b > a ? steps : 0 - steps;
}

// ---- the old words that both have ---------------------------------------------------

export interface Shared {
	/** the nearest word that the words of both come from */
	old: OlderWord;
	/** the language of the two that has this word itself; the words of the other come from it */
	own: 0 | 1 | null;
	/** the other one has borrowed it from there */
	taken: boolean;
	/** the words of each, those two first that are most alike */
	words: Two<LexiconWord[]>;
	/** the glosses of the one have no word in common with those of the other */
	differs: boolean;
	/** by which it finds its place in a list of the old words, and in one of the meanings */
	key: string;
	meaning: string;
}

/** Words of a gloss that say nothing by themselves. */
const LITTLE = new Set(
	('a an and as at be by etc for from her his in into is it its kind my no not of off on one or out some sort that the to up which who with your').split(' ')
);
const stem = (word: string): string =>
	word.length < 5 ? word : word.replace(/(ing|ed|es|s|ly)$/, '').replace(/([^aeiouls])\1$/, '$1').replace(/e$/, '');
/** The words by which two glosses are compared: ‘to cook rice’ has cook and rice. */
export function sensesOf(gloss: string): Set<string> {
	let bare = gloss.toLowerCase();
	if (/[([]/.test(bare)) bare = bare.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
	// a brother-in-law is also a brotherinlaw
	if (bare.includes('-')) bare += ` ${(bare.match(/\p{L}+(-\p{L}+)+/gu) ?? []).join(' ').replaceAll('-', '')}`;
	const words = bare.match(/\p{L}+|\p{N}+/gu) ?? [];
	const telling = words.filter((word) => !LITTLE.has(word));
	return new Set((telling.length ? telling : words).map(stem));
}

/** How alike two spellings are, from 0 to 1, by the changes that lead from one to the other. */
export function likeness(a: string, b: string): number {
	let row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const next = [i];
		for (let k = 1; k <= b.length; k++) next[k] = Math.min(next[k - 1] + 1, row[k] + 1, row[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
		row = next;
	}
	return 1 - row[b.length] / Math.max(a.length, b.length, 1);
}

const add = <Key, Value>(lists: Map<Key, Value[]>, key: Key, value: Value) =>
	(lists.get(key) ?? lists.set(key, []).get(key)!).push(value);

/** The word itself, if others come from it, and all that lie above it, the nearest first. */
function* line(word: LexiconWord): Generator<string> {
	if (word.id) yield word.id;
	for (let { older } = word; older; older = older.older) if (older.id) yield older.id;
}

export function sharedWords(lexicons: Two<Lexicon>): Shared[] {
	const olds = new Map<string, OlderWord>();
	const seen = both(lexicons, ({ words }) => {
		const ids = new Set<string>();
		for (const word of words) {
			for (const id of line(word)) ids.add(id);
			for (let { older } = word; older && !olds.has(older.id); older = older.older) olds.set(older.id, older);
		}
		return ids;
	});
	const from = both(lexicons, ({ words }, side) => {
		const found = new Map<string, LexiconWord[]>();
		for (const word of words)
			for (const id of line(word)) {
				if (!seen[1 - side].has(id)) continue;
				add(found, id, word);
				break;
			}
		return found;
	});
	// A word can have met a nearer one, such as its own loan in the other language. Its cognate there would
	// then stand alone, so it is in the row of that one as well.
	const alone = both(from, (_, side) => new Set([...from[1 - side].keys()].filter((id) => !from[side].has(id))));
	lexicons.forEach(({ words }, side) => {
		if (alone[side].size) for (const word of words) for (const id of line(word)) if (alone[side].has(id)) add(from[side], id, word);
	});
	const list: Shared[] = [];
	// many words have the same gloss
	const known = new Map<string, Set<string>>();
	const sensesIn = (gloss: string) => known.get(gloss) ?? known.set(gloss, sensesOf(gloss)).get(gloss)!;
	for (const [id, words] of from[0]) {
		const [others, old] = [from[1].get(id), olds.get(id)];
		if (!others || !old) continue;
		const told = both([words, others], (words) => words.map((word) => ({ word, senses: sensesIn(word.gloss) })));
		const all = both(told, (words) => new Set(words.flatMap(({ senses }) => [...senses])));
		const common = new Set([...all[0]].filter((sense) => all[1].has(sense)));
		const own = words.some((word) => word.id === id) ? 0 : others.some((word) => word.id === id) ? 1 : null;
		const ordered = mostAlikeFirst(told, common);
		list.push({
			old,
			own,
			taken: own !== null && (own ? words : others).some(({ loan }) => loan),
			words: ordered,
			differs: all[0].size > 0 && all[1].size > 0 && !common.size,
			key: sortKey(old.word),
			meaning: glossKey(ordered[0][0].gloss || ordered[1][0].gloss)
		});
	}
	return list;
}

type Told = { word: LexiconWord; senses: Set<string> };
const inCommon = (a: Set<string>, b: Set<string>) => [...a].filter((sense) => b.has(sense)).length;
/** The two words that are most alike in meaning and spelling go to the front. Of many words only those
 *  are compared that have most of a common meaning. */
function mostAlikeFirst(told: Two<Told[]>, common: Set<string>): Two<LexiconWord[]> {
	const MOST = 8;
	const share = ({ senses }: Told) => inCommon(senses, common) / (senses.size || 1);
	const [ours, others] = both(told, (words) =>
		(words.length > MOST ? [...words].sort((a, b) => share(b) - share(a)).slice(0, MOST) : words).map((one) => ({
			...one,
			spelled: looseSpelling(one.word.word)
		}))
	);
	let best: { words: LexiconWord[]; score: number } = { words: [], score: -1 };
	for (const a of ours)
		for (const b of others) {
			const same = inCommon(a.senses, b.senses);
			const score = same / (a.senses.size + b.senses.size - same || 1) + likeness(a.spelled, b.spelled);
			if (score > best.score) best = { words: [a.word, b.word], score };
		}
	return both(told, (words, side) => [best.words[side], ...words.map(({ word }) => word).filter((word) => word !== best.words[side])]);
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** as in a dictionary: ā stands with a, and what has no letters comes last */
const alphabetical = (a: string, b: string) => compare(letterOf(a), letterOf(b)) || compare(a, b);

export type SharedOrder = 'old' | 'common' | 'meaning';
export function sortShared(shared: Shared[], order: SharedOrder): Shared[] {
	const byWord = (a: Shared, b: Shared) => alphabetical(a.key, b.key);
	if (order === 'old') return [...shared].sort(byWord);
	if (order === 'common') return [...shared].sort((a, b) => b.old.heirs - a.old.heirs || byWord(a, b));
	return [...shared].sort((a, b) => Number(!a.meaning) - Number(!b.meaning) || alphabetical(a.meaning, b.meaning) || byWord(a, b));
}

// ---- which sounds stand for each other ------------------------------------------------

/** A sound of an old word at one place: 0 at its start, 1 in the middle, 2 at the end. */
export interface OldSound {
	name: string;
	at: number;
	/** how many old words show this pair of sounds there, and how many have the sound there at all */
	count: number;
	total: number;
}
/** A sound of the first language that stands where the second one has another; '' if it has none. */
export interface Correspondence {
	sounds: Two<string>;
	/** most of the old sounds are vowels */
	vowel: boolean;
	/** how many old words show it */
	count: number;
	/** the old sounds that both come from, the most frequent first */
	from: OldSound[];
	/** the rows of these old words, the best known first, each with the two words that show it in front */
	rows: Shared[];
}
export interface Correspondences {
	/** how many old words are compared */
	words: number;
	/** of the old sounds that at least one of the two still has, the percentage that are the same in both */
	same: number;
	/** where they differ, the most frequent first */
	differing: Correspondence[];
}

/** A vowel does not become n or v: an ending begins there. */
const isEnding = ({ name, to }: PlacedSound) => isVowel(name) && to !== '' && segmentFeatures(to[0]).kind === 'C' && !/^r/.test(name.normalize('NFD'));

/**
 * What stands for what in the words that both languages have from the same old ones, which are in the
 * same row. Of each old word the two are compared that are most alike, so that it counts once, whatever
 * is derived from it.
 */
export function correspondences(lexicons: Two<Lexicon>, shared: Shared[], ids: Two<string>, living: Two<boolean>): Correspondences {
	// one of the two can be the old language itself, with whose sounds those of the other are compared
	const isOld = both(ids, (id, side) => lexicons[1 - side].old?.id === id);
	const etymon = (word: LexiconWord, side: 0 | 1): string => (isOld[side] ? word.id : (word.sounds?.from.id ?? ''));
	const seen = both(lexicons, ({ words }, side) => new Set(words.map((word) => etymon(word, side))));
	const compared = both(lexicons, ({ words }, side) =>
		words.filter((word) => {
			const id = etymon(word, side);
			return id && seen[1 - side].has(id) && !word.word.includes(' ');
		})
	);
	const sounds = both(compared, (words, side) => placedSounds(words, living[side]));
	const from = both(compared, (words, side) => {
		const found = new Map<string, LexiconWord[]>();
		for (const word of words) add(found, etymon(word, side), word);
		return found;
	});
	const rows = both(lexicons, (_, side) => {
		const found = new Map<LexiconWord, Shared[]>();
		for (const row of shared) for (const word of row.words[side]) add(found, word, row);
		return found;
	});
	const unchanged = (placed: PlacedSound[]) => placed.map((sound) => ({ ...sound, to: sound.name }));

	/** in how many old words each old sound is, by its place */
	const totals = new Map<string, number>();
	interface Found {
		sounds: Two<string>;
		from: Map<string, OldSound>;
		shown: { row: Shared; pair: Two<LexiconWord>; known: number }[];
	}
	const found = new Map<string, Found>();
	let [words, all, same] = [0, 0, 0];
	for (const [id, ours] of from[0]) {
		let best: { row: Shared; pair: Two<LexiconWord>; placed: Two<PlacedSound[]>; alike: boolean; score: number } | null = null;
		for (const a of ours)
			for (const b of from[1].get(id) ?? []) {
				const row = rows[0].get(a)?.find((row) => rows[1].get(b)?.includes(row));
				if (!row) continue;
				const own: Two<PlacedSound[] | undefined> = [sounds[0].get(a), sounds[1].get(b)];
				const placed: Two<PlacedSound[]> = [
					isOld[0] ? unchanged(own[1] ?? []) : (own[0] ?? []),
					isOld[1] ? unchanged(own[0] ?? []) : (own[1] ?? [])
				];
				const length = Math.min(placed[0].length, placed[1].length);
				if (!length || placed[0].some(({ name }, i) => i < length && name !== placed[1][i].name)) continue;
				const kept = placed[0].filter(({ to }, i) => i < length && to === placed[1][i].to).length;
				const alike = a.gloss !== '' && a.gloss === b.gloss;
				const score = 4 * kept - a.word.length - b.word.length + Number(alike);
				if (!best || score > best.score) best = { row, pair: [a, b], placed, alike, score };
			}
		if (!best) continue;
		words++;
		const { row, pair, placed, alike } = best;
		const heirs = (pair[0].sounds ?? pair[1].sounds)!.from.heirs;
		const shown = new Set<string>();
		const isFirst = (what: string) => !shown.has(what) && !!shown.add(what);
		for (let i = 0; i < Math.min(placed[0].length, placed[1].length); i++) {
			const [{ name, at, to: a }, { to: b }] = [placed[0][i], placed[1][i]];
			if (isEnding(placed[0][i]) || isEnding(placed[1][i])) break;
			// a final vowel has mostly given way to an ending
			if (at === 2 && isVowel(name)) continue;
			const old = `${name}\n${at}`;
			if (isFirst(old)) totals.set(old, (totals.get(old) ?? 0) + 1);
			if (!a && !b) continue;
			all++;
			if (a === b) {
				same++;
				continue;
			}
			const key = `${a}\n${b}`;
			const one = found.get(key) ?? found.set(key, { sounds: [a, b], from: new Map(), shown: [] }).get(key)!;
			const source = one.from.get(old) ?? one.from.set(old, { name, at, count: 0, total: 0 }).get(old)!;
			if (isFirst(`${old}\n${key}`)) source.count++;
			if (isFirst(`: ${key}`)) one.shown.push({ row, pair, known: heirs * (alike ? 3 : 1) });
		}
	}
	const differing = [...found.values()].map((one): Correspondence => {
		const from = [...one.from].map(([key, source]) => ({ ...source, total: totals.get(key)! })).sort((a, b) => b.count - a.count);
		const vowels = from.filter(({ name }) => isVowel(name)).reduce((sum, { count }) => sum + count, 0);
		return {
			sounds: one.sounds,
			vowel: 2 * vowels > from.reduce((sum, { count }) => sum + count, 0),
			count: one.shown.length,
			from,
			rows: one.shown
				.sort((a, b) => b.known - a.known)
				.map(({ row, pair }) => ({ ...row, words: both(row.words, (list, side) => [pair[side], ...list.filter((word) => word !== pair[side])]) }))
		};
	});
	return {
		words,
		same: all ? Math.round((100 * same) / all) : 0,
		differing: differing.sort((a, b) => b.count - a.count)
	};
}

// ---- the same meanings ----------------------------------------------------------------

/** The word of one language for each meaning that it has one for, in the order of their numbers. */
export interface PackedMeanings {
	/** the numbers of the meanings, each as the step from the one before */
	ids: number[];
	/** a line for each */
	words: string;
	/** the places of the loans */
	loans: number[];
	/** 1 + place in the list below of the old word that it comes from, 0 if nobody knows */
	olds: number[];
	/** the places of those whose old word is guessed from the spelling */
	guessed: number[];
	/** the public ids of their entries, '' for those that have none */
	oldIds: string;
	oldWords: string;
}
export interface MeantWord {
	word: string;
	loan: boolean;
	/** the old word that it comes from */
	old: { id: string; word: string } | null;
	/** That is a guess from its spelling: no source says so. */
	guessed: boolean;
}
/** A meaning that both languages have a word for. */
export interface Meant {
	id: number;
	name: string;
	topic: string;
	/** place in the list of all meanings, the commonest first */
	rank: number;
	words: Two<MeantWord>;
	/** both words come from the same old one; null if that of one of them is not known */
	same: boolean | null;
	/** the old word of at least one of them is a guess */
	guessed: boolean;
}

export function unpackMeanings({ ids, words, loans, olds, guessed, oldIds, oldWords }: PackedMeanings): Map<number, MeantWord> {
	const spelled = oldWords.split('\n');
	const old = oldIds.split('\n').map((id, i) => ({ id, word: spelled[i] }));
	const [borrowed, guesses] = [new Set(loans), new Set(guessed)];
	const list = ids.length ? words.split('\n') : [];
	let id = 0;
	return new Map(
		list.map((word, i): [number, MeantWord] => [
			(id += ids[i]),
			{ word, loan: borrowed.has(i), old: old[olds[i] - 1] ?? null, guessed: guesses.has(i) }
		])
	);
}

export type MeantOrder = 'common' | 'meaning' | 'topic';
export function sortMeant(meant: Meant[], order: MeantOrder): Meant[] {
	if (order === 'common') return meant;
	const byName = (a: Meant, b: Meant) => compare(a.name, b.name);
	return [...meant].sort(order === 'meaning' ? byName : (a, b) => compare(a.topic, b.topic) || a.rank - b.rank);
}

/** The meanings that both have a word for, the commonest first. */
export function sameMeanings([a, b]: Two<Map<number, MeantWord>>, { topics, meanings }: MeaningList): Meant[] {
	return meanings.flatMap(([id, name, topic], rank): Meant[] => {
		const [one, other] = [a.get(id), b.get(id)];
		if (!one || !other) return [];
		const same = one.old && other.old && one.old.id === other.old.id && one.old.word === other.old.word;
		return [{ id, name: meaningName(name), topic: topics[topic], rank, words: [one, other], same, guessed: one.guessed || other.guessed }];
	});
}
