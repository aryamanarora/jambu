/**
 * language.ts — what the page of one language shows: all its words, what they come from, what became
 * of the old sounds in them, and the languages that are closest to it. src/lib/server/languages.ts
 * collects it when the site is built. The words are one packed file for each language, which the page
 * reads as a whole: so the search of a single language needs no database.
 */
import { segmentFeatures, segmentKey } from './phonology.ts';
import { looseSpelling } from './spelling.ts';
import type { Language, Reference, TextYears } from './types';

/** The last two kinds say nothing about how old a word is: compounds and derived words, whose links lead
 *  to the words that they are built from, and those that nobody has linked to any other word. */
export const BUILT = 'Built from other words';
export const UNLINKED = 'Not linked yet';
export const tellsOrigin = (kind: string): boolean => kind !== BUILT && kind !== UNLINKED;

/** What words come from. They refer to it by its place in the list. */
export interface Kind {
	name: string;
	loan: boolean;
	words: number;
}
/** Its name in a language of this time: of an old word nobody has to say yet where it comes from. */
export const kindName = (name: string, time: LanguagePage['time']): string => (time && name === UNLINKED ? 'No older word known' : name);
export interface LanguageSource extends Pick<Reference, 'id' | 'short' | 'source' | 'editor' | 'ocr' | 'lemma_count'> {
	/** how many words of the language it gives */
	words: number;
	/** what tells it from another source with the same name, such as the state of a volume of the census */
	apart?: string;
}
export interface LanguageDialect {
	/** the tag of its words */
	token: string;
	id: string;
	name: string;
	location: string;
	long: number | null;
	lat: number | null;
	glottocode: string;
	quality: string;
	words: number;
}
/** The data has remarks on the source after the place, or in its stead. */
const REMARK = /coordinate|dictionary|lexibank|source|survey|variety/i;
const EXTRA = /\s*\([^)]*\)?| survey( site)?\b/g;
/** Where a dialect is spoken, as far as its name does not say it. */
export function placeOf({ name, location }: Pick<LanguageDialect, 'name' | 'location'>): string {
	const place = location.split(';')[0].replace(EXTRA, '').trim();
	if (REMARK.test(place)) return '';
	return place.startsWith(name) ? place.slice(name.length).replace(/^[\s,/]+/, '') : place;
}
/** A text that dictionaries cite some of its words from. */
export interface LanguageText extends TextYears {
	id: string;
	title: string;
	/** how many of its words */
	words: number;
}

/** The small part, which is written into the page. */
export interface LanguagePage {
	language: Language;
	/** 0 spoken today, 1 old and known from texts, 2 reconstructed */
	time: 0 | 1 | 2;
	kinds: Kind[];
	sources: LanguageSource[];
	dialects: LanguageDialect[];
	/** the oldest first */
	texts: LanguageText[];
	/** a common word, which shows in the search what can be typed */
	example: { word: string; gloss: string; older: string };
	/** What the map compares: how much of the basic vocabulary goes back to the same old words, how many
	 *  words of an old language live on in each language, or nothing, where too little is known. */
	compares: 'origins' | 'heirs' | 'nothing';
	/** the languages on the map, the highest value first */
	values: [id: string, value: number][];
	/** the first of them */
	closest: { id: string; name: string; value: number }[];
	/** the language whose sounds the page compares, if enough is known of them */
	old: Lexicon['old'];
}

// ---- the words ----------------------------------------------------------------

/** An older word that words come from. */
export interface OlderWord {
	/** its public id; '' if only its language is known */
	id: string;
	word: string;
	language: string;
	/** in how many languages it has descendants */
	heirs: number;
	/** the word of another language that it comes from itself */
	older: OlderWord | null;
}
export interface LexiconWord {
	/** its row in the database */
	rid: number;
	/** its public id, if words of other languages come from it, and '' if not */
	id: string;
	word: string;
	gloss: string;
	/** in the script of the language */
	native: string;
	/** place in the list of kinds */
	kind: number;
	loan: boolean;
	older: OlderWord | null;
	/** in how many other languages it has descendants */
	heirs: number;
	/** places in the lists of the page */
	sources: number[];
	dialects: number[];
	/** the sounds of an old word, each with what became of it */
	sounds: { from: OlderWord; pairs: [old: string, now: string][] } | null;
}
export interface Lexicon {
	words: LexiconWord[];
	/** the language of the old sounds */
	old: { id: string; name: string } | null;
}

