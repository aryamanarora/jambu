/**
 * headwordView.svelte.ts — what is chosen on the page of all headwords. The list, the map beside it and
 * the counts below the map all go by the same search.
 */
import { base } from '$app/paths';
import type { Searched } from './addressedSearch.svelte';
import { branchName } from './branches';
import { EARLIEST, ordered, unpackHeadwords, type Headword, type HeadwordOrder, type Headwords, type HeadwordsPage, type PackedHeadwords } from './headwords';
import { glossedLike, spelledLike, startsWord } from './match';
import { once } from './once';
import { packedFile, pageFile } from './pageFiles';
import { headwordsOf, type LaterWord } from './query';
import type { LanguageListRow } from './types';

const NOTHING = { word: '', meaning: '', descendant: '', language: '', in: '', earliest: '', kind: '' };
export type HeadwordSearch = typeof NOTHING;

/** What else can be asked of a headword. */
export const KINDS: Record<string, { name: string; fits: (word: Headword) => boolean }> = {
	root: { name: 'Not formed from another', fits: ({ root }) => root },
	compared: { name: 'Compared with another family', fits: ({ compared }) => compared },
	extinct: { name: 'Lives on nowhere', fits: ({ count }) => !count }
};

const everyHeadword = once(async () => unpackHeadwords(await packedFile<PackedHeadwords>('entries/words.bin')));
let kept: Headwords | null = null;
/** the place of each headword in the list, by its row in the database */
const placesByRow = once(async () => new Map((await packedFile<number[]>('entries/rows.bin')).map((rid, place) => [rid, place])));

export class HeadwordView implements Searched<HeadwordSearch, Place> {
	readonly page: HeadwordsPage;
	/** all headwords, once they are here */
	all = $state.raw<Headwords | null>(kept);
	/** names and places of all languages */
	languages = $state.raw<Map<string, LanguageListRow>>(new Map());
	failure = $state.raw<unknown>(null);

	search = $state.raw<HeadwordSearch>(NOTHING);
	order = $state<HeadwordOrder>('languages');
	/** shows the words under this letter alone */
	letter = $state('');
	/** how many blocks of the list are open */
	blocks = $state(1);
	/** the headword whose languages the map shows */
	pointed = $state.raw<Headword | null>(null);
	/** the last answer to a search by a later word: which headwords have it, by their ids */
	#later = $state.raw<{ typed: string; words: Map<string, LaterWord> } | null>(null);

	constructor(page: HeadwordsPage) {
		this.page = page;
	}
	async load() {
		try {
			const [all, languages] = await Promise.all([everyHeadword(), pageFile<LanguageListRow[]>('languages/list.json')]);
			this.languages = new Map(languages.map((row) => [row[0], row]));
			this.all = kept = all;
		} catch (error) {
			this.failure = error;
		}
	}

	// ---- what is searched -----------------------------------------------------------

