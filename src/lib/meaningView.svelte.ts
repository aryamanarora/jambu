/**
 * meaningView.svelte.ts — what is chosen on the page of a meaning. The map with its key and the words
 * of every language below it all go by the same choices.
 */
import { branchName, COLOURS, groupColours } from './branches';
import { spelledLike, startsWord } from './match';
import { byBranch, changeOf, unpackMeaning, type Meaning, type MeaningWord, type OtherWord, type PackedMeaning } from './meaning';

const NOTHING = { language: '', word: '', origin: '' };

export class MeaningView {
	readonly meaning: Meaning;
	/** the languages of today */
	readonly living: MeaningWord[];
	search = $state({ ...NOTHING });
	/** the origin whose words are shown alone */
	chosen = $state<number | null>(null);
	/** the language that is pointed at, on the map or in the list */
	hot = $state<string | null>(null);
	/** the old word by which the address names a change of meaning */
	readonly #was: () => string | null;

	constructor(packed: PackedMeaning, was: () => string | null) {
		this.meaning = unpackMeaning(packed);
		this.living = this.meaning.words.filter(({ language }) => !language.old);
		this.#was = was;
	}

	/** the change of meaning that is shown in place of the origins */
	change = $derived.by(() => {
		const was = this.#was();
		return was ? changeOf(this.meaning.before, was) : undefined;
	});
	/** what became of its old words in each language */
	changed = $derived(
		new Map((this.change?.words ?? []).flatMap(({ now }, old) => now.map(({ language, word }) => [language, { word, old }] as const)).reverse())
	);

	searching = $derived(Object.values(this.search).some((typed) => typed.trim()));
	#matches = $derived.by(() => {
		const language = this.search.language.trim() && startsWord(this.search.language);
		const word = this.search.word.trim() && spelledLike(this.search.word);
		const origin = this.search.origin.trim() && spelledLike(this.search.origin);
		return (w: MeaningWord) =>
			(!language || language(`${w.language.name} ${branchName(w.language.clade)}`)) &&
			(!word || [w, ...w.others].some((one) => word(one.word))) &&
			(!origin || (w.origin >= 0 && !!origin(this.meaning.origins[w.origin].word)));
	});
	/** whether a language is one of those that are asked for */
	fits = (word: MeaningWord): boolean =>
		this.#matches(word) && (this.change ? this.changed.has(word.language.id) : this.chosen === null || word.origin === this.chosen);
	found = $derived.by(() => this.meaning.words.filter(this.fits));
	branches = $derived(byBranch(this.found));
	showAll() {
		this.search = { ...NOTHING };
		this.chosen = null;
	}

	/** Words of one origin have its colour, and so have the areas of their languages. */
	colours = (word: MeaningWord): { ink: string; fill?: string; quiet?: boolean } => {
		const group = this.change ? (this.changed.get(word.language.id)?.old ?? -1) : word.origin;
		if (group < 0 || !this.fits(word)) return { ink: '--muted', fill: word.origin < 0 ? undefined : '--a0', quiet: true };
		// one that has no colour of its own takes the first while it is shown alone
		return groupColours(this.change || this.chosen === null || group < COLOURS ? group : 0);
	};
	/** The words of a language, of which the first is the one on the map. */
	wordsOf = (word: MeaningWord): OtherWord[] => {
		const all: OtherWord[] = [word, ...word.others];
		const now = this.changed.get(word.language.id)?.word;
		if (!now) return all;
		return [all.find((one) => one.word === now) ?? { word: now, origin: -1, loan: false }, ...all.filter((one) => one.word !== now)];
	};
}
