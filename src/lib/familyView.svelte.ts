/**
 * familyView.svelte.ts — what is chosen on the page of a word. The letters of the headword, the map
 * with its key and the lists below it all go by the same choices.
 */
import { branchName, COLOURS, groupColours } from './branches';
import { byLanguage, isOld, liveliest, outcome, variantsOf, type Family, type FamilyWord, type LanguageWords, type Sense } from './family';
import { spelledLike, startsWord } from './match';
import type { PageDialect, PageLanguage } from './wordPage';

/** A language, or a dialect of one, at its place on the map. */
export interface Spot {
	id: string;
	name: string;
	language: PageLanguage;
	long: number;
	lat: number;
	words: FamilyWord[];
}
/** A meaning, or what became of the chosen sound ('' if it is lost). */
export type Value = Sense | string;

const NOTHING = { language: '', word: '', meaning: '', source: '' };

export class FamilyView {
	/** what the colours stand for */
	by = $state<'meaning' | 'sound'>('meaning');
	/** the chosen sound of the headword */
	sound = $state(0);
	/** the group that is shown alone */
	chosen = $state.raw<Value | null>(null);
	withDialects = $state(false);
	search = $state({ ...NOTHING });
	/** the language or dialect that is pointed at, on the map or in a list */
	hot = $state<string | null>(null);

	readonly family: Family;
	readonly languages: LanguageWords[];
	/** a language of today has a word from the headword */
	readonly living: boolean;
	/** there are words that are no loans, and sounds of the headword to compare them with */
	readonly inherited: boolean;
	readonly aligned: boolean;
	readonly #places: Map<string, PageDialect>;

	constructor(family: Family, dialects: PageDialect[]) {
		this.family = family;
		this.#places = new Map(dialects.filter((d) => d.lat !== null && d.long !== null).map((d) => [d.token, d]));
		this.languages = byLanguage(family);
		this.living = this.languages.some(({ old }) => !old);
		this.inherited = family.words.some(({ kind }) => kind === 'inherited');
		this.aligned = family.sounds.length > 0 && family.words.some((word) => word.segs.length);
		if (this.aligned) this.sound = liveliest({ sounds: family.sounds, words: this.languages.map(({ words }) => words.find((w) => w.segs.length) ?? words[0]) });
		// what a word means says more than its sounds, unless it means the same everywhere
		const spread = this.#tally('meaning').filter(([, n]) => n >= 3);
		this.by = spread.length < 2 && this.aligned ? 'sound' : 'meaning';
	}

	// ---- the groups that have the colours ----------------------------------------

	#value(word: FamilyWord, by: 'meaning' | 'sound'): Value | undefined {
		return by === 'meaning' ? (word.sense ?? undefined) : outcome(word, this.sound);
	}
	/** what the colour of a word stands for; undefined if that is not known of it */
	value = (word: FamilyWord): Value | undefined => this.#value(word, this.by);

	#tally(by: 'meaning' | 'sound'): [Value, number][] {
		const count = new Map<Value, number>();
		for (const { old, words } of this.languages) {
			if (old && this.living) continue;
			for (const value of new Set(words.map((word) => this.#value(word, by))))
				if (value !== undefined) count.set(value, (count.get(value) ?? 0) + 1);
		}
		const { oldSense } = this.family;
		return [...count].sort(([a, n], [b, m]) => Number(b === oldSense) - Number(a === oldSense) || m - n);
	}
	/** in how many languages of today: the old meaning first, and then the most widespread */
	groups = $derived.by(() => this.#tally(this.by));
	#place = $derived(new Map(this.groups.map(([value], i) => [value, i])));
	/** the place of a group among them, -1 for anything else */
	placeOf = (value: Value | undefined): number => this.#place.get(value!) ?? -1;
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
	colourBy(by: 'meaning' | 'sound') {
		this.by = by;
		this.chosen = null;
	}
	/** Asks what became of a sound of the headword. */
	press(sound: number) {
		this.sound = sound;
		this.colourBy('sound');
	}
	showAll() {
		this.chosen = null;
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
