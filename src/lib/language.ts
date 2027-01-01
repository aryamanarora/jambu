/**
 * language.ts — what the page of one language shows: all its words, what they come from, and the
 * languages that are closest to it. src/lib/server/languages.ts collects it when the site is built.
 * The words are one packed file for each language, which the page reads as a whole: so the search of a
 * single language needs no database.
 */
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
}
export interface Lexicon {
	words: LexiconWord[];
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
				dialects: listOf(packed.dialects[i]).filter(Boolean).map((place) => place - 1)
			}));
	return { words };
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
