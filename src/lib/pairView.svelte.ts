/**
 * pairView.svelte.ts — what is chosen on the page of two languages. The map with its key, the table of
 * sounds, the words for the same meanings and the old words that both have go by the same choices.
 */
import { base } from '$app/paths';
import type { Searched } from './addressedSearch.svelte';
import { letterOf, type LexiconWord } from './language';
import { fetchLexicon } from './languageView.svelte';
import { glossedLike, spelledLike, startsWord } from './match';
import type { MeaningList } from './meaning';
import { once } from './once';
import { packedFile, pageFile } from './pageFiles';
import {
	closeness,
	correspondences,
	sameMeanings,
	sharedWords,
	sortMeant,
	sortShared,
	unpackMeanings,
	type Correspondence,
	type Everyday,
	type Meant,
	type MeantOrder,
	type PackedMeanings,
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
	#words = $state.raw<{ shared: Shared[]; sounds: ReturnType<typeof correspondences> } | null>(null);
	#meant = $state.raw<Meant[] | null>(null);
	failure = $state.raw<unknown>(null);

	search = $state.raw<PairSearch>(NOTHING);
	/** shows the old words alone in which these two sounds stand for each other */
	pairOfSounds = $state.raw<Two<string> | null>(null);
	sharedOrder = $state<SharedOrder>('old');
	meantOrder = $state<MeantOrder>('common');
	/** the language that is pointed at, on the map or beside it */
	hot = $state<string | null>(null);

	constructor(languages: Two<LanguageListRow>) {
		this.languages = languages;
		this.ids = [languages[0][0], languages[1][0]];
	}
	async load() {
		if (this.#words) return;
		const [a, b] = this.ids;
		const words = Promise.all([fetchLexicon(a), fetchLexicon(b)]);
		try {
			this.everyday = await everydayWords();
			const [list, ...meanings] = await Promise.all([pageFile<MeaningList>('concepts/list.json'), fetchMeanings(a), fetchMeanings(b)]);
			this.#meant = sameMeanings(meanings, list);
			const lexicons = await words;
			await pause();
			const shared = sharedWords(lexicons);
			await pause();
			const sounds = correspondences(lexicons, shared, this.ids, [!this.languages[0][6], !this.languages[1][6]]);
			this.#words = { shared, sounds };
		} catch (error) {
			this.failure = error;
		}
	}
	get complete() {
		return this.#words !== null;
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
		return this.#words?.shared ?? [];
	}
	get meant(): Meant[] {
		return this.#meant ?? [];
	}
	get sounds() {
		return this.#words?.sounds ?? null;
	}
	/** Nearly every old word is a word of one of the two itself, as with Sanskrit and Hindi, or with Korku
	 *  and the many loans from it in Nihali: it need not stand there twice. */
	direct = $derived.by(() => this.shared.filter(({ own }) => own !== null).length > 0.9 * this.shared.length);

	// ---- what is searched ---------------------------------------------------------------

	searching = $derived(this.pairOfSounds !== null || Object.values(this.search).some((typed) => typed.trim()));
	chosen = $derived.by((): Correspondence | undefined => {
		const [a, b] = this.pairOfSounds ?? [];
		return this.sounds?.differing.find(({ sounds }) => sounds[0] === a && sounds[1] === b);
	});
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
			const rows = this.pairOfSounds ? sortShared(this.chosen?.rows ?? [], this.sharedOrder) : this.#allShared;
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
			if (this.pairOfSounds || relation === 'differs' || relation === 'taken') return [];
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

	ask(search: PairSearch, pairOfSounds = this.pairOfSounds) {
		this.search = search;
		this.pairOfSounds = pairOfSounds;
		this.words.top();
		this.meanings.top();
	}

	// ---- the address ----------------------------------------------------------------------

	/** The address of a search on this page, or of the whole page. */
	link(search: Partial<PairSearch> = {}, sounds: Two<string> | null = null): string {
		const query = fieldsQuery({ ...search, sounds: sounds ? sounds.join('-') : '' });
		return `${base}/languages/${this.ids.map(encodeURIComponent).join('/')}${query}`;
	}
	address() {
		return this.link(this.search, this.pairOfSounds);
	}
	read(address: URLSearchParams) {
		const search = fieldsFrom(address, NOTHING);
		const [a, b] = (address.get('sounds') ?? '').split('-');
		const sounds: Two<string> | null = b === undefined ? null : [a, b];
		if (JSON.stringify([search, sounds]) !== JSON.stringify([this.search, this.pairOfSounds])) this.ask(search, sounds);
	}
	place() {
		const { search, pairOfSounds, sharedOrder, meantOrder, words, meanings } = this;
		const open = [words, meanings].map(({ letter, blocks }) => ({ letter, blocks }));
		return { search, pairOfSounds, sharedOrder, meantOrder, open, y: Math.round(scrollY) };
	}
	back({ y: _, open, ...place }: Place) {
		Object.assign(this, place);
		[this.words, this.meanings].forEach((part, i) => Object.assign(part, open[i]));
	}
}
export type Place = ReturnType<PairView['place']>;
