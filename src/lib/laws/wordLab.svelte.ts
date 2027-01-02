// The sound laws on the page of a word. What they run on is gathered once (site.ts); they run again
// whenever a reader tries another wording, and everything on the page that goes by them follows.

import { changeOf, patch, type LawChange } from './changes';
import { accountOf, changedBy, columnsByForm, type Column, type Found } from './derive';
import { tell, type FileSource, type Said } from './files';
import { Lab, addOlder, equal } from './lab';
import type { LanguageInfo } from './labState.svelte';
import { alsoWord, newWord, type Head, type Word } from './language';
import { lawsOf, type Family, type Law, type LawFile } from './laws';

/** What the laws of one family need to run on an old word. */
export type Gathered = {
	source: FileSource;
	fam: Family;
	/** the laws as they come with the data, and what the reader has changed in them */
	original: LawFile;
	changes: LawChange[];
	/** the old word, and what the data says about all of its later words */
	old: Head;
	said?: Said;
	/** its later words, and for each of their records in the dictionary the word that is tested */
	words: { info: LanguageInfo; words: Word[]; records: Map<string, Word> }[];
	/** the record of the later word that the page is about; '' where it is about the old one */
	about: string;
};
/** A word of the page with what the laws make of it; a word of several dialects has one for each. */
export type Tested = { part: Part; column: Column; word: Found };
/** regular; other: regular from the other form that the data gives the old word; known: an exception with a reason; open: one that nothing explains */
export type Status = 'regular' | 'other' | 'known' | 'open';
/** What a law did to a word: it changed it, or the word does not follow it. */
export type Effect = 'changed' | 'against';
/** A word that comes out in another way than before. */
export type Moved = { column: Column; word: Found; before: Found };

const keyOf = (lang: string, word: Word) => lang + ' ' + newWord(word);

/** One old word with its later words, and the laws of their family. */
export class Part {
	readonly source: FileSource;
	readonly fam: Family;
	readonly about: string;
	readonly words: Gathered['words'];
	readonly #original: LawFile;
	readonly #old: Head;
	readonly #said?: Said;
	/** what the reader has changed, and what they are trying just now */
	changes = $state.raw<LawChange[]>([]);
	trial = $state.raw<LawChange | null>(null);

	constructor({ source, fam, original, changes, old, said, words, about }: Gathered) {
		this.source = source;
		this.fam = fam;
		this.about = about;
		this.words = words;
		this.changes = changes;
		this.#original = original;
		this.#old = old;
		this.#said = said;
	}

