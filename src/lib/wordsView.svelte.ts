/**
 * wordsView.svelte.ts — what is chosen on the page of all words, and on that of a source, which has the
 * same list. Its first words come from a file, all others from the database, a hundred at a time. Which
 * languages, sources and old words the found ones belong to is counted after the first of them are on
 * the page.
 */
import { base } from '$app/paths';
import type { Searched } from './addressedSearch.svelte';
import { firstWords, LISTED, type ListedWord } from './firstWords';
import { once } from './once';
import { pageFile } from './pageFiles';
import { findWords, tallyWords, type ConceptPick } from './query';
import type { LanguageListRow } from './types';
import { fieldsFrom, fieldsQuery } from './urlParams';
import { NO_SEARCH, type Counted, type WordOrder, type WordSearch, type WordTally } from './wordSearch';

/** What the finished page has in it. */
export interface WordsPage {
	/** where the page is */
	path: string;
	/** the source whose words are listed; without it all words are */
	of?: string;
	total: number;
	/** the row of the database with which the list of all words begins */
	start?: number;
	/** how many words each language has here; without it, how many it has at all */
	languages?: Counted[];
	/** The map can show none of these languages: they are reconstructed, or nobody has recorded a place. */
	placeless?: boolean;
	/** the largest sources, and how many there are */
	sources: Counted[];
	sourceCount: number;
}
interface Answer {
	count: number;
	rows: ListedWord[];
	/** the meaning with a page of its own that was typed */
	meaning?: ConceptPick;
}

/** The last answers, for a reader who comes back. */
const answers = new Map<string, Answer>();
const tallies = new Map<string, WordTally>();
function keep<T>(all: Map<string, T>, key: string, one: T): T {
	all.delete(key);
	all.set(key, one);
	if (all.size > 8) all.delete(all.keys().next().value!);
	return one;
}
const everyLanguage = once(() => pageFile<LanguageListRow[]>('languages/list.json'));

export class WordsView implements Searched<WordSearch, Place> {
	readonly page: WordsPage;
	/** the one language that all words of the source are from */
	readonly only: Counted | undefined;
	languages = $state.raw<LanguageListRow[]>([]);
	search = $state.raw<WordSearch>(NO_SEARCH);
	order = $state<WordOrder>('origin');
	/** the last answer that came, and what it answers */
	#answer = $state.raw<{ to: string; answer: Answer } | null>(null);
	#tally = $state.raw<{ to: string; tally: WordTally } | null>(null);
	failure = $state.raw<unknown>(null);
	/** more words of the same list are on their way */
	growing = $state(false);

	constructor(page: WordsPage) {
		this.page = page;
		if (page.languages?.length === 1) this.only = page.languages[0];
	}
	async load() {
		this.languages = await everyLanguage().catch(() => []); // the map stays empty then
	}

	searching = $derived(Object.values(this.search).some((typed) => typed.trim()));
	#searched = $derived.by(() => JSON.stringify([this.page.of, this.search]));
	#asked = $derived(`${this.#searched} ${this.order}`);

	/** What was found, or, while the next answer is on its way, what was found before. */
	answer = $derived(this.#answer?.answer ?? null);
	waiting = $derived(this.#answer?.to !== this.#asked);
	/** What the found words have in common, or else those of the last search. */
	tally = $derived(this.searching ? (this.#tally?.tally ?? null) : null);
	counting = $derived(this.searching && this.#tally?.to !== this.#searched);

	/** The languages and sources with the most of these words. */
	byLanguage = $derived.by((): Counted[] => {
		if (this.searching) return this.tally?.languages ?? [];
		return this.page.languages ?? this.languages.map(([id, name, , , , words]) => ({ id, name, words })).sort((a, b) => b.words - a.words);
	});
	bySource = $derived.by(() => (this.searching ? (this.tally?.sources ?? []) : this.page.sources));
	sourceCount = $derived.by(() => (this.searching ? this.bySource.length : this.page.sourceCount));

	get complete() {
		return !this.waiting;
	}
	/** Shows what is asked for, from the top of the list. */
	ask(search: WordSearch) {
		this.search = search;
		this.#fetch(LISTED, 180);
	}
	sort(order: WordOrder) {
		this.order = order;
		this.#fetch();
	}
	again() {
		this.#fetch();
	}

	#pause: ReturnType<typeof setTimeout> | undefined;
	/** the last question, the only one whose answer is shown */
	#question = {};
	/** Nothing is asked for any more, because the reader has left the page or asks for something else. */
	close() {
		clearTimeout(this.#pause);
		this.#question = {};
	}
	/** So many words of the list, once the reader has stopped typing for this long. */
	#fetch(size = LISTED, pause = 0) {
		if (!this.page.total) return;
		this.close();
		this.failure = null;
		const question = this.#question;
		const [asked, searched, search, searching, order] = [this.#asked, this.#searched, this.search, this.searching, this.order];
		const [answer, tally] = [answers.get(asked), tallies.get(searched)];
		if (tally) this.#tally = { to: searched, tally };
		if (answer && answer.rows.length >= Math.min(size, answer.count)) {
			this.#answer = { to: asked, answer };
			if (tally || !searching) return;
		}
		this.#pause = setTimeout(async () => {
			const { of, start, path, total } = this.page;
			const begins = !searching && order === 'origin' && size === LISTED;
			try {
				const first = begins && (await firstWords(path.slice(1)).catch(() => null));
				const answer = first ? { count: total, rows: first } : await findWords(search, { of, start, order, offset: 0, limit: size });
				if (question !== this.#question) return;
				this.#answer = { to: asked, answer: keep(answers, asked, answer) };
				if (tally || !searching) return;
				const counted = keep(tallies, searched, await tallyWords(search, of));
				if (question === this.#question) this.#tally = { to: searched, tally: counted };
			} catch (error) {
				if (question === this.#question) this.failure = error;
			}
		}, pause);
	}
	async more() {
		const [asked, question, search, answer] = [this.#asked, this.#question, this.search, this.answer!];
		const { of, start } = this.page;
		this.growing = true;
		try {
			const { rows } = await findWords(search, { of, start, order: this.order, offset: answer.rows.length, limit: LISTED });
			if (question !== this.#question) return;
			this.#answer = { to: asked, answer: keep(answers, asked, { ...answer, rows: [...answer.rows, ...rows] }) };
		} catch (error) {
			if (question === this.#question) this.failure = error;
		} finally {
			this.growing = false;
		}
	}

	// ---- the address ------------------------------------------------------------------

	address() {
		return `${base}${this.page.path}${fieldsQuery(this.search)}`;
	}
	read(address: URLSearchParams) {
		const search = fieldsFrom(address, NO_SEARCH);
		if (!this.answer || JSON.stringify(search) !== JSON.stringify(this.search)) {
			this.search = search;
			this.#fetch();
		}
	}
	place() {
		return { search: this.search, order: this.order, size: this.answer?.rows.length ?? LISTED, y: Math.round(scrollY) };
	}
	back({ search, order, size }: Place) {
		[this.search, this.order] = [search, order];
		this.#fetch(size);
	}
}
export type Place = ReturnType<WordsView['place']>;
