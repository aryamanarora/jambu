/**
 * family.ts — what the page of a word asks about the words that come from it: what each of them
 * means, which one stands for its language on the map, and what became of a sound.
 */
import type { AlignSeg } from './query';
import type { Language } from './types';
import type { AlignedWord, PageFamily, PageLanguage, PageWord } from './wordPage';

/** How a word goes with the headword: inherited, borrowed, listed here by another opinion than the
 *  accepted one, a compound with it, or built on it. */
export type Kind = 'inherited' | 'loan' | 'alternate' | 'compound' | 'derivative';
const KINDS: Kind[] = ['inherited', 'loan', 'alternate', 'compound', 'derivative'];

export interface FamilyWord {
	lemma: PageWord;
	language: PageLanguage;
	kind: Kind;
	/** word and gloss without markup */
	word: string;
	gloss: string;
	/** the meaning under which it is counted */
	sense: Sense | null;
	segs: AlignSeg[];
}

/** A meaning that words of the family have. */
export interface Sense {
	name: string;
	/** the page of this meaning, if Concepticon has it */
	concept: number | null;
}

export interface Family {
	/** the sounds of the headword */
	sounds: { idx: number; seg: string }[];
	words: FamilyWord[];
	/** the meaning of the headword that most words still have */
	oldSense: Sense | null;
}

