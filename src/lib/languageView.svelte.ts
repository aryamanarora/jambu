/**
 * languageView.svelte.ts — what is chosen on the page of a language. The key beside the map, the
 * dialects, the sources and the list of words all go by the same choices.
 */
import { base } from '$app/paths';
import type { Searched } from './addressedSearch.svelte';
import type { Snapshot } from './laws/labState.svelte';
import {
	rowsOf,
	sorted,
	tellsOrigin,
	unpackLexicon,
	type LanguagePage,
	type Lexicon,
	type LexiconWord,
	type Order,
	type PackedLexicon,
	type Placed
} from './language';
import { glossedLike, spelledLike, startsWord } from './match';
import { packedFile } from './pageFiles';
import { fieldsFrom, fieldsQuery } from './urlParams';

const NOTHING = { word: '', meaning: '', older: '', kind: '', dialect: '', source: '' };
export type LanguageSearch = typeof NOTHING;

/** The words of the last languages, so that going back finds them at once. */
const kept = new Map<string, Lexicon>();
export async function fetchLexicon(id: string): Promise<Lexicon> {
	const before = kept.get(id);
	if (before) return before;
	const lexicon = unpackLexicon(await packedFile<PackedLexicon>(`languages/${encodeURIComponent(id)}/words.bin`));
	kept.set(id, lexicon);
	if (kept.size > 3) kept.delete(kept.keys().next().value!);
	return lexicon;
}

export class LanguageView implements Searched<LanguageSearch, Place> {
	readonly page: LanguagePage;
	/** how many words there are */
	readonly total: number;
	/** Is anything known about where they come from? Nothing older is, of most reconstructed words. */
	readonly told: boolean;
	/** all words, once they are here */
	lexicon = $state.raw<Lexicon | null>(null);
	failure = $state.raw<unknown>(null);

	search = $state.raw<LanguageSearch>(NOTHING);
	order = $state<Order>('word');
	/** shows the words under this letter alone */
	letter = $state('');
	/** how many blocks of the list are open */
	blocks = $state(1);
	/** what the map shows, once the reader has chosen it */
	map = $state<'languages' | 'dialects' | null>(null);
	/** the language or dialect that is pointed at, on the map or beside it */
	hot = $state<string | null>(null);
	/** Says where the reader is among the sound laws, while these are shown. */
	lab: (() => Snapshot) | null = null;
	/** where they were when they left the page */
	labBefore = $state.raw<Snapshot | undefined>(undefined);

	constructor(page: LanguagePage) {
		this.page = page;
		this.total = page.kinds.reduce((sum, { words }) => sum + words, 0);
		this.told = page.kinds.some(({ name, words }) => tellsOrigin(name) && words >= this.total / 100);
		this.lexicon = kept.get(page.language.id) ?? null;
	}
	async load() {
		if (this.lexicon) return;
		try {
			this.lexicon = await fetchLexicon(this.page.language.id);
		} catch (error) {
			this.failure = error;
		}
	}

	#rows = $derived.by(() => (this.lexicon ? rowsOf(this.lexicon.words, this.page.kinds) : []));
	#all = $derived(sorted(this.#rows, this.order));

	// ---- what is searched -----------------------------------------------------------

	searching = $derived(Object.values(this.search).some((typed) => typed.trim()));
	/** whether a record is one of those that are chosen, by where it comes from and who has it */
	#fits = $derived.by(() => {
		const { older, kind, dialect, source } = this.search;
		const { kinds, dialects, sources } = this.page;
		const [from, giver] = older.trim() ? [spelledLike(older), startsWord(older)] : [];
		const inKind = kinds.findIndex(({ name }) => name === kind);
		const inDialect = dialects.findIndex(({ token }) => token === dialect);
		const inSource = sources.findIndex(({ id }) => id === source);
		return (word: LexiconWord): boolean =>
			(!kind || word.kind === inKind) &&
			(!dialect || word.dialects.includes(inDialect)) &&
			(!source || word.sources.includes(inSource)) &&
			(!from || !giver || (word.older !== null && (from(word.older.word) > 0 || giver(word.older.language))));
	});
	found = $derived.by((): Placed[] => {
		if (!this.searching) return this.#all;
		const [word, meaning] = [this.search.word.trim(), this.search.meaning.trim()];
		const like = word ? spelledLike(word) : () => 1;
		const means = meaning ? glossedLike(meaning) : () => 1;
		const found: { one: Placed; closeness: number }[] = [];
		for (const one of this.#all) {
			const spelled = like(one.row.word) || Number(one.row.native.startsWith(word));
			const meant = spelled && means(one.row.gloss);
			if (meant && one.row.words.some(this.#fits)) found.push({ one, closeness: 4 * spelled + meant });
		}
		if (this.closest) found.sort((a, b) => b.closeness - a.closeness);
		return found.map(({ one }) => one);
	});
	/** Does what was typed itself come before what only begins like it? */
	closest = $derived(this.order === 'word' && !!(this.search.word.trim() || this.search.meaning.trim()));
	/** how many words that are: a row can stand for the same word from several sources */
	count = $derived(this.found.reduce((sum, { row }) => sum + (this.searching ? row.words.filter(this.#fits).length : row.words.length), 0));
	#letters = $derived([...new Set(this.#all.map(({ letter }) => letter))]);
	letters = $derived.by(() => {
		const here = new Set(this.found.map(({ letter }) => letter));
		return this.#letters.filter((letter) => here.has(letter));
	});
	listed = $derived(this.letters.includes(this.letter) ? this.found.filter(({ letter }) => letter === this.letter) : this.found);

	get complete() {
		return this.lexicon !== null;
	}
	/** Shows what is asked for, from the top of the list. */
	ask(search: LanguageSearch) {
		this.search = search;
		this.letter = '';
		this.blocks = 1;
	}

	// ---- the address ------------------------------------------------------------------

	/** The address of a search on this page, or of the whole page. */
	link(search: Partial<LanguageSearch> = {}): string {
		return `${base}/languages/${encodeURIComponent(this.page.language.id)}${fieldsQuery(search)}`;
	}
	address() {
		return this.link(this.search);
	}
	read(address: URLSearchParams) {
		const search = fieldsFrom(address, NOTHING);
		if (JSON.stringify(search) !== JSON.stringify(this.search)) this.ask(search);
	}
	place() {
		const { search, order, letter, blocks, map } = this;
		return { search, order, letter, blocks, map, labBefore: this.lab?.(), y: Math.round(scrollY) };
	}
	back({ y: _, ...place }: Place) {
		Object.assign(this, place);
	}
}
export type Place = ReturnType<LanguageView['place']>;