/** The words as columns, with everything that repeats written once. */
export interface PackedLexicon {
	/** a line for each word */
	words: string;
	glosses: string;
	/** '' where no word has any */
	natives: string;
	/** each as the step from the one before */
	rids: number[];
	/** a line for each word; '' where words of other languages come from none */
	ids: string;
	kinds: number[];
	/** the kinds that are loans */
	loans: number[];
	/** 1 + place in the list below, 0 for none */
	older: number[];
	heirs: number[];
	sources: (number | number[])[];
	/** 1 + place in the list, 0 for none; empty where no word has any */
	dialects: (number | number[])[];
	/** a line for each older word */
	olderIds: string;
	olderWords: string;
	olderLanguages: number[];
	olderHeirs: number[];
	/** 1 + place in the same list, 0 for none */
	olderOlder: number[];
	languages: string[];
	old: { id: string; name: string } | null;
	/** old and new sounds, two lines for each pair */
	pairs: string;
	/** which words have their sounds compared (as steps), with which older words, and the pairs */
	compared: number[];
	comparedWith: number[];
	comparedPairs: number[][];
}

const lines = (text: string) => text.split('\n');

export function unpackLexicon(packed: PackedLexicon): Lexicon {
	const [olderIds, olderWords] = [lines(packed.olderIds), lines(packed.olderWords)];
	const older = packed.olderLanguages.map((language, i): OlderWord => ({
		id: olderIds[i],
		word: olderWords[i],
		language: packed.languages[language],
		heirs: packed.olderHeirs[i],
		older: null
	}));
	// a browser can keep a file from before there was this list for ten minutes
	packed.olderOlder?.forEach((place, i) => (older[i].older = older[place - 1] ?? null));
	const listOf = (value: number | number[] | undefined): number[] => (typeof value === 'number' ? [value] : (value ?? []));
	const [glosses, natives, ids] = [packed.glosses, packed.natives, packed.ids].map((column) => (column ? lines(column) : []));
	const loans = new Set(packed.loans);
	let rid = 0;
	const words = !packed.rids.length
		? []
		: lines(packed.words).map((word, i): LexiconWord => ({
				rid: (rid += packed.rids[i]),
				id: ids[i] ?? '',
				word,
				gloss: glosses[i] ?? '',
				native: natives[i] ?? '',
				kind: packed.kinds[i],
				loan: loans.has(packed.kinds[i]),
				older: older[packed.older[i] - 1] ?? null,
				heirs: packed.heirs[i] ?? 0,
				sources: listOf(packed.sources[i]),
				dialects: listOf(packed.dialects[i]).filter(Boolean).map((place) => place - 1),
				sounds: null
			}));
	const sounds = lines(packed.pairs);
	let at = 0;
	packed.compared.forEach((step, i) => {
		at += step;
		const pairs = packed.comparedPairs[i].map((pair): [string, string] => [sounds[2 * pair], sounds[2 * pair + 1]]);
		words[at].sounds = { from: older[packed.comparedWith[i]], pairs };
	});
	return { words, old: packed.old };
}

// ---- the list -----------------------------------------------------------------

/** The accent, the tilde and the breve of a vowel do not count for the place of a word in a dictionary.
 *  The marks of a consonant do, except those of a syllabic r. */
const ACCENTS = /[\u0300-\u0303\u0306\u030b\u030c\u030f\u0311]/g;
const CONSONANT = /^[b-df-hj-np-tv-xz][^\u0325\u0329]*$/;
const LEADING = /^[^\p{L}]+/u;

