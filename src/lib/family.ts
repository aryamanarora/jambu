/**
 * family.ts — what the page of a word asks about the words that come from it: what each of them
 * means, and which one stands for its language on the map.
 */
import type { Stem } from './query';
import type { Language } from './types';
import type { LaterWord, PageFamily, PageLanguage, PageWord } from './wordPage';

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
	/** the stem of the headword that it comes from, if that is divided and the word has one */
	stem?: string;
}

/** A meaning that words of the family have. */
export interface Sense {
	name: string;
	/** the page of this meaning, if Concepticon has it */
	concept: number | null;
}

export interface Family {
	words: FamilyWord[];
	/** the meaning of the headword that most words still have */
	oldSense: Sense | null;
	/** the stems of the headword, such as the root with one suffix or another */
	stems: Stem[];
}

const plain = (html: string | null | undefined) =>
	(html ?? '').replace(/<[^>]*>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').trim();

/** Dictionaries of the old languages, and reconstructions. */
export const isOld = (language: Pick<Language, 'map_marker'>): boolean => (language.map_marker ?? '').includes('polygon');

/** A gloss as it is printed here, inside quotation marks. */
const printed = (gloss: string) =>
	(/\b(etc|esp|spp?)\.$/.test(gloss) ? gloss : gloss.replace(/[\s.,;:]+$/, '')).replace(/\.;/g, ';');

const LOAN_TAG = /(^|\s)(loanword|borrowing|loan:|borrowed:)/;

export function familyFrom(gloss: string, { reflexes, derivatives, stems }: Omit<PageFamily, 'dialects'>): Family {
	const kindOf = ({ lemma, derivation }: LaterWord): Kind => {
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
			stem: reflex.stem,
			word: plain(reflex.lemma.word),
			gloss: printed(plain(reflex.lemma.gloss)),
			concepts: reflex.concepts
		}));
	const { of, old } = senses(plain(gloss), words);
	return {
		words: words.map(({ concepts: _, ...word }, i) => ({ ...word, sense: of[i] })),
		oldSense: old,
		stems
	};
}

/** The variants of a word as words of their own, such as its form in another dialect. */
export const variantsOf = (word: FamilyWord): FamilyWord[] =>
	(word.lemma.variants ?? []).map((lemma) => ({ ...word, lemma, word: plain(lemma.word), gloss: printed(plain(lemma.gloss)) || word.gloss }));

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
	words: { gloss: string; language: PageLanguage; concepts: LaterWord['concepts'] }[]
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
export function byLanguage({ words, oldSense }: Pick<Family, 'words' | 'oldSense'>): LanguageWords[] {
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

/** The words of one stem of the headword, or those that have none. */
export interface StemWords {
	stem?: Stem;
	languages: LanguageWords[];
}

/** The same for each stem by itself, after the words that have none. */
export const byStem = ({ words, oldSense, stems }: Family): StemWords[] =>
	[undefined, ...stems]
		.map((stem) => ({ stem, languages: byLanguage({ words: words.filter((word) => word.stem === stem?.id), oldSense }) }))
		.filter(({ languages }) => languages.length);