	searching = $derived(Object.values(this.search).some((typed) => typed.trim()));
	/** The answer to what is typed is still on its way. */
	waiting = $derived(this.searching && (!this.all || (!!this.search.descendant.trim() && this.#later?.typed !== this.search.descendant.trim())));
	#ordered = $derived(this.all && ordered(this.all.words, this.order));

	/** The languages that the typed name means, as places in the list: one of exactly this name, or else
	 *  all whose name, branch or family begins with it. */
	within = $derived.by((): Set<number> | null => {
		const typed = this.search.in.trim();
		if (!typed || !this.all) return null;
		const names = this.all.below.map((id) => {
			const [, name, clade] = this.languages.get(id)!;
			return { name, whole: `${name} ${branchName(clade)}` };
		});
		const exact = names.findIndex(({ name }) => name.toLowerCase() === typed.toLowerCase());
		if (exact >= 0) return new Set([exact]);
		const fits = startsWord(typed);
		return new Set(names.flatMap(({ whole }, place) => (fits(whole) ? [place] : [])));
	});

	/** What was found, and how many of the words that fit all else are of each language and from each text. */
	#answer = $derived.by((): { words: Headword[]; languages: number[]; earliest: number[] } => {
		const everything = { languages: this.page.languages.map(({ words }) => words), earliest: this.page.earliest };
		if (!this.searching) return { words: this.#ordered ?? this.page.first, ...everything };
		if (!this.#ordered) return { words: [], ...everything };
		const { word, meaning, descendant, language, earliest, kind } = this.search;
		const like = word.trim() ? spelledLike(word) : () => 1;
		const means = meaning.trim() ? glossedLike(meaning) : () => 1;
		const inLanguage = this.page.languages.findIndex(({ id }) => id === language);
		const inTexts = EARLIEST.indexOf(earliest);
		const { fits } = KINDS[kind] ?? {};
		const { within } = this;
		const later = descendant.trim() ? (this.#later?.words ?? new Map<string, LaterWord>()) : null;
		const found: { word: Headword; closeness: number }[] = [];
		const [languages, texts] = [this.page.languages, EARLIEST].map((list) => new Array<number>(list.length).fill(0));
		for (const one of this.#ordered) {
			const [ofLanguage, ofTexts] = [!language || one.language === inLanguage, !earliest || one.earliest === inTexts];
			if (!ofLanguage && !ofTexts) continue;
			if (fits && !fits(one)) continue;
			if (within && !one.heirs.some((place) => within.has(place))) continue;
			const has = later?.get(one.id);
			if (later && !has) continue;
			const spelled = like(one.word);
			const meant = spelled && means(one.gloss);
			if (!meant) continue;
			if (ofTexts) languages[one.language]++;
			if (ofLanguage) texts[one.earliest]++;
			if (ofTexts && ofLanguage) found.push({ word: one, closeness: 4 * spelled + meant + (has?.exact ? 16 : 0) });
		}
		if (this.closest) found.sort((a, b) => b.closeness - a.closeness);
		return { words: found.map(({ word }) => word), languages, earliest: texts };
	});
	found = $derived(this.#answer.words);
	missing = $derived.by(() => (this.all || this.searching ? 0 : this.page.total - this.page.first.length));
	counts = $derived({ languages: this.#answer.languages, earliest: this.#answer.earliest });
	/** Does what was typed itself come before what only begins like it? */
	closest = $derived(this.order === 'languages' && [this.search.word, this.search.meaning, this.search.descendant].some((typed) => typed.trim()));
	/** The descendant by which a headword was found. */
	laterOf({ id }: Headword): LaterWord | undefined {
		return this.search.descendant.trim() ? this.#later?.words.get(id) : undefined;
	}

	letters = $derived.by(() => {
		if (!this.all) return this.page.letters;
		const here = new Set(this.found.map(({ letter }) => letter));
		return this.page.letters.filter((letter) => here.has(letter));
	});
	listed = $derived(this.letters.includes(this.letter) ? this.found.filter(({ letter }) => letter === this.letter) : this.found);

	/** In how many languages the pointed-at word lives on, or how many of the found words live on in each. */
	living = $derived.by((): Map<string, number> => {
		const { all, pointed } = this;
		if (!all) return new Map();
		const count = new Array<number>(all.below.length).fill(0);
		for (const { heirs } of pointed ? [pointed] : this.listed) for (const place of heirs) count[place]++;
		return new Map(count.flatMap((n, place) => (n ? [[all.below[place], n] as const] : [])));
	});

	get complete() {
		return this.all !== null;
	}
	/** Shows what is asked for, from the top of the list. */
	ask(search: HeadwordSearch) {
		this.search = search;
		this.letter = '';
		this.blocks = 1;
		this.pointed = null;
		this.#seek();
	}
	#pause: ReturnType<typeof setTimeout> | undefined;
	/** Asks the database for the later word, once the reader stops typing. */
	#seek() {
		clearTimeout(this.#pause);
		const typed = this.search.descendant.trim();
		if (this.all) this.failure = null;
		if (!typed || typed === this.#later?.typed) return;
		this.#pause = setTimeout(async () => {
			try {
				const [found, places, all] = await Promise.all([headwordsOf(typed), placesByRow(), everyHeadword()]);
				if (typed !== this.search.descendant.trim()) return;
				const ids = [...found].flatMap(([rid, word]) => (places.has(rid) ? [[all.words[places.get(rid)!].id, word] as const] : []));
				this.#later = { typed, words: new Map(ids) };
			} catch (error) {
				this.failure = error;
			}
		}, 200);
	}

	// ---- the address ------------------------------------------------------------------

	/** The address of a search on this page. */
	link(search: Partial<HeadwordSearch>): string {
		const query = new URLSearchParams(Object.entries(search).filter(([, value]) => value.trim())).toString();
		return `${base}/entries${query && `?${query}`}`;
	}
	address() {
		return this.link(this.search);
	}
	read(address: URLSearchParams) {
		const search = Object.fromEntries(Object.keys(NOTHING).map((key) => [key, address.get(key) ?? ''])) as HeadwordSearch;
		if (JSON.stringify(search) !== JSON.stringify(this.search)) this.ask(search);
	}
	place() {
		const { search, order, letter, blocks } = this;
		return { search, order, letter, blocks, y: Math.round(scrollY) };
	}
	back({ y: _, ...place }: Place) {
		Object.assign(this, place);
		this.#seek();
	}
}
export type Place = ReturnType<HeadwordView['place']>;