const plain = (html: string | null | undefined) =>
	(html ?? '').replace(/<[^>]*>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').trim();

/** Dictionaries of the old languages, and reconstructions. */
export const isOld = (language: Pick<Language, 'map_marker'>): boolean => (language.map_marker ?? '').includes('polygon');

/** A gloss as it is printed here, inside quotation marks. */
const printed = (gloss: string) =>
	(/\b(etc|esp|spp?)\.$/.test(gloss) ? gloss : gloss.replace(/[\s.,;:]+$/, '')).replace(/\.;/g, ';');

const LOAN_TAG = /(^|\s)(loanword|borrowing|loan:|borrowed:)/;

export function familyFrom(gloss: string, { etymon, reflexes, derivatives }: Omit<PageFamily, 'dialects'>): Family {
	const kindOf = ({ lemma, derivation }: AlignedWord): Kind => {
		if (derivation) return derivation === 'component' ? 'compound' : 'derivative';
		if (lemma.secondary) return 'alternate';
		return lemma.relation === 'borrowed' || LOAN_TAG.test(lemma.tags ?? '') ? 'loan' : 'inherited';
	};
	const words = [...reflexes, ...derivatives]
		.filter(({ lemma }) => lemma.language)
		.map((reflex) => ({
			lemma: reflex.lemma,
			language: reflex.lemma.language!,
			kind: kindOf(reflex),
			word: plain(reflex.lemma.word),
			gloss: printed(plain(reflex.lemma.gloss)),
			segs: reflex.segs,
			concepts: reflex.concepts
		}));
	const { of, old } = senses(plain(gloss), words);
	return {
		// brackets and single marks are no sounds
		sounds: etymon.filter(({ seg }) => /\p{L}/u.test(seg)),
		words: words.map(({ concepts: _, ...word }, i) => ({ ...word, sense: of[i] })),
		oldSense: old
	};
}

/** The variants of a word as words of their own, such as its form in another dialect. Their sounds were not compared with the old ones. */
export const variantsOf = (word: FamilyWord): FamilyWord[] =>
	(word.lemma.variants ?? []).map((lemma) => ({ ...word, lemma, word: plain(lemma.word), gloss: printed(plain(lemma.gloss)) || word.gloss, segs: [] }));

// ---- meanings ---------------------------------------------------------------

/** "in Konḍa, etc." is a remark on the word, and "pl. of gannā" says what a form is */
const REMARK = /^\s*(in|from|of|with|cf\.?) \p{Lu}/u;
const FORM_OF = /^(pl|sg|sing|gen|dat|loc|obl|acc|abl|instr?|nom|voc|fem|masc|[mfn]|dim|caus|pass|pp|pres|past|imper|inf)\.? of\b/;

/** The meanings that a gloss names, one by one: "1. hand; 2) the arm (upper)" has hand and arm. */
export function sensesOf(gloss: string): string[] {
	const bare = (text: string) =>
		text
			.replace(/^\s*(?:\d+[.)]\s*|v\.[it]\.\s*|[‘'"“?*(]+\s*)*/i, '')
			.replace(/^(to be|to|an?|the|my|his|her|your|our)\s+/i, '')
			.replace(/[’'"”.?!)]+$/, '')
			.trim()
			.toLowerCase();
	const parts = gloss
		.replace(/(^|[;,\s])\d+[.)]\s*/g, '$1')
		.replace(/\([^)]*(\)|$)/g, ' ')
		.replace(/\s+/g, ' ')
		.split(/[;,/]| or /)
		.filter((part) => !REMARK.test(part))
		.map(bare);
	return [...new Set(parts.filter((part) => /\p{L}/u.test(part) && !/^(id|ibid|etc|do|see|cf|i\.e)\b\.?|^-|\bid$/.test(part) && !FORM_OF.test(part)))];
}

const conceptName = (name: string) => name.toLowerCase().replace(/\s*\([^)]*\)/g, '').trim();
/** Whether a gloss names a meaning: "eats" and "eat", but not "eatable". */
const names = (sense: string, name: string) =>
	sense === name || (sense.startsWith(name) && /^(s|es|ed|d|ing)$/.test(sense.slice(name.length)));

/**
 * One meaning for each word. Glosses say the same in many ways ("eats", "to eat", "he ate"), and the
 * links to Concepticon tell which belong together; what has no link counts under its own words.
 * A word with several meanings counts under the old one, or else under the commonest in the family.
 */
function senses(
	head: string,
	words: { gloss: string; language: PageLanguage; concepts: AlignedWord['concepts'] }[]
): { of: (Sense | null)[]; old: Sense | null } {
	const lists = words.map((word) => sensesOf(word.gloss));
	const concepts = new Map(words.flatMap((word) => word.concepts.map((concept) => [concept.id, conceptName(concept.name)])));

	// how often each part of a gloss stands beside each link, a word with several parts counting less
	const weight = new Map<string, { all: number; by: Map<number, number> }>();
	words.forEach((word, i) => {
		for (const sense of lists[i]) {
			const entry = weight.get(sense) ?? { all: 0, by: new Map<number, number>() };
			weight.set(sense, entry);
			entry.all += 1 / lists[i].length;
			for (const { id } of word.concepts)
				entry.by.set(id, (entry.by.get(id) ?? 0) + 1 / lists[i].length / word.concepts.length);
		}
	});
	const conceptOf = (sense: string): number | null => {
		for (const [id, name] of concepts) if (names(sense, name)) return id;
		const { all, by } = weight.get(sense) ?? { all: 1, by: new Map<number, number>() };
		const [best] = [...by].sort((a, b) => b[1] - a[1]);
		return best && best[1] > all * 0.5 ? best[0] : null;
	};
	// a meaning has the name that Concepticon gives it if a gloss uses it, or else the commonest gloss
	const called = new Map<number, string>();
	const said = [...weight].sort((a, b) => b[1].all - a[1].all).map(([sense]) => sense);
	for (const sense of said) {
		const id = conceptOf(sense);
		if (id === null) continue;
		if (names(sense, concepts.get(id)!)) called.set(id, concepts.get(id)!);
		else if (!called.has(id)) called.set(id, sense);
	}
	const known = new Map<string, Sense>();
	const senseFor = (sense: string): Sense => {
		const concept = conceptOf(sense);
		// the headword may name a meaning that none of its words is counted under
		const name = (concept !== null && called.get(concept)) || sense;
		if (!known.has(name)) known.set(name, { name, concept });
		return known.get(name)!;
	};

	const each = lists.map((list) => [...new Set(list.map(senseFor))]);
	const spread = new Map<Sense, Set<string>>();
	each.forEach((list, i) => {
		for (const sense of list) spread.set(sense, (spread.get(sense) ?? new Set()).add(words[i].language.id));
	});
	const languages = (sense: Sense) => spread.get(sense)?.size ?? 0;
	const own = sensesOf(head).map(senseFor);
	const old = own.reduce<Sense | null>((best, sense) => (!best || languages(sense) > languages(best) ? sense : best), null);
	return {
		old,
		of: each.map((list) => {
			if (!list.length) return null;
			if (old && list.some((sense) => own.includes(sense))) return old;
			return list.reduce((best, sense) => (languages(sense) > languages(best) ? sense : best));
		})
	};
}

// ---- the word that stands for its language ----------------------------------

/** The words of one language, the one that stands for it first: an inherited word with the old
 *  meaning, in the spelling that most sources give. */
export function bestFirst(words: FamilyWord[], oldSense: Sense | null): FamilyWord[] {
	const sources = new Map<string, Set<string>>();
	for (const { word, lemma } of words) {
		const seen = sources.get(word) ?? new Set();
		for (const reference of lemma.references ?? []) seen.add(reference.id);
		sources.set(word, seen);
	}
	const rank = (word: FamilyWord) => [
		KINDS.indexOf(word.kind),
		word.sense === oldSense ? 0 : 1,
		-sources.get(word.word)!.size,
		word.segs.length ? 0 : 1,
		[...word.word].length
	];
	return words
		.map((word) => ({ word, rank: rank(word) }))
		.sort((a, b) => {
			const differs = a.rank.findIndex((value, i) => value !== b.rank[i]);
			return differs < 0 ? 0 : a.rank[differs] - b.rank[differs];
		})
		.map(({ word }) => word);
}

/** A language with its words, the one that stands for it first. */
export interface LanguageWords {
	language: PageLanguage;
	old: boolean;
	words: FamilyWord[];
}

/** The words by language, in the usual order of languages. */
export function byLanguage({ words, oldSense }: Family): LanguageWords[] {
	const lists = new Map<string, FamilyWord[]>();
	for (const word of words) {
		const list = lists.get(word.language.id);
		if (list) list.push(word);
		else lists.set(word.language.id, [word]);
	}
	return [...lists.values()]
		.map((list) => ({ language: list[0].language, old: isOld(list[0].language), words: bestFirst(list, oldSense) }))
		.sort((a, b) => a.language.order - b.language.order || a.language.name.localeCompare(b.language.name));
}

// ---- sounds -----------------------------------------------------------------

/** What a word has for a sound of the headword: '' where it is lost, undefined where nobody has
 *  compared them. */
export const outcome = (word: FamilyWord, sound: number): string | undefined =>
	word.segs.find((seg) => seg.etymonIdx === sound)?.reflexSeg;

/** Accents, and the marks that stand between or around sounds: alignments leave them out. */
const MARK = /[\u0300\u0301\s‑ˈˌ'’()[\]*~-]/;
const COMBINING = /[\u0300-\u036f]/;

/** A word cut into its sounds, each with the accents that are printed on it; null if they are not
 *  its sounds. */
export function cutWord(word: string, sounds: string[]): string[] | null {
	const text = word.normalize('NFD');
	const pieces: string[] = [];
	let from = 0;
	let marks = ''; // those that the sound before has taken
	for (const sound of sounds) {
		const letters = [...sound.normalize('NFD')].filter((letter) => !MARK.test(letter));
		if (letters.length && letters.every((letter) => marks.includes(letter))) {
			pieces.push(''); // some alignments count a breve as a sound of its own
			continue;
		}
		let to = from;
		for (const letter of letters) {
			while (to < text.length && !text.startsWith(letter, to) && MARK.test(text[to])) to++;
			if (!text.startsWith(letter, to)) return null;
			to += letter.length;
		}
		const end = to;
		while (to > from && to < text.length && COMBINING.test(text[to])) to++;
		if (letters.length) marks = text.slice(end, to);
		pieces.push(text.slice(from, to).normalize('NFC'));
		from = to;
	}
	const rest = text.slice(from);
	if ([...rest].some((letter) => !MARK.test(letter)) || !pieces.length) return null;
	pieces[pieces.length - 1] += rest;
	return pieces;
}

/** A word in three parts, the middle one being what became of a sound. */
export function around(word: FamilyWord, sound: number): [string, string, string] | null {
	const at = word.segs.findIndex((seg) => seg.etymonIdx === sound);
	if (at < 0 || !word.segs[at].reflexSeg) return null;
	const pieces = cutWord(word.word, word.segs.map((seg) => seg.reflexSeg));
	return pieces && [pieces.slice(0, at).join(''), pieces[at], pieces.slice(at + 1).join('')];
}

/** The sound with the most different outcomes, to start with. Vowels vary everywhere, so they need
 *  more of a difference. */
export function liveliest({ sounds, words }: Pick<Family, 'sounds' | 'words'>): number {
	let [best, most] = [sounds[0]?.idx ?? 0, -1];
	for (const { idx, seg } of sounds) {
		const count = new Map<string, number>();
		for (const word of words) {
			const heard = outcome(word, idx);
			if (heard !== undefined) count.set(heard, (count.get(heard) ?? 0) + 1);
		}
		const total = [...count.values()].reduce((sum, n) => sum + n, 0);
		let variety = 0;
		for (const n of count.values()) if (n > 1) variety -= (n / total) * Math.log(n / total);
		if (/^[aeiouæəɛɔ]/i.test(seg.normalize('NFD'))) variety *= 0.6;
		if (variety > most) [best, most] = [idx, variety];
	}
	return best;
}
