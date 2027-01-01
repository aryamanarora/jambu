/**
 * pairView.svelte.ts — what is chosen on the page of two languages. The map with its key, the sound
 * laws, the words for the same meanings and the old words that both have go by the same choices.
 */
import { base } from '$app/paths';
import type { Searched } from './addressedSearch.svelte';
import { letterOf, type LexiconWord } from './language';
import { fetchLexicon } from './languageView.svelte';
import type { TwoLaws } from './laws/compared';
import type * as LawsOnSite from './laws/site';
import { glossedLike, spelledLike, startsWord } from './match';
import type { MeaningList } from './meaning';
import { once } from './once';
import { packedFile, pageFile } from './pageFiles';
import {
	closeness,
	pairLaws,
	sameMeanings,
	sharedWords,
	sortMeant,
	sortShared,
	unpackMeanings,
	type Everyday,
	type Meant,
	type MeantOrder,
	type PackedMeanings,
	type PairLaw,
	type Shared,
	type SharedOrder,
	type Two
} from './pair';
import type { LanguageListRow } from './types';
import { fieldsFrom, fieldsQuery } from './urlParams';

/** How the two words of a row belong together. */
export const RELATIONS = {
	same: 'The same old word',
	differs: 'With another meaning',
	other: 'Different old words',
	taken: 'One is a loan'
};
export type Relation = keyof typeof RELATIONS;

const NOTHING = { word: '', meaning: '', older: '', relation: '' };
export type PairSearch = typeof NOTHING;

/** What the sound laws say about two languages. */
type PairLaws = Omit<Awaited<ReturnType<typeof LawsOnSite.lawsOfTwo>>, 'compared'> & {
	compared: (Omit<TwoLaws, 'laws'> & { laws: PairLaw[] }) | null;
	lawHref: typeof LawsOnSite.lawHref;
};

const everydayWords = once(() => packedFile<Everyday>('languages/everyday.bin'));
const fetchMeanings = async (id: string) => unpackMeanings(await packedFile<PackedMeanings>(`languages/${encodeURIComponent(id)}/meanings.bin`));

/** Lets the page answer the reader between two long pieces of work. */
const pause = () => new Promise((go) => setTimeout(go));