/** By this a word finds its place: a comes before ā, k before kʰ, and t before ṭ. */
export const sortKey = (word: string): string => {
	const whole = word.normalize('NFD').toLowerCase().replace(LEADING, '');
	const plain = whole.replace(/\p{L}\p{M}+/gu, (letter) => (CONSONANT.test(letter) ? letter : letter.replace(ACCENTS, '')));
	return plain === whole ? whole : `${plain}\t${whole}`;
};
/** Where a word stands that is only recorded in another script. */
export const OTHER_LETTER = '…';
/** The plain letter under which a word is listed: a for ā and ə, t for ṭ. */
export const letterOf = (key: string): string => {
	const [first = ''] = key;
	return /[a-z]/.test(first) ? first : looseSpelling(first)[0] || OTHER_LETTER;
};
/** The place of a meaning, without the little words before it. */
export const glossKey = (gloss: string): string =>
	gloss
		.toLowerCase()
		.replace(/^(\([^)]*\)|[^\p{L}])+/u, '')
		.replace(/^(to be|to|an?|the|my|his|her) /, '');

/** The same word with the same meaning, as one or several sources have it. */
export interface Row {
	/** those with a known origin first */
	words: LexiconWord[];
	word: string;
	gloss: string;
	native: string;
	/** by which it finds its place */
	key: string;
}
export type Order = 'word' | 'meaning' | 'older';
/** A row in a list that goes by one of its columns, with the letter under which it stands there. */
export interface Placed {
	row: Row;
	letter: string;
}

export function rowsOf(words: LexiconWord[], kinds: Kind[]): Row[] {
	const rows = new Map<string, Row>();
	for (const word of words) {
		const id = `${word.word}\n${word.gloss}`;
		const row = rows.get(id);
		if (row) {
			row.words.push(word);
			row.native ||= word.native;
		} else rows.set(id, { words: [word], word: word.word, gloss: word.gloss, native: word.native, key: sortKey(word.word) });
	}
	const known = ({ kind, older }: LexiconWord) => {
		const { name } = kinds[kind];
		return older ? 3 : tellsOrigin(name) ? 2 : name === BUILT ? 1 : 0;
	};
	for (const { words } of rows.values()) if (words.length > 1) words.sort((a, b) => known(b) - known(a));
	return [...rows.values()];
}

/** Rows as in a dictionary: by the words, by their meanings or by the older words. */
export function sorted(rows: Row[], order: Order): Placed[] {
	const LAST = '\uffff';
	const keyOf = ({ words: [{ older }], gloss, key }: Row): string => {
		if (order === 'word') return key;
		if (order === 'meaning') return glossKey(gloss);
		return older ? sortKey(older.word) || LAST + older.language : '';
	};
	const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
	return rows
		.map((row) => {
			const key = keyOf(row) || LAST + LAST;
			return { row, key, letter: letterOf(key) };
		})
		.sort((a, b) => compare(a.letter, b.letter) || compare(a.key, b.key) || compare(a.row.key, b.row.key));
}

// ---- the sounds ---------------------------------------------------------------

/** What became of a sound at one place of the word. */
export interface Outcome {
	/** '' if it is lost */
	to: string;
	/** how many old words show it */
	count: number;
	words: LexiconWord[];
}
/** An old sound; consonants that stand side by side change together and count as one. */
export interface Sound {
	name: string;
	/** at the start, in the middle and at the end of old words, as far as there are any */
	places: ({ total: number; outcomes: Outcome[] } | null)[];
}
/** An old sound with its place in the word, 0 at the start, 1 in the middle, 2 at the end: k-, -k- or -k. */
export const placedName = (sound: string, at: number): string => `${at ? '-' : ''}${sound}${at < 2 ? '-' : ''}`;
export const readPlaced = (name: string): { sound: string; at: number } => ({
	sound: name.replace(/^-|-$/g, ''),
	at: name.startsWith('-') ? (name.endsWith('-') ? 1 : 2) : 0
});

/** There are a few hundred sounds in all, but each is in thousands of words. */
function remembered<T>(work: (sound: string) => T): (sound: string) => T {
	const known = new Map<string, T>();
	return (sound) => {
		if (!known.has(sound)) known.set(sound, work(sound));
		return known.get(sound)!;
	};
}
/** A sound without its accent: á and ă count as a. */
const plain = remembered((sound) => segmentKey(sound).normalize('NFD').replace(/\u0306/g, '').normalize('NFC'));
/** Brackets, roots and numbers are no sounds, and capitals stand for sounds that nobody knows. */
const isSound = remembered((sound) => /\p{L}/u.test(sound) && !/\p{Lu}/u.test(sound));
export const isVowel = remembered((sound) => segmentFeatures(sound, true).kind === 'V');

