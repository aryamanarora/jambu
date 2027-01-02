/**
 * familyView.svelte.ts — what is chosen on the page of a word. The map with its key and the lists
 * below it all go by the same choices.
 */
import { branchName, COLOURS, groupColours } from './branches';
import { byLanguage, byStem, isOld, variantsOf, type Family, type FamilyWord, type LanguageWords, type Sense, type StemWords } from './family';
import type { Effect, Status } from './laws/wordLab.svelte';
import { spelledLike, startsWord } from './match';
import { lawsLead, lawsOf, type Laws } from './wordLaws';
import type { PageDialect, PageEntry, PageLanguage } from './wordPage';

/** A language, or a dialect of one, at its place on the map. */
export interface Spot {
	id: string;
	name: string;
	language: PageLanguage;
	long: number;
	lat: number;
	words: FamilyWord[];
}
/** What the sound laws make of a word, or what the chosen one did to it. Each has its colour, whatever there is most of. */
const BY_LAWS: Record<Status | Effect, number> = { regular: 0, other: 1, known: 2, open: 5, changed: 0, against: 2 };
/** A meaning, or what the sound laws say. */
export type Value = Sense | keyof typeof BY_LAWS;

const NOTHING = { language: '', word: '', meaning: '', source: '' };

export class FamilyView {
	#by = $state<'meaning' | 'laws'>('meaning');
	/** the sound laws of these words, once somebody has asked for them, and the one that is shown alone, by its id */
	laws = $state.raw<Laws | null>(null);
	law = $state('');
	/** the group that is shown alone */
	chosen = $state.raw<Value | null>(null);
	withDialects = $state(false);
	search = $state({ ...NOTHING });
	/** the language or dialect that is pointed at, on the map or in a list */
	hot = $state<string | null>(null);

	/** the word that they come from */
	readonly head: Pick<PageEntry, 'id' | 'language_id' | 'language'>;
	readonly family: Family;
	readonly languages: LanguageWords[];
	/** the same words by the stem that they have */
	readonly parts: StemWords[];
	/** a language of today has a word from the headword */
	readonly living: boolean;
	/** there are words that are no loans */
	readonly inherited: boolean;
	readonly #places: Map<string, PageDialect>;
	readonly #records: Map<string, FamilyWord>;

	constructor(head: FamilyView['head'], family: Family, dialects: PageDialect[]) {
		this.head = head;
		this.family = family;
		this.#places = new Map(dialects.filter((d) => d.lat !== null && d.long !== null).map((d) => [d.token, d]));
		this.#records = new Map(family.words.map((word) => [word.lemma.id, word]));
		this.languages = byLanguage(family);
		this.parts = byStem(family);
		this.living = this.languages.some(({ old }) => !old);
		this.inherited = family.words.some(({ kind }) => kind === 'inherited');
	}

