/**
 * lettersView.svelte.ts — what is chosen on the page of the transcription: a letter, which the map shows in
 * the languages, a language, whose letters the table shows, and what is looked up in the spellings of the
 * sources.
 */
import { base } from '$app/paths';
import type { Searched } from './addressedSearch.svelte';
import { packedFile, pageFile } from './pageFiles';
import { meantBy, type LetterCounts, type Meant, type Spellings } from './transcription';
import type { LanguageListRow } from './types';
import { fieldsFrom, fieldsQuery } from './urlParams';

const NOTHING = { written: '', letter: '', language: '' };
export type LetterSearch = typeof NOTHING;
/** Much used in the west and the south, and hardly at all along the Ganges. */
const FIRST = 'ṇ';
const OF = 1000;

/** An everyday word with the chosen letter. */
export interface Example {
	language: LanguageListRow;
	word: string;
	meaning: string;
}

export class LettersView implements Searched<LetterSearch, Place> {
	readonly spellings: Spellings;
	#languages = $state.raw<LanguageListRow[]>([]);
	#counts = $state.raw<LetterCounts | null>(null);
	failure = $state.raw<unknown>(null);
	search = $state.raw<LetterSearch>(NOTHING);
	readonly complete = true;

	constructor(spellings: Spellings) {
		this.spellings = spellings;
	}
	async load() {
		try {
			[this.#languages, this.#counts] = await Promise.all([
				pageFile<LanguageListRow[]>('languages/list.json'),
				packedFile<LetterCounts>('transcription/letters.bin')
			]);
		} catch (error) {
			this.failure = error;
		}
	}

	waiting = $derived(!this.#counts && !this.failure);
	searching = $derived(Object.values(this.search).some((typed) => typed.trim()));
	/** what the looked-up spelling stands for */
	meant = $derived.by((): Meant[] => meantBy(this.search.written, this.spellings));
	letter = $derived(this.search.letter || this.meant[0]?.key || FIRST);

	// ---- the languages with the letter ----------------------------------------------------

	#inform = $derived(new Map(this.#languages.map((language) => [language[0], language])));
	/** those with enough words, in the order of the counts */
	#counted = $derived(this.#counts ? this.#counts.languages.map(([id, words]) => ({ language: this.#inform.get(id), words })) : []);
	languages = $derived(this.#counted.flatMap(({ language }) => (language ? [language] : [])));
	#found = $derived(this.#counts?.letters[this.letter.normalize('NFC')] ?? null);
	/** by the ids of the languages: how many of 1,000 words have the letter */
	shares = $derived.by((): Map<string, number> => {
		const shares = new Map<string, number>();
		for (const [place, words] of this.#found?.counts ?? []) {
			const { language, words: all } = this.#counted[place];
			const share = Math.round((OF * words) / all);
			if (language && share) shares.set(language[0], share);
		}
		return shares;
	});
	/** how many words have the letter, and of how many languages */
	total = $derived.by(() => {
		const counts = this.#found?.counts ?? [];
		return { words: counts.reduce((sum, [, words]) => sum + words, 0), languages: counts.length };
	});
	examples = $derived(
		(this.#found?.examples ?? []).flatMap(([place, word, meaning]): Example[] => {
			const { language } = this.#counted[place];
			return language ? [{ language, word, meaning }] : [];
		})
	);

	// ---- the letters of a language --------------------------------------------------------

	#place = $derived(this.search.language ? this.#counted.findIndex(({ language }) => language?.[0] === this.search.language) : -1);
	/** the language whose letters are shown */
	own = $derived(this.#place < 0 ? null : this.#counted[this.#place].language!);
	/** by the letters and the keys of the signs: how many of 1,000 words of this language have it */
	ofOwn = $derived.by((): Map<string, number> => {
		const shares = new Map<string, number>();
		if (this.#place < 0) return shares;
		const all = this.#counted[this.#place].words;
		for (const [letter, { counts }] of Object.entries(this.#counts!.letters)) {
			const found = counts.find(([place]) => place === this.#place);
			if (found) shares.set(letter, (OF * found[1]) / all);
		}
		return shares;
	});

	ask(search: LetterSearch) {
		const other = search.written !== this.search.written;
		this.search = { ...NOTHING, ...search, ...(other ? { letter: '' } : {}) };
	}
	address() {
		return `${base}/transcription${fieldsQuery(this.search)}`;
	}
	read(address: URLSearchParams) {
		this.search = fieldsFrom(address, NOTHING);
	}
	place() {
		return { search: this.search, y: Math.round(scrollY) };
	}
	back({ search }: Place) {
		this.search = search;
	}
}
export type Place = ReturnType<LettersView['place']>;