/** Can one sound have become the other? Vowels of one quality can, consonants of one part of the mouth, any consonant y, v
 *  or h; but no n or m comes from another sound than a nasal: it belongs to an ending, as in karnā. */
function related(old: string, now: string): boolean {
	const [from, to] = [segmentFeatures(old, true), segmentFeatures(now)];
	if (from.kind !== to.kind || from.kind === '?') return false;
	if (from.kind === 'V') {
		const [a, b] = [from, to].map(({ key }) => key.normalize('NFD')[0]);
		return a === b || a === 'r' || ['ie', 'uo'].some((pair) => pair.includes(a) && pair.includes(b));
	}
	if (to.manner === 'nasal') return from.manner === 'nasal';
	const part = (place: string) => (/dental|retroflex|palatal/.test(place) ? 'front' : place);
	return part(from.place) === part(to.place) || /^[yvwh]/.test(to.key);
}

/**
 * The pairs with every lost sound put together with an added one beside it that can come from it, as the
 * ḍ of *cikkaḍ- and the ṛ of cīkaṛ. A final vowel that differs is left alone: it is a new ending.
 */
function joined(pairs: [old: string, now: string][]): [old: string, now: string][] {
	const list = pairs.map(([old, now]): [string, string] => [old, now]);
	const [lastOld, lastNow] = [0, 1].map((side) => pairs.findLastIndex((pair) => pair[side]));
	for (let start = 0; start < list.length; start++) {
		if (list[start][0] && list[start][1]) continue;
		let end = start;
		while (end < list.length && !(list[end][0] && list[end][1])) end++;
		let next = start;
		for (let i = start; i < end; i++) {
			const now = pairs[i][1];
			if (!now) continue;
			for (let k = next; k < end; k++) {
				if (!pairs[k][0] || !isSound(pairs[k][0]) || !related(pairs[k][0], now)) continue;
				if (k === lastOld && i === lastNow && isVowel(now)) continue;
				list[k][1] = now;
				list[i][1] = '';
				next = k + 1;
				break;
			}
		}
		start = end;
	}
	return list;
}

/**
 * The sounds of a word and what became of each. A new sound that has none before it goes with its
 * neighbour of the same kind: a consonant with a consonant, a vowel between two consonants with nothing.
 * What follows the last of the old sounds that are still there is a new ending, and says nothing.
 */
export function outcomesOf(sounds: [old: string, now: string][]): { name: string; to: string }[] {
	const pairs = joined(sounds);
	const units: { name: string; to: string; vowel: boolean; open: boolean }[] = [];
	const at: (number | null)[] = [];
	for (const [old] of pairs) {
		if (!old || !isSound(old)) {
			at.push(null);
			if (old && units.length) units.at(-1)!.open = false; // an unknown sound stands between its neighbours
			continue;
		}
		const [name, vowel] = [plain(old), isVowel(old)];
		const last = units.at(-1);
		if (last && last.open && !vowel && !last.vowel) last.name += name;
		else units.push({ name, to: '', vowel, open: true });
		at.push(units.length - 1);
	}
	const end = pairs.findLastIndex(([old, now], i) => at[i] !== null && now);
	pairs.forEach(([old, now], i) => {
		if (i > end || !now || !/\p{L}/u.test(now)) return;
		let place = at[i];
		if (place === null) {
			if (old) return;
			const vowel = isVowel(now);
			const before = at.slice(0, i).findLast((unit) => unit !== null);
			const after = at.slice(i + 1).find((unit) => unit !== null);
			place = [before, after].find((unit) => unit != null && units[unit].vowel === vowel) ?? null;
			if (place === null) return;
		}
		units[place].to += plain(now);
	});
	return units.map(({ name, to }) => ({ name, to }));
}