	/** sound laws lead to some of the words of today; as far as is known, until they have been run */
	lawful = $derived.by(() => {
		const today = this.languages.filter(({ old }) => !old).flatMap(({ words }) => words);
		const { laws, head } = this;
		if (laws) return today.some(({ lemma }) => laws.lab?.status(lemma.id));
		return lawsLead(head.language_id, today.filter(({ kind }) => kind === 'inherited').map(({ language }) => language.id));
	});
	/** what the colours stand for */
	by = $derived(this.lawful ? this.#by : 'meaning');

	#asked?: Promise<Laws>;
	/** Runs the sound laws on the words, the first time that somebody asks for them. */
	runLaws(): Promise<Laws> {
		this.#asked ??= lawsOf(this.head.id).then((laws) => (this.laws = laws));
		this.#asked.catch(() => (this.#asked = undefined)); // so that it can be tried again
		return this.#asked;
	}

	// ---- the groups that have the colours ----------------------------------------

	/** what the colour of a word stands for; undefined if that is not known of it */
	value = (word: FamilyWord): Value | undefined => {
		if (this.by === 'meaning') return word.sense ?? undefined;
		const lab = this.laws?.lab, { id } = word.lemma;
		return this.law ? lab?.effects(id).get(this.law) : lab?.status(id);
	};
	/** in how many languages of today each of these is found */
	#tally<T>(of: (word: FamilyWord) => Iterable<T>): Map<T, number> {
		const count = new Map<T, number>();
		for (const { old, words } of this.languages) {
			if (old && this.living) continue;
			for (const one of new Set(words.flatMap((word) => [...of(word)]))) count.set(one, (count.get(one) ?? 0) + 1);
		}
		return count;
	}
	/** the groups, and in how many languages of today: the old meaning first, and then the most widespread */
	groups = $derived.by((): [Value, number][] => {
		const all = [...this.#tally((word) => [this.value(word)])].filter((one): one is [Value, number] => one[0] !== undefined);
		const { oldSense } = this.family;
		return this.by === 'laws'
			? all.sort(([a], [b]) => this.placeOf(a) - this.placeOf(b))
			: all.sort(([a, n], [b, m]) => Number(b === oldSense) - Number(a === oldSense) || m - n);
	});
	#place = $derived(new Map(this.groups.map(([value], i) => [value, i])));
	/** the place of a group among them, which gives its colour; -1 for anything else */
	placeOf = (value: Value | undefined): number => (typeof value === 'string' ? BY_LAWS[value] : (this.#place.get(value!) ?? -1));
	/** the laws that changed words of today, in their order, and in how many languages */
	steps = $derived.by(() => {
		const count = this.#tally((word) => this.laws?.lab?.effects(word.lemma.id).keys() ?? []);
		return (this.laws?.lab?.laws ?? []).map((one) => ({ ...one, n: count.get(one.law.id) ?? 0 })).filter(({ n }) => n);
	});
	/** the languages with inherited words that no laws lead to yet, those with the most words first */
	lawless = $derived.by((): PageLanguage[] => {
		const { laws, head } = this;
		if (!laws || !head.language) return [];
		return this.languages
			.filter(({ language, words }) => words.some(({ kind }) => kind === 'inherited') && laws.lawless(head.language!, language))
			.map(({ language }) => language)
			.sort((a, b) => b.lemma_count - a.lemma_count);
	});
	group = (word: FamilyWord): number => this.placeOf(this.value(word));

	// ---- what is searched and chosen ---------------------------------------------

	searching = $derived(Object.values(this.search).some((typed) => typed.trim()));
	#matches = $derived.by(() => {
		const { language, word, meaning, source } = this.search;
		const [inLanguage, inWord, inGloss, inSource] = [
			language.trim() && startsWord(language),
			word.trim() && spelledLike(word),
			meaning.trim() && startsWord(meaning),
			source.trim() && startsWord(source)
		];
		return (w: FamilyWord) =>
			(!inLanguage || inLanguage(`${w.language.name} ${branchName(w.language.clade)}`)) &&
			(!inWord || inWord(w.word) > 0 || (w.lemma.variants ?? []).some((variant) => inWord(variant.word))) &&
			(!inGloss || inGloss(w.gloss)) &&
			(!inSource || w.lemma.references.some(({ short, id }) => inSource(`${short} ${id}`)));
	});
	matches = (word: FamilyWord): boolean => this.#matches(word);
	/** whether a word is one of those that are searched and chosen */
	fits = (word: FamilyWord): boolean => this.#matches(word) && (this.chosen === null || this.value(word) === this.chosen);
	/** the same for a word by its id */
	fitting = (id: string): boolean => {
		const word = this.#records.get(id);
		return !!word && this.fits(word);
	};

	/** The word to print for a place: the best one that fits. */
	shown(words: FamilyWord[]): FamilyWord {
		const known = words.filter((word) => this.value(word) !== undefined);
		return known.find(this.fits) ?? known[0] ?? words[0];
	}

	colours(word: FamilyWord): { ink: string; fill?: string; quiet?: boolean } {
		const group = this.group(word);
		if (group < 0 || !this.fits(word)) return { ink: '--muted', fill: group < 0 ? undefined : '--a0', quiet: true };
		// a group without a colour of its own takes the first while it is shown alone
		return groupColours(this.chosen === null || group < COLOURS ? group : 0);
	}

	pick(value: Value) {
		this.chosen = this.chosen === value ? null : value;
	}
	colourBy(by: 'meaning' | 'laws') {
		this.#by = by;
		this.chosen = null;
		this.law = '';
		if (by === 'laws') void this.runLaws().catch(() => {}); // the part of the page that shows them reports it
	}
	/** Shows where a law was at work, or all of them again. */
	pickLaw(id: string) {
		this.law = this.law === id ? '' : id;
		this.chosen = null;
	}
	showAll() {
		this.chosen = null;
		this.law = '';
		this.search = { ...NOTHING };
	}

	// ---- places --------------------------------------------------------------------

	#dialectsOf = (word: FamilyWord): PageDialect[] =>
		(word.lemma.tags ?? '').split(/\s+/).flatMap((tag) => (tag.startsWith('dialect:') && this.#places.get(tag)) || []);
	/** the dialects that have a word, each with its own form, which can be a variant of the word */
	#inDialects = (word: FamilyWord) => [word, ...variantsOf(word)].flatMap((form) => this.#dialectsOf(form).map((dialect) => ({ dialect, form })));
	/** how many dialects with a place of their own have a word */
	get dialectCount(): number {
		return new Set(this.family.words.filter((word) => !isOld(word.language)).flatMap((word) => this.#inDialects(word).map(({ dialect }) => dialect))).size;
	}
	spots = $derived.by((): Spot[] => {
		const spots = new Map<string, Spot>();
		const add = (id: string, name: string, language: PageLanguage, long: number | null, lat: number | null, word: FamilyWord) => {
			if (long === null || lat === null) return;
			if (!spots.has(id)) spots.set(id, { id, name, language, long, lat, words: [] });
			spots.get(id)!.words.push(word);
		};
		for (const { language, old, words } of this.languages) {
			if (old) continue;
			for (const word of words) {
				const dialects = this.withDialects ? this.#inDialects(word) : [];
				for (const { dialect: d, form } of dialects) add(d.token, d.name, language, d.long, d.lat, form);
				if (!dialects.length) add(language.id, language.name, language, language.long, language.lat, word);
			}
		}
		return [...spots.values()];
	});
}
