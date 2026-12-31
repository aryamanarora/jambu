/**
 * languageView.svelte.ts — what is chosen on the page of a language. The key beside the map, the table
 * of sounds, the dialects, the sources and the list of words all go by the same choices.
 */
import { inflateSync, strFromU8 } from 'fflate';
import { base } from '$app/paths';
import {
	rowsOf,
	sorted,
	soundsOf,
	unpackLexicon,
	type LanguagePage,
	type Lexicon,
	type LexiconWord,
	type Order,
	type Outcome,
	type Placed,
	UNLINKED
} from './language';
import { glossedLike, spelledLike, startsWord } from './match';

const NOTHING = { word: '', meaning: '', older: '', kind: '', dialect: '', source: '' };
export type LanguageSearch = typeof NOTHING;

/** What became of an old sound at one place of the words: 0 at the start, 1 in the middle, 2 at the end. */
export interface SoundChange {
	sound: string;
	at: number;
	/** '' if it is lost */
	now: string;
}

/** The words of the last languages, so that going back finds them at once. */
const kept = new Map<string, Lexicon>();
async function fetchLexicon(id: string): Promise<Lexicon> {
	const response = await fetch(`${base}/languages/${encodeURIComponent(id)}/words.bin`);
	if (!response.ok) throw new Error(`The words of this language could not be fetched (${response.status}).`);
	const file = new Uint8Array(await response.arrayBuffer());
	const lexicon = unpackLexicon(JSON.parse(strFromU8(inflateSync(file))));
	kept.set(id, lexicon);
	if (kept.size > 3) kept.delete(kept.keys().next().value!);
	return lexicon;
}

export class LanguageView {
	readonly page: LanguagePage;
	/** how many words there are */
	readonly total: number;
	/** Is anything known about where they come from? Nothing older is, of most reconstructed words. */
	readonly told: boolean;
	/** all words, once they are here */
	lexicon = $state.raw<Lexicon | null>(null);
	failure = $state.raw<unknown>(null);

	search = $state.raw<LanguageSearch>(NOTHING);
	/** shows the words with this change alone */
	change = $state.raw<SoundChange | null>(null);
	order = $state<Order>('word');
	/** shows the words under this letter alone */
	letter = $state('');
	/** how many blocks of the list are open */
	blocks = $state(1);
	/** what the map shows, once the reader has chosen it */
	map = $state<'languages' | 'dialects' | null>(null);
	/** the language or dialect that is pointed at, on the map or beside it */
	hot = $state<string | null>(null);

	constructor(page: LanguagePage) {
		this.page = page;
		this.total = page.kinds.reduce((sum, { words }) => sum + words, 0);
		this.told = page.kinds.some(({ name, words }) => name !== UNLINKED && words >= this.total / 100);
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

	sounds = $derived.by(() => (this.lexicon ? soundsOf(this.lexicon.words, !this.page.time) : []));
	#rows = $derived.by(() => (this.lexicon ? rowsOf(this.lexicon.words, this.page.kinds) : []));
	#all = $derived(sorted(this.#rows, this.order));

	// ---- what is searched -----------------------------------------------------------

	searching = $derived(this.change !== null || Object.values(this.search).some((typed) => typed.trim()));
	/** the chosen change with its words, if there is such a one */
	outcome = $derived.by((): Outcome | undefined => {
		const { sound, at, now } = this.change ?? {};
		return this.sounds.find(({ name }) => name === sound)?.places[at!]?.outcomes.find(({ to }) => to === now);
	});

	/** whether a record is one of those that are chosen, by where it comes from and who has it */
	#fits = $derived.by(() => {
		const { older, kind, dialect, source } = this.search;
		const { kinds, dialects, sources } = this.page;
		const [from, giver] = older.trim() ? [spelledLike(older), startsWord(older)] : [];
		const inKind = kinds.findIndex(({ name }) => name === kind);
		const inDialect = dialects.findIndex(({ token }) => token === dialect);
		const inSource = sources.findIndex(({ id }) => id === source);
		const changed = this.change && new Set(this.outcome?.words);
		return (word: LexiconWord): boolean =>
			(!kind || word.kind === inKind) &&
			(!dialect || word.dialects.includes(inDialect)) &&
			(!source || word.sources.includes(inSource)) &&
			(!changed || changed.has(word)) &&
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

	/** Shows what is asked for, from the top of the list. */
	ask(search: LanguageSearch, change: SoundChange | null = null) {
		this.search = search;
		this.change = change;
		this.letter = '';
		this.blocks = 1;
	}

	// ---- the address ------------------------------------------------------------------

	/** The address of a search on this page, or of the whole page. */
	link(search: Partial<LanguageSearch> = {}, change: SoundChange | null = null): string {
		const { sound = '', at, now = '' } = change ?? {};
		const asked = Object.entries({ ...search, sound, at: at ? String(at) : '', now }).filter(([, value]) => value.trim());
		const query = new URLSearchParams(asked).toString();
		return `${base}/languages/${encodeURIComponent(this.page.language.id)}${query && `?${query}`}`;
	}
	/** Takes a search from the address, if it is another one. */
	read(address: URLSearchParams) {
		const given = (key: string) => address.get(key) ?? '';
		const search = Object.fromEntries(Object.keys(NOTHING).map((key) => [key, given(key)])) as LanguageSearch;
		const change = given('sound') ? { sound: given('sound'), at: Number(given('at')), now: given('now') } : null;
		if (JSON.stringify([search, change]) !== JSON.stringify([this.search, this.change])) this.ask(search, change);
	}
	/** Where the reader is, for when they come back. */
	place() {
		const { search, change, order, letter, blocks, map } = this;
		return { search, change, order, letter, blocks, map, y: Math.round(scrollY) };
	}
	back({ y: _, ...place }: Place) {
		Object.assign(this, place);
	}
}
export type Place = ReturnType<LanguageView['place']>;