/**
 * The verbs among the words of a living language. Dictionaries name a verb by a form of their own,
 * Sanskrit ones by ‘he does’ and Hindi ones by ‘to do’, so that its ending says nothing about sounds.
 */
function verbsAmong(words: LexiconWord[]): Set<LexiconWord> {
	const olds = words.filter(({ sounds }) => sounds && /[aeiou]\p{M}*t(i|e\u0304)$/u.test(sounds.from.word.normalize('NFD').replace(/\u0301/g, '')));
	const verbs = new Set(olds.filter(({ gloss }) => /^(\([^)]*\) ?)?to /.test(gloss)));
	// some glosses are those of the old word: ānā ‘comes’
	const endings = new Map<string, number>();
	const ending = ({ word }: LexiconWord) => word.normalize('NFC').slice(-2);
	for (const word of verbs) endings.set(ending(word), (endings.get(ending(word)) ?? 0) + 1);
	const usual = [...endings].find(([, count]) => 2 * count > verbs.size)?.[0];
	for (const word of olds) if (ending(word) === usual) verbs.add(word);
	return verbs;
}

/** A sound of an old word, where it stands and what became of it. */
export interface PlacedSound {
	name: string;
	/** 0 at the start, 1 in the middle, 2 at the end */
	at: number;
	/** '' if it is lost */
	to: string;
}
/** The old sounds in each of these words, without those that the endings of verbs hide. */
export function placedSounds(words: LexiconWord[], living: boolean): Map<LexiconWord, PlacedSound[]> {
	const verbs = living ? verbsAmong(words) : null;
	const placed = new Map<LexiconWord, PlacedSound[]>();
	for (const word of words) {
		if (!word.sounds) continue;
		const units = outcomesOf(word.sounds.pairs);
		const counted = Math.max(0, verbs?.has(word) ? units.length - 3 : units.length);
		placed.set(word, units.slice(0, counted).map((unit, i) => ({ ...unit, at: i === 0 ? 0 : i === units.length - 1 ? 2 : 1 })));
	}
	return placed;
}

/** Fewer old sounds make no table. */
export const ENOUGH_SOUNDS = 7;
/** What became of every old sound in these words, those in most old words first. */
export const soundsOf = (words: LexiconWord[], living: boolean): Sound[] => soundsIn(placedSounds(words, living));
export function soundsIn(words: Map<LexiconWord, PlacedSound[]>): Sound[] {
	const sounds = new Map<string, Map<string, { old: Set<OlderWord>; words: LexiconWord[] }>[]>();
	for (const [word, placed] of words)
		for (const { name, at, to } of placed) {
			const places = sounds.get(name) ?? sounds.set(name, [new Map(), new Map(), new Map()]).get(name)!;
			const outcome = places[at].get(to) ?? places[at].set(to, { old: new Set(), words: [] }).get(to)!;
			outcome.old.add(word.sounds!.from);
			outcome.words.push(word);
		}
	const total = (places: Sound['places']) => Math.max(...places.map((place) => place?.total ?? 0));
	return [...sounds]
		.map(([name, places]): Sound => ({
			name,
			places: places.map((outcomes) => {
				const list = [...outcomes].map(([to, { old, words }]): Outcome => ({ to, count: old.size, words }));
				const total = list.reduce((sum, { count }) => sum + count, 0);
				return total < 2 ? null : { total, outcomes: list.sort((a, b) => b.count - a.count) };
			})
		}))
		.filter(({ places }) => places.some(Boolean))
		.sort((a, b) => total(b.places) - total(a.places));
}

/** What is worth showing of a place: the outcomes of at least one word in sixteen, at most four. Nothing
 *  if they are less than half of all, since the rest is then too mixed to say anything. */
export function mainOutcomes({ total, outcomes }: { total: number; outcomes: Outcome[] }): Outcome[] {
	const shown = outcomes.filter(({ count }) => count / total >= 1 / 16).slice(0, 4);
	return 2 * shown.reduce((sum, { count }) => sum + count, 0) >= total ? shown : [];
}