	#patched = (changes: LawChange[]) => patch(this.#original, changes, this.fam);
	#run(file: LawFile) {
		const head = { ...this.#old }; // it gets the forms that Pali and Prakrit have under these laws
		const tested = this.words.map(({ info, words }): [Lab, Word[]] => [
			new Lab(info.make(info.id, info.name, this.fam), lawsOf(file, info.id)),
			words.map((word) => ({ ...word, head }))
		]);
		addOlder(tested);
		if (!this.source.read) tell(head, this.#said); // the others have been told
		return { head, cols: tested.flatMap(([lab, words]) => columnsByForm(lab, words)) };
	}
	/** the laws as the reader keeps them, and what came of the words before anything was tried */
	readonly kept = $derived(this.#patched(this.changes));
	readonly #before = $derived(this.#run(this.kept));
	/** the laws with the one that is being tried */
	readonly file = $derived(this.trial ? this.#patched([...this.changes.filter(({ id }) => id !== this.trial!.id), this.trial]) : this.kept);
	readonly #now = $derived(this.trial ? this.#run(this.file) : this.#before);
	readonly head = $derived(this.#now.head);
	readonly cols = $derived(this.#now.cols);

	/** the language of the old word; the laws begin with that of the family, which is another if the word is the reconstruction of a branch */
	get from() {
		return this.#old.from ?? this.source.from;
	}
	/** The word that is tested for the one that the page is about: another source's entry can stand for it. */
	get asked() {
		return this.words.flatMap(({ records }) => records.get(this.about)?.id ?? [])[0] ?? '';
	}

	readonly #found = $derived(new Map(this.cols.flatMap((column) => column.words.map((word) => [keyOf(column.lang, word.word), { part: this, column, word }]))));
	/** What came of a word of the dictionary. */
	of = (id: string): Tested[] =>
		this.words.flatMap(({ info, records }) => {
			const word = records.get(id);
			return (word && this.#found.get(keyOf(info.id, word))) ?? [];
		});
	/** Only the words of which one record in the dictionary passes a test. */
	only(fits: (record: string) => boolean): Column[] {
		const wanted = new Set(this.words.flatMap(({ info, records }) => [...records].flatMap(([id, word]) => (fits(id) ? [keyOf(info.id, word)] : []))));
		return this.cols.map((column) => ({ ...column, words: column.words.filter(({ word }) => wanted.has(keyOf(column.lang, word))) })).filter(({ words }) => words.length);
	}
	/** The words that come out in another way with the law that is being tried. */
	moved = $derived.by((): Moved[] => {
		if (!this.trial) return [];
		const before = new Map(this.#before.cols.flatMap((c) => c.words.map((x) => [keyOf(c.lang, x.word), x])));
		return [...this.#found].flatMap(([key, { column, word }]) => {
			const was = before.get(key)!;
			return was.r.ok === word.r.ok && equal(was.r.out, word.r.out) ? [] : [{ column, word, before: was }];
		});
	});

	/** Tries a law on these words, or stops that with null. `after`: see changeOf. */
	try(law: Law | null, after: string | null = null) {
		this.trial = law && changeOf(law, after ?? this.changeOf(law.id)?.after ?? null, this.#original);
	}
	changeOf = (id: string): LawChange | undefined => this.changes.find((change) => change.id === id);
	/** the files in which no new law may have the id of another one */
	get files() {
		return [this.#original, this.kept];
	}
	/** Keeps what is being tried. */
	keep() {
		return this.trial && this.#save(this.trial.id, this.trial);
	}
	/** Goes back to a law as it comes with the data. */
	reset(id: string) {
		return this.#save(id, null);
	}
	async #save(id: string, change: LawChange | null) {
		this.changes = [...this.changes.filter((one) => one.id !== id), ...(change ? [change] : [])];
		this.trial = null;
		await this.source.saveLaw(id, change);
	}
}

/** All families of laws in which a word has a part: agní has laws above and below it. */
export class WordLab {
	readonly parts: Part[];
	constructor(parts: Part[]) {
		this.parts = parts;
	}
	/** The other form that the data gives an old word beside its headword, where words go back to it: *viggaṭatē for vigʰaṭatē. */
	readonly other = $derived.by(() => {
		const also = this.parts.flatMap(({ cols }) => cols).find(({ also }) => also)?.also;
		return also ? alsoWord(also) : '';
	});
	readonly note = $derived.by(() => {
		const cols = this.parts.flatMap(({ cols }) => cols);
		const count = (fits: (c: Column, x: Found) => boolean) => cols.reduce((n, c) => n + c.words.filter((x) => fits(c, x)).length, 0);
		const words = count(() => true), more = count((c, x) => !!c.also && x.r.ok);
		return `${count((c, x) => !c.also && x.r.ok)} of ${words} ${words === 1 ? 'word' : 'words'} regular${more ? `, ${more} more from ${this.other}` : ''}`;
	});
	of = (id: string): Tested[] => this.parts.flatMap((part) => part.of(id));
	/** What the laws make of a word, where they lead to it. */
	status(id: string): Status | undefined {
		const found = this.of(id);
		if (!found.length) return undefined;
		const good = found.filter(({ word }) => word.r.ok);
		if (good.length) return good.every(({ column }) => column.also) ? 'other' : 'regular';
		return found.some(({ part, column, word }) => word.word.given?.kind || accountOf(column, word, part.file).kind) ? 'known' : 'open';
	}
	/** What each law, by its id, did to a word. */
	effects(id: string): Map<string, Effect> {
		const all = new Map<string, Effect>();
		for (const { part, column, word } of this.of(id)) {
			const broken = new Set(word.r.ok ? [] : accountOf(column, word, part.file).why.devs.flatMap(({ how, law }) => (how === 'skip' ? [law.id] : [])));
			for (const law of [column, column.beside ?? column].flatMap(changedBy)) if (!broken.has(law.id)) all.set(law.id, 'changed');
			for (const law of broken) if (!all.has(law)) all.set(law, 'against');
		}
		return all;
	}
	/** The laws that changed its later words, in their order; those that led to the word itself are in the parts that are about it. */
	readonly laws = $derived.by(() =>
		this.parts.filter(({ about }) => !about).flatMap((part) => {
			const used = new Set(part.cols.flatMap((c) => [c, c.beside ?? c].flatMap(changedBy)));
			return part.file.laws.filter((law) => used.has(law)).map((law) => ({ part, law }));
		})
	);
}