/** One of the two lists, with the choice of a letter or a topic. */
class Part<Item extends object> {
	letter = $state('');
	/** how many blocks of the list are open */
	blocks = $state(1);
	readonly #find: () => Item[];
	readonly #letterOf: (item: Item) => string;
	constructor(find: () => Item[], letterOf: (item: Item) => string) {
		this.#find = find;
		this.#letterOf = letterOf;
	}
	found = $derived.by(() => this.#find());
	letters = $derived.by(() => [...new Set(this.found.map(this.#letterOf))]);
	listed = $derived.by(() =>
		this.letters.includes(this.letter) ? this.found.filter((item) => this.#letterOf(item) === this.letter) : this.found
	);
	top() {
		this.letter = '';
		this.blocks = 1;
	}
}

export class PairView implements Searched<PairSearch, Place> {
	readonly languages: Two<LanguageListRow>;
	readonly ids: Two<string>;
	/** the old words of the everyday words of every language */
	everyday = $state.raw<Everyday | null>(null);
	#shared = $state.raw<Shared[] | null>(null);
	/** their sound laws, once somebody has come near them */
	laws = $state.raw<PairLaws | null>(null);
	#meant = $state.raw<Meant[] | null>(null);
	failure = $state.raw<unknown>(null);

	search = $state.raw<PairSearch>(NOTHING);
	/** shows the old words alone on which this law can be seen */
	law = $state('');
	sharedOrder = $state<SharedOrder>('old');
	meantOrder = $state<MeantOrder>('common');
	/** the language that is pointed at, on the map or beside it */
	hot = $state<string | null>(null);

	constructor(languages: Two<LanguageListRow>) {
		this.languages = languages;
		this.ids = [languages[0][0], languages[1][0]];
	}
	async load() {
		if (this.#shared) return;
		const [a, b] = this.ids;
		const words = Promise.all([fetchLexicon(a), fetchLexicon(b)]);
		try {
			this.everyday = await everydayWords();
			const [list, ...meanings] = await Promise.all([pageFile<MeaningList>('concepts/list.json'), fetchMeanings(a), fetchMeanings(b)]);
			this.#meant = sameMeanings(meanings, list);
			const lexicons = await words;
			await pause();
			this.#shared = sharedWords(lexicons);
			if (this.law) await this.runLaws();
		} catch (error) {
			this.failure = error;
		}
	}
	#asked?: Promise<PairLaws>;
	/** Runs the sound laws on the words of both, the first time that somebody asks for them. */
	runLaws(): Promise<PairLaws> {
		this.#asked ??= import('./laws/site').then(async ({ lawsOfTwo, lawHref }) => {
			const olds = new Set(this.shared.map(({ old }) => old.id));
			const { compared, none } = await lawsOfTwo(this.ids, (id) => olds.has(id));
			return (this.laws = { none, lawHref, compared: compared && { ...compared, laws: pairLaws(this.shared, compared.laws) } });
		});
		this.#asked.catch(() => (this.#asked = undefined)); // so that it can be tried again
		return this.#asked;
	}
	get complete() {
		return this.#shared !== null && (!this.law || this.laws !== null);
	}

	// ---- what there is ----------------------------------------------------------------

	/** how close the two are to each other */
	close = $derived.by(() => (this.everyday ? closeness(this.everyday[this.ids[0]], this.everyday[this.ids[1]]) : null));
	/** and each other language to both of them, in percent */
	others = $derived.by((): Map<string, Two<number>> => {
		const [a, b] = this.ids.map((id) => this.everyday?.[id]);
		return new Map(
			Object.entries(this.everyday ?? {}).flatMap(([id, origins]): [string, Two<number>][] => {
				const [one, other] = this.ids.includes(id) ? [] : [closeness(a, origins), closeness(b, origins)];
				return one && other ? [[id, [one.percent, other.percent]]] : [];
			})
		);
	});
	get shared(): Shared[] {
		return this.#shared ?? [];
	}
	get meant(): Meant[] {
		return this.#meant ?? [];
	}
	/** Nearly every old word is a word of one of the two itself, as with Sanskrit and Hindi, or with Korku
	 *  and the many loans from it in Nihali: it need not stand there twice. */
	direct = $derived.by(() => this.shared.filter(({ own }) => own !== null).length > 0.9 * this.shared.length);

	// ---- what is searched ---------------------------------------------------------------

	searching = $derived(this.law !== '' || Object.values(this.search).some((typed) => typed.trim()));
	chosen = $derived(this.laws?.compared?.laws.find(({ law }) => law.id === this.law));
	#typed = $derived(!!(this.search.word.trim() || this.search.meaning.trim()));
	/** Does what was typed itself come before what only begins like it? In the list of old words, and in
	 *  that of the meanings? */
	closestWords = $derived(this.#typed && this.sharedOrder === 'old');
	closestMeanings = $derived(this.#typed && this.meantOrder === 'common');

	/** how well a spelling and a meaning fit what is typed; 0 if one of them does not at all */
	#fit = $derived.by(() => {
		const [word, meaning] = [this.search.word.trim(), this.search.meaning.trim()];
		const [spelled, meant] = [word ? spelledLike(word) : () => 1, meaning ? glossedLike(meaning) : () => 1];
		return (spelling: string, gloss: string, native = '') => {
			const like = spelled(spelling) || Number(!!word && native.startsWith(word));
			const means = like && meant(gloss);
			return means && 4 * like + means;
		};
	});
	#older = $derived.by(() => {
		const typed = this.search.older.trim();
		if (!typed) return null;
		const [like, named] = [spelledLike(typed), startsWord(typed)];
		return (word = '', language = '') => like(word) > 0 || named(language);
	});
	#fitting<Item>(items: Item[], bestFirst: boolean, fit: (item: Item) => number): Item[] {
		const found = items.map((item) => ({ item, fits: fit(item) })).filter(({ fits }) => fits);
		if (bestFirst) found.sort((a, b) => b.fits - a.fits);
		return found.map(({ item }) => item);
	}

	#allShared = $derived(sortShared(this.shared, this.sharedOrder));
	#allMeant = $derived(sortMeant(this.meant, this.meantOrder));
	words = new Part<Shared>(
		() => {
			if (!this.searching) return this.#allShared;
			const { relation } = this.search;
			if (relation === 'other') return [];
			const rows = this.law ? sortShared(this.chosen?.rows ?? [], this.sharedOrder) : this.#allShared;
			return this.#fitting(rows, this.closestWords, ({ old, words, differs, taken }) => {
				if ((relation === 'differs' && !differs) || (relation === 'taken' && !taken)) return 0;
				if (this.#older && !this.#older(old.word, old.language)) return 0;
				return Math.max(...words.flat().map(({ word, gloss, native }) => this.#fit(word, gloss, native)));
			});
		},
		({ key, meaning }) => (this.closestWords || this.sharedOrder === 'common' ? '' : letterOf(this.sharedOrder === 'old' ? key : meaning))
	);
	meanings = new Part<Meant>(
		() => {
			if (!this.searching) return this.#allMeant;
			const { relation } = this.search;
			if (this.law || relation === 'differs' || relation === 'taken') return [];
			return this.#fitting(this.#allMeant, this.closestMeanings, ({ name, words, same }) => {
				if (relation && same !== (relation === 'same')) return 0;
				if (this.#older && !words.some(({ old }) => this.#older!(old?.word))) return 0;
				return Math.max(...words.map(({ word }) => this.#fit(word, name)));
			});
		},
		({ name, topic }) => (this.meantOrder === 'common' ? '' : this.meantOrder === 'topic' ? topic : letterOf(name))
	);
	/** The word of a list that fits best what is typed, or else its first. */
	first(words: LexiconWord[]): LexiconWord {
		if (!this.#typed) return words[0];
		const fits = words.map(({ word, gloss, native }) => this.#fit(word, gloss, native));
		return words[fits.indexOf(Math.max(...fits))];
	}

	ask(search: PairSearch, law = this.law) {
		this.search = search;
		this.law = law;
		this.words.top();
		this.meanings.top();
		if (law && this.#shared) this.runLaws().catch((error) => (this.failure = error));
	}

	// ---- the address ----------------------------------------------------------------------

	/** The address of a search on this page, or of the whole page. */
	link(search: Partial<PairSearch> = {}, law = ''): string {
		return `${base}/languages/${this.ids.map(encodeURIComponent).join('/')}${fieldsQuery({ ...search, law })}`;
	}
	address() {
		return this.link(this.search, this.law);
	}
	read(address: URLSearchParams) {
		const search = fieldsFrom(address, NOTHING), law = address.get('law') ?? '';
		if (JSON.stringify([search, law]) !== JSON.stringify([this.search, this.law])) this.ask(search, law);
	}
	place() {
		const { search, law, sharedOrder, meantOrder, words, meanings } = this;
		const open = [words, meanings].map(({ letter, blocks }) => ({ letter, blocks }));
		return { search, law, sharedOrder, meantOrder, open, y: Math.round(scrollY) };
	}
	back({ y: _, open, ...place }: Place) {
		Object.assign(this, place);
		[this.words, this.meanings].forEach((part, i) => Object.assign(part, open[i]));
	}
}
export type Place = ReturnType<PairView['place']>;