/** The sounds of the old languages as their grammars arrange them. */
const GRID = [
	['k', 'kʰ', 'g', 'gʰ', 'ŋ'],
	['c', 'cʰ', 'j', 'jʰ', 'ñ'],
	['ṭ', 'ṭʰ', 'ḍ', 'ḍʰ', 'ṇ'],
	['t', 'tʰ', 'd', 'dʰ', 'n'],
	['p', 'pʰ', 'b', 'bʰ', 'm'],
	['y', 'r', 'l', 'v', 'h'],
	['ś', 'ṣ', 's', 'ḷ', 'ẓ'],
	['ṟ', 'ṯ', 'ṉ', 'ṛ', 'ḣ'],
	['a', 'i', 'u', 'r̩', 'ai'],
	['ā', 'ī', 'ū', 'ē', 'ō'],
	['ə', 'e', 'o', 'ɨ', 'au']
].map((row) => row.map((sound) => sound.normalize('NFC')));

/** Those of these sounds that the grammars have a place for, in groups that belong together, and the others. */
export function inGroups(sounds: string[]): string[][] {
	const all = new Set(sounds);
	const groups = GRID.map((row) => row.filter((sound) => all.delete(sound)));
	return [...groups, [...all]].filter((group) => group.length);
}

/** The single sounds in rows of five, with gaps, and all the others in the order given. */
export function arrange(sounds: Sound[]): { rows: (Sound | null)[][]; others: Sound[] } {
	// where thousands of words are compared, a percentage of three of them says nothing
	const most = Math.max(...sounds.flatMap(({ places }) => places.map((place) => place?.total ?? 0)));
	const least = Math.min(10, Math.max(2, Math.round(most / 200)));
	const sure = new Map(
		sounds.map((sound) => [sound.name, { name: sound.name, places: sound.places.map((place) => (place && place.total >= least ? place : null)) }])
	);
	const known = (name: string) => (sure.get(name)?.places.some(Boolean) ? sure.get(name)! : null);
	const rows = GRID.map((row) => row.map(known)).filter((row) => row.some(Boolean));
	const single = new Set(GRID.flat());
	// a rare cluster is still worth showing
	return { rows, others: sounds.filter(({ name }) => !single.has(name)).map((sound) => known(sound.name) ?? sound) };
}

// ---- the map --------------------------------------------------------------------

/** Where the shades of the map begin: three steps between the lowest and the highest values. */
export function shadesOf(values: number[]): number[] {
	if (values.length < 2) return [];
	const high = Math.max(...values);
	const low = [...values].sort((a, b) => b - a)[Math.floor(values.length * 0.96)];
	const step = high <= 100 ? 5 : 10 ** Math.floor(Math.log10(high)) / 2;
	const cuts = [1, 2, 3].map((quarter) => Math.round((low + ((high - low) * quarter) / 4) / step) * step);
	return [...new Set(cuts)].filter((cut) => cut > 0);
}

/** The same for numbers of words or sources, of which a few languages have far more than all others:
 *  round numbers that a half, a quarter and a twelfth of the languages reach. */
export function roundSteps(values: number[]): number[] {
	const inOrder = [...values].sort((a, b) => a - b);
	const cuts = [0.5, 0.75, 0.92].map((part) => {
		const value = inOrder[Math.floor(part * inOrder.length)] || 1;
		const power = 10 ** Math.floor(Math.log10(value));
		return power * [5, 2, 1].find((digit) => value >= digit * power)!;
	});
	return [...new Set(cuts)].filter((cut) => cut > inOrder[0]);
}

/** What the steps are called: ‘under 500’, ‘500–1,999’, ‘2,000 and more’. */
export function stepNames(cuts: number[], unit = ''): string[] {
	const number = (n: number) => n.toLocaleString('en');
	if (!cuts.length) return [];
	const later = cuts.map((from, i) => {
		const last = cuts[i + 1] - 1; // of the highest step there is none
		return Number.isNaN(last) ? `${number(from)}${unit} and more` : last === from ? `${number(from)}${unit}` : `${number(from)}–${number(last)}${unit}`;
	});
	return [cuts[0] === 2 ? `1${unit}` : `under ${number(cuts[0])}${unit}`, ...later];
}
