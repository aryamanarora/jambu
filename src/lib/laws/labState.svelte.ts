// The state of the lab: one family of languages with its laws as they stand now, the outcome for every
// word of the chosen language, and the reasons for the exceptions. All work on the words is done in
// slices of a few milliseconds, so that typing stays smooth.

import { changesAsText, patch, type Keeper, type LawChange } from './changes.ts';
import { family } from './classes.ts';
import { diffs, slots, type Slots } from './explain.ts';
import { Lab, equal, fits, type Result } from './lab.ts';
import { bare, headword, newWord, setOf, wordStart, type Language, type Word } from './language.ts';
import { applyLaw, lawsOf, oddOf, parseFile, parseLaw, run, writeLaw, type Family, type Law, type LawFile } from './laws.ts';
import { Inventory, ID } from './segments.ts';
import { account, changeName, rank, unpackVerdict, type Note, type Verdict } from './verdict.ts';

export type LanguageInfo = {
	id: string;
	/** its id in the dictionary and in the file of laws, where another family has a language of that id already */
	code?: string;
	name: string;
	make: (id: string, name: string, fam: Family) => Language;
	/** sources whose words stand under this language in the dictionary but belong to another one */
	skip?: string[];
	/** the sources whose words are tested; all if it is left out */
	only?: string[];
	/** what the dictionary calls it, if that is another name */
	called?: string;
	/** For a dialect that is tested like a language: the language of its words in the dictionary, and what its sources call it. */
	dialect?: { of: string; codes: string[] };
};
/** A family of languages: where its laws and words come from and where changes are kept. No two families have a language id in common. */
export type LabSource = {
	id: string;
	from: string; // the old language
	diphthongs: string[];
	/** a long vowel counts as two, because the accent can stand on either half */
	halves?: boolean;
	/** "-" in a word is a sign for something that it needs, such as a prefix; it is not compared, and the word itself is kept beside */
	signs?: boolean;
	/** characters that few keyboards have, for writing a law */
	keys: string[];
	/** an old word to search for, as an example */
	example: string;
	/** Counts and lists each old word once, by the word that fits best: for families with many spellings of one word. */
	once?: boolean;
	/** Only the root of each word is compared: for families whose words have many endings. */
	roots?: boolean;
	/** what a reader has to know before the first number, and where more about it is */
	remark?: { text: string; href?: string; link?: string };
	/** how its words are tested, one paragraph each; *words* are set as words */
	how: string[];
	languages: LanguageInfo[];
	laws(): Promise<string>;
	words(lang: string): Promise<Word[]>;
	/** the accounts of the exceptions under the laws as they come, in the order of the words */
	reasons?(lang: string): Promise<string[]>;
	/** the page of an old word */
	href?(head: string): string;
} & Keeper;

/** A word with its outcome and the account of it; `forms`: a verb in both its forms (see Lab.forms). */
export type Row = { word: Word; r: Result; forms: Result[]; v: Verdict | null };
export type Moved = { row: Row; out: number[]; reading: Result['reading'] };
export type Effect = { gained: Moved[]; lost: Moved[]; touched: number; done: boolean };
export type Place = { after: string; name: string; ok: number };
export type Change = { name: string; from: number[]; to: number[]; rows: Row[] };
export type Around = { l: string; r: string; n: number; kept: number };
export type Status = 'regular' | 'known' | 'open' | '';
export type Counts = { changes: number; breaks: number; against: number };
/** What the list of words shows. */
export type Filter = { status: Status; law: string; how: 'changes' | 'breaks' | 'odd'; kind: string; change: string; q: string; field: Field; fresh: boolean };
export type Field = 'any' | 'old' | 'word' | 'meaning';
export type Draft = { id: string; after: string; odd: boolean; name: string; note: string; text: string };

/** Where a reader is on the page and what they are typing, as plain data: a reload can put it back. */
export type Snapshot = {
	lang: string; view: LabState['view']; filter: Filter; open: string; word: string; draft: Draft | null; typing: Record<string, unknown>;
	y?: number; // how far down the page
};

/** Brings a law of the list into view, after the page has been drawn. */
export function reveal(law: string) {
	const wide = matchMedia('(min-width: 961px)').matches; // then the list has a column of its own
	requestAnimationFrame(() => document.getElementById('law-' + law)?.scrollIntoView({ block: wide ? 'nearest' : 'start' }));
}

const pause = () => new Promise<void>((go) => setTimeout(go));
const EMPTY: LawFile = { stages: [], langs: {}, laws: [], odd: [], spell: {}, books: {}, top: [] };
export const NOFILTER: Filter = { status: '', law: '', how: 'changes', kind: '', change: '', q: '', field: 'any', fresh: false };

const PLAIN: Record<string, string> = { ɛ: 'e', ə: 'e', æ: 'e', ɔ: 'o', ɤ: 'o', ɪ: 'i', ɨ: 'i', ʊ: 'u', ɟ: 'j', ɲ: 'n', ɖ: 'd', ʈ: 't', ɽ: 'r', ˀ: '', ʔ: '' };
/** For searching: no accents or length, special letters as people type them. */
export const loose = (s: string) =>
	bare(s).toLowerCase().replace(/[ɛəæɔɤɪɨʊɟɲɖʈɽˀʔ]/g, (c) => PLAIN[c]).normalize('NFD').replace(/r\u0329/g, 'ri').replace(/[\u0300-\u036f]/g, '')
		.replace(/ʰ/g, 'h').replace(/sh/g, 's').replace(/ŋ/g, 'n').replace(/aa/g, 'a').replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/w/g, 'v');

export class LabState {
	source: LabSource;
	fam: Family;
	lang = $state('');
	file: LawFile = $state.raw(EMPTY);
	original: LawFile = $state.raw(EMPTY);
	changes = $state.raw<Record<string, LawChange>>({});
	laws = $state.raw<Law[]>([]);
	odd = $state.raw<Law[]>([]);
	rows = $state.raw<Row[]>([]);
	notes = $state.raw<Record<string, Note>>({});
	/** Goes up whenever rows get new verdicts, so that lists and counts follow. */
	tick = $state(0);
	loading = $state(true);
	testing = $state(false);
	explained = $state(0); // the share of the exceptions that has been looked into, 0 to 1
	error = $state('');
	// what the page shows
	filter = $state<Filter>({ ...NOFILTER });
	open = $state(''); // the law that is unfolded
	word = $state(''); // the word that is unfolded
	draft = $state<Draft | null>(null);
	view = $state<'laws' | 'words' | 'changes' | 'odd' | 'extra'>('words');

	lab: Lab | null = null;
	private words = new Map<string, Word[]>();
	private job = 0;
	/** What the list has one line for: every word, or every old word with the word that fits it best. */
	lines = $derived.by<Row[]>(() => {
		void this.tick;
		if (!this.source.once) return this.rows;
		const best = new Map<string, { row: Row; cost: number }>();
		for (const row of this.rows) {
			const set = setOf(row.word.head), cost = rank(row.r, this.kind(row)), was = best.get(set);
			if (!was || cost < was.cost) best.set(set, { row, cost });
		}
		return [...best.values()].map((x) => x.row);
	});
	/** The lines that count. Sets that are not in Jambu yet are only shown. */
	counted = $derived(this.lines.filter((r) => !r.word.head.fresh));
	slots: Slots | null = null;

	constructor(source: LabSource) {
		this.source = source;
		this.fam = family(new Inventory(source));
	}

	get info() {
		return this.source.languages.find((l) => l.id === this.lang);
	}
	get inv() {
		return this.fam.inv;
	}

	/** What is being typed just now, by place. */
	typing: Record<string, unknown> = {};
	private kept: Record<string, unknown> = {};
	snapshot(): Snapshot {
		const { lang, view, filter, open, word, draft, typing } = this;
		return JSON.parse(JSON.stringify({ lang, view, filter, open, word, draft, typing }));
	}
	private gone = false;
	/** The page is left: no more work. */
	stop() {
		this.gone = true;
		this.job++;
		this.stopTrial();
	}
	/** The page shows another family now; what was being typed waits here. */
	rest() {
		this.stopTrial();
		this.kept = { ...this.kept, ...JSON.parse(JSON.stringify(this.typing)) };
	}
	/** What was being typed at a place before; given once. */
	typed<T>(place: string): T | undefined {
		const x = this.kept[place];
		delete this.kept[place];
		return x as T | undefined;
	}

	async start(lang: string, before?: Partial<Snapshot>) {
		try {
			this.lang = lang;
			if (before) {
				this.kept = before.typing ?? {};
				this.view = before.view ?? 'words';
				this.open = before.open ?? '';
				this.draft = before.draft ?? null;
			}
			const [text, words] = await Promise.all([this.source.laws(), this.source.words(lang)]);
			this.words.set(lang, words);
			this.file = this.original = parseFile(text, this.fam, this.source.languages);
			if (this.isOdd(this.open)) this.view = 'odd';
			// changes from earlier visits may come later than the words
			this.source.saved().then((saved) => {
				const laws = saved.laws.filter((c) => !this.arrived(c));
				if (!laws.length && !Object.keys(saved.notes).length) return;
				this.notes = { ...saved.notes, ...this.notes };
				if (!laws.length) { this.tick++; return; }
				this.changes = { ...Object.fromEntries(laws.map((c) => [c.id, c])), ...this.changes };
				this.file = patch(this.original, Object.values(this.changes), this.fam);
				return this.test();
			}).catch((e) => (this.error = 'What was kept earlier could not be read: ' + (e?.message ?? e)));
			await this.show(lang, before);
		} catch (e) {
			this.error = 'The laws and words could not be loaded. Reload the page to try again.';
			this.loading = false;
			console.error(e);
		}
	}

	async show(lang: string, before?: Partial<Snapshot>) {
		this.lang = lang;
		this.stopTrial();
		if (!this.words.has(lang)) {
			this.loading = true;
			this.rows = [];
			const words = await this.source.words(lang);
			this.words.set(lang, words);
			if (this.lang !== lang) return;
		}
		this.rows = [];
		this.filter = { ...NOFILTER, q: this.filter.q, field: this.filter.field, ...before?.filter };
		this.word = before?.word ?? '';
		await this.test();
		this.loading = false;
	}
	async wordsOf(lang: string): Promise<Word[]> {
		let w = this.words.get(lang);
		if (!w) this.words.set(lang, (w = await this.source.words(lang)));
		return w;
	}
	labOf(lang: string): Lab {
		const info = this.source.languages.find((l) => l.id === lang)!;
		return new Lab(info.make(info.id, info.name, this.fam), lawsOf(this.file, lang));
	}

	/** Works in slices of a few milliseconds; false if a newer job has taken over. */
	private async sweep(n: number, mine: () => boolean, work: (i: number) => void): Promise<boolean> {
		let until = performance.now() + 14;
		for (let i = 0; i < n; i++) {
			work(i);
			if (performance.now() > until) {
				await pause();
				if (!mine()) return false;
				until = performance.now() + 14;
			}
		}
		return mine();
	}

	/** Runs the laws on every word, then looks into the exceptions. */
	async test() {
		if (this.gone) return;
		const job = ++this.job;
		const mine = () => job === this.job;
		const info = this.info!;
		const laws = lawsOf(this.file, this.lang), odd = oddOf(this.file, this.lang);
		const lab = new Lab(info.make(info.id, info.name, this.fam), laws);
		const words = this.words.get(this.lang)!;
		const rows: Row[] = new Array(words.length);
		this.testing = true;
		const old = new Map(this.rows.map((r) => [r.word, r]));
		const done = await this.sweep(words.length, mine, (i) => {
			const r = lab.test(words[i]);
			rows[i] = { word: words[i], r, forms: lab.forms(words[i], r), v: null };
		});
		if (!done) return;
		this.laws = laws;
		this.odd = odd;
		this.lab = lab;
		this.slots = slots(laws, odd, this.file.laws);
		// until a word has been looked into again, its old verdict stands if nothing about it changed
		for (const row of rows) {
			const was = old.get(row.word);
			if (was && !row.r.ok && was.v && equal(was.r.out, row.r.out)) row.v = was.v;
		}
		this.rows = rows;
		this.testing = false;
		this.explained = 0;
		this.tick++;
		const open = rows.filter((x) => !x.r.ok);
		const fresh = open.filter((x) => !x.v).length; // the ones that have changed come first
		open.sort((a, b) => +!!a.v - +!!b.v);
		let last = performance.now();
		// under the laws as they come, the accounts have been worked out beforehand
		const known = !Object.keys(this.changes).length ? await this.source.reasons?.(this.lang).catch(() => null) : null;
		if (!mine()) return;
		if (known?.length === rows.length) {
			const at = new Map(rows.map((r, i) => [r, i]));
			await this.sweep(open.length, mine, (i) => this.recall(open[i], known[at.get(open[i])!]));
		} else await this.sweep(open.length, mine, (i) => {
			this.look(open[i], true);
			if (i === fresh - 1 || performance.now() - last > 1200) {
				last = performance.now();
				this.explained = i / open.length;
				this.tick++;
			}
		});
		if (!mine()) return;
		this.explained = 1;
		this.tick++;
	}

	private seen = new WeakSet<Row>();
	private recall(row: Row, text: string) {
		const v = unpackVerdict(text, this.lab!, this.slots!, row.word, row.r);
		if (!v) return this.look(row, true);
		this.seen.add(row);
		row.v = v;
	}
	/** The account of an exception, worked out when it is first asked for. */
	look(row: Row, again = false): Verdict | null {
		if (row.r.ok) return null;
		if (this.seen.has(row) || (row.v && !again)) return row.v;
		this.seen.add(row);
		return (row.v = account(this.lab!, this.slots!, row.word, row.r));
	}

	// ---- trying a law before it is kept --------------------------------------------------------

	private trial = 0;
	private bench: { key: string; forms: Map<string, number[]>; rest: Law[]; old: Law | null } | null = null;
	stopTrial() {
		this.trial++;
	}
	/** Every form as it stands just before the place of a law, so that a new wording can be tried at once. */
	private async before(after: string | null, old: string | null, mine: () => boolean) {
		const k = after !== null ? this.laws.findIndex((l) => l.id === after) + 1 : old ? this.laws.findIndex((l) => l.id === old) : this.laws.length;
		const was = after === null && old ? this.laws[k] : null;
		const key = [this.lang, this.job, k, old].join(' ');
		if (this.bench?.key === key) return this.bench;
		const first = this.laws.slice(0, k).filter((l) => l.id !== old);
		const rest = this.laws.slice(was ? k + 1 : k).filter((l) => l.id !== old);
		const forms = new Map<string, number[]>();
		const lab = this.lab!;
		const ok = await this.sweep(this.rows.length, mine, (i) => {
			for (const r of lab.readings(this.rows[i].word)) if (!forms.has(r.basis.form)) forms.set(r.basis.form, run(first, this.inv.cut(r.basis.form), this.fam));
		});
		if (!ok) return null;
		return (this.bench = { key, forms, rest, old: was });
	}

	/** What a wording would do to the words, compared with the laws as they stand. `after` null: in its old place. */
	async effect(law: Law, after: string | null, old: string | null, tell: (e: Effect) => void) {
		const job = ++this.trial;
		const mine = () => job === this.trial;
		const bench = await this.before(after, old, mine);
		if (!bench) return;
		const lab = this.lab!;
		const moved = after !== null && old !== null; // then the old law has to be taken out as well
		const outs = new Map<string, number[] | null>(); // null: nothing new
		const outcome = (form: string) => {
			let o = outs.get(form);
			if (o === undefined) {
				const cur = bench.forms.get(form)!;
				const x = law.off ? cur : applyLaw(law, cur, this.fam);
				const y = bench.old && !bench.old.off ? applyLaw(bench.old, cur, this.fam) : cur;
				o = !moved && equal(x, y) ? null : lab.lang.fold(run(bench.rest, x, this.fam));
				if (o && equal(o, lab.outcome(form).out)) o = null;
				outs.set(form, o);
			}
			return o;
		};
		const e: Effect = { gained: [], lost: [], done: false, touched: 0 };
		const units = this.units();
		let last = performance.now();
		const ok = await this.sweep(units.length, mine, (i) => {
			let good: Moved | null = null, near: Moved | null = null, touched = false;
			for (const row of units[i]) for (const reading of lab.readings(row.word)) {
				const o = outcome(reading.basis.form);
				if (o) touched = true;
				const out = o ?? lab.outcome(reading.basis.form).out;
				if (reading === row.r.reading && (!near || (row.r.ok && !near.row.r.ok))) near = { row, out, reading };
				if (!good && fits(out, reading.target, this.inv)) good = { row, out, reading };
			}
			if (touched) {
				e.touched++;
				if (!!good !== units[i].some((r) => r.r.ok)) (good ? e.gained : e.lost).push(good ?? near!);
			}
			if (performance.now() - last > 250) { last = performance.now(); tell({ ...e }); }
		});
		if (ok) tell({ ...e, done: true });
	}

	/** How many words would be regular with this law at each place in the order. */
	async places(law: Law, old: string | null, tell: (at: Place[], done: boolean) => void) {
		const job = ++this.trial;
		const mine = () => job === this.trial;
		const lab = this.lab!;
		const set = this.laws.filter((l) => l.id !== old);
		const base = new Map<string, number[]>(); // outcomes without the law
		const cur = new Map<string, number[]>();
		const users = new Map<string, Row[][]>();
		const without = new Set<Row[]>();
		const good = (unit: Row[], out: (form: string) => number[]) => unit.some((row) => lab.readings(row.word).some((r) => fits(out(r.basis.form), r.target, this.inv)));
		const units = this.units();
		if (!(await this.sweep(units.length, mine, (i) => {
			const unit = units[i];
			for (const row of unit) for (const r of lab.readings(row.word)) {
				const f = r.basis.form;
				if (!cur.has(f)) {
					cur.set(f, this.inv.cut(f));
					base.set(f, old ? lab.lang.fold(run(set, this.inv.cut(f), this.fam)) : lab.outcome(f).out);
				}
				const u = users.get(f);
				if (!u) users.set(f, [unit]);
				else if (u[u.length - 1] !== unit) u.push(unit);
			}
			if (good(unit, (f) => base.get(f)!)) without.add(unit);
		}))) return;
		const forms = [...cur.keys()];
		const out: Place[] = [];
		for (let k = 0; k <= set.length; k++) {
			const rest = set.slice(k);
			const here = new Map<string, number[]>();
			if (!(await this.sweep(forms.length, mine, (i) => {
				const f = forms[i], c = cur.get(f)!;
				const x = applyLaw(law, c, this.fam);
				if (x !== c) {
					const o = lab.lang.fold(run(rest, x, this.fam));
					if (!equal(o, base.get(f)!)) here.set(f, o);
				}
				if (k < set.length && !set[k].off) cur.set(f, applyLaw(set[k], c, this.fam));
			}))) return;
			let ok = without.size;
			const seen = new Set<Row[]>();
			for (const f of here.keys()) for (const unit of users.get(f)!) {
				if (seen.has(unit)) continue;
				seen.add(unit);
				ok += +good(unit, (g) => here.get(g) ?? base.get(g)!) - +without.has(unit);
			}
			out.push({ after: k ? set[k - 1].id : '', name: k ? set[k - 1].name : '', ok });
			tell([...out], k === set.length);
		}
	}

	parse(text: string, head: Partial<Law>): Law {
		return parseLaw(text, head, this.fam);
	}

	// ---- keeping changes -----------------------------------------------------------------------

	private async keep(id: string, change: LawChange | null) {
		const next = { ...this.changes };
		if (change) next[id] = change;
		else delete next[id];
		this.changes = next;
		this.file = patch(this.original, Object.values(next), this.fam);
		const saved = this.source.saveLaw(id, change).catch((e) => (this.error = 'This change is only in this window; it could not be saved. ' + (e?.message ?? e)));
		await this.test();
		await saved;
	}
	private list(odd: boolean, file = this.file) {
		return odd ? file.odd : file.laws;
	}
	/** Keeps a law: in place of the one with the same id, or after another (`after`, '' for the first place). */
	put(law: Law, after: string | null = null) {
		const odd = law.kind !== undefined;
		const was = this.list(odd, this.original).find((l) => l.id === law.id);
		const at = after ?? this.changes[law.id]?.after ?? null;
		if (was && at === null && writeLaw(was) === writeLaw(law)) return this.keep(law.id, null);
		return this.keep(law.id, { id: law.id, text: writeLaw(law), after: at, odd, gone: false, date: today() });
	}
	remove(law: Law) {
		const odd = law.kind !== undefined;
		const was = this.list(odd, this.original).some((l) => l.id === law.id);
		return this.keep(law.id, was ? { id: law.id, text: writeLaw(law), after: null, odd, gone: true, date: today() } : null);
	}
	/** One step earlier or later among the laws of this language. */
	move(law: Law, by: -1 | 1) {
		const k = this.laws.findIndex((l) => l.id === law.id);
		const other = this.laws[k + by];
		if (!other) return;
		const rest = this.file.laws.filter((l) => l.id !== law.id);
		const at = rest.findIndex((l) => l.id === other.id) + (by > 0 ? 1 : 0);
		return this.put(law, at ? rest[at - 1].id : '');
	}
	reset(id: string) {
		return this.keep(id, null);
	}
	private isOdd(id: string) {
		return this.original.odd.some((l) => l.id === id);
	}
	/** Somebody has taken this change into the file. */
	private arrived(c: LawChange) {
		const list = this.list(c.odd, this.original), k = list.findIndex((l) => l.id === c.id);
		if (c.gone) return k < 0;
		return k >= 0 && writeLaw(list[k]) === c.text && (c.after === null || c.after === (list[k - 1]?.id ?? ''));
	}
	/** Everything that the reader has changed, to take along. */
	mine() {
		return changesAsText(Object.values(this.changes), this.notes, this.original);
	}
	/** Back to the laws and reasons of the data. */
	async drop() {
		const { changes, notes } = this;
		this.changes = {};
		this.notes = {};
		this.file = this.original;
		try {
			for (const id of Object.keys(changes)) await this.source.saveLaw(id, null);
			for (const id of Object.keys(notes)) await this.source.saveNote(id, null);
		} catch (e) {
			this.error = 'Not everything could be removed. ' + ((e as Error)?.message ?? e);
		}
		await this.test();
	}
	changed(id: string): '' | 'new' | 'changed' {
		const c = this.changes[id];
		if (!c) return '';
		return this.list(c.odd, this.original).some((l) => l.id === id) ? 'changed' : 'new';
	}
	freeId(name: string) {
		const base = name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'law';
		const taken = new Set([...this.file.laws, ...this.file.odd, ...this.original.laws, ...this.original.odd].map((l) => l.id));
		let id = base;
		for (let n = 2; taken.has(id); n++) id = base + '-' + n;
		return id;
	}

	// ---- reasons -------------------------------------------------------------------------------

	async note(form: string, note: Note | null) {
		const next = { ...this.notes };
		if (note) next[form] = note;
		else delete next[form];
		this.notes = next;
		this.tick++;
		try {
			await this.source.saveNote(form, note);
		} catch (e) {
			this.error = 'This reason is only in this window; it could not be saved. ' + ((e as Error)?.message ?? e);
		}
	}
	/** What somebody has written about an exception: here, or in the data. */
	noteOf(row: Row): Note | undefined {
		return this.notes[row.word.id] ?? row.word.given;
	}
	/** regular; known: somebody gave a reason or the lab found one; open: nothing explains it; '' not looked into yet */
	status(row: Row): Status {
		if (row.r.ok) return 'regular';
		if (this.noteOf(row)?.kind) return 'known';
		if (!row.v) return '';
		return row.v.kind ? 'known' : 'open';
	}
	kind(row: Row): string {
		return row.r.ok ? '' : this.noteOf(row)?.kind || row.v?.kind || '';
	}
	/** What counts as one: a word, or all words of an old word together. */
	private units(): Row[][] {
		if (!this.source.once) return this.counted.map((r) => [r]);
		const by = new Map<string, Row[]>();
		for (const row of this.rows) {
			if (row.word.head.fresh) continue;
			const set = setOf(row.word.head), same = by.get(set);
			if (same) same.push(row);
			else by.set(set, [row]);
		}
		return [...by.values()];
	}
	/** The other words of the same old word, the nearest first. */
	besides(row: Row): Row[] {
		const set = setOf(row.word.head);
		return this.rows.filter((r) => setOf(r.word.head) === set && r !== row).sort((a, b) => rank(a.r, this.kind(a)) - rank(b.r, this.kind(b)));
	}

	/** How many words each law changes, and how many do not follow it. */
	counts(): Map<string, Counts> {
		const by = new Map<string, Counts>();
		const at = (id: string) => { let c = by.get(id); if (!c) by.set(id, (c = { changes: 0, breaks: 0, against: 0 })); return c; };
		for (const row of this.counted) {
			for (const k of new Set(row.forms.flatMap((f) => f.fired))) at(this.laws[k].id).changes++;
			for (const d of row.v?.why.devs ?? []) {
				at(d.law.id).breaks++;
				if (d.named) at(d.named.id).breaks++;
			}
		}
		return by;
	}
	/** For every recurring exception: the regular words in which it could have happened and did not. */
	against = $state.raw<Map<string, number>>(new Map());
	private tallied = -1;
	async countAgainst() {
		const job = this.job;
		if (this.tallied === job || !this.slots) return;
		this.tallied = job;
		const s = this.slots, n = new Map<string, number>();
		const by = new Map<string, number>(); // the same old form counts once for each of its words
		for (const row of this.counted) if (row.r.ok) by.set(row.r.reading.basis.form, (by.get(row.r.reading.basis.form) ?? 0) + 1);
		const forms = [...by];
		const add = (law: Law, k: number) => n.set(law.id, (n.get(law.id) ?? 0) + k);
		const ok = await this.sweep(forms.length, () => job === this.job, (i) => {
			let cur = this.inv.cut(forms[i][0]);
			for (let k = 0; k < s.laws.length; k++) {
				const next = s.laws[k].off ? cur : applyLaw(s.laws[k], cur, this.fam);
				for (const law of s.before[k]) if (applyLaw(law, cur, this.fam) !== cur) add(law, forms[i][1]);
				for (const law of s.instead[k]) { const x = applyLaw(law, cur, this.fam); if (x !== cur && !equal(x, next)) add(law, forms[i][1]); }
				for (const law of s.after[k]) if (applyLaw(law, next, this.fam) !== next) add(law, forms[i][1]);
				const named = s.kept[k];
				if (named && next !== cur) add(named, forms[i][1]);
				cur = next;
			}
		});
		if (ok) this.against = n;
		else this.tallied = -1;
	}

	/** The words that the filter lets through. */
	shown(filter: Filter): Row[] {
		const { status, law, how, kind, change, q, field, fresh } = filter;
		const want = loose(q.trim());
		const inMeaning = wordStart(want);
		const k = law ? this.laws.findIndex((l) => l.id === law) : -1;
		const others = new Map<string, string>(); // the other words from an old word lead to its line too
		if (want && this.source.once) for (const { word } of this.rows) others.set(setOf(word.head), (others.get(setOf(word.head)) ?? '') + ' ; ' + loose(newWord(word)));
		const rows = this.lines.filter((row) => {
			// the sets that are only proposed stay apart, except for somebody who searches
			if (fresh ? !row.word.head.fresh : row.word.head.fresh && !want) return false;
			if (status && this.status(row) !== status) return false;
			if (law && how === 'changes' && !row.forms.some((f) => f.fired.includes(k))) return false;
			if (law && how !== 'changes' && !row.v?.why.devs.some((d) => d.law.id === law || d.named?.id === law)) return false;
			if (kind && !this.kind(row).split('+').includes(kind)) return false;
			if (change && !row.v?.why.rest.some((d) => changeName(d, this.inv) === change)) return false;
			if (!want) return true;
			const w = row.word;
			const has = (s: string) => loose(s).includes(want);
			if ((field === 'any' || field === 'old') && (has(w.head.form) || has(headword(w.head)))) return true;
			if ((field === 'any' || field === 'word') && (has(newWord(w)) || others.get(setOf(w.head))?.includes(want))) return true;
			return (field === 'any' || field === 'meaning') && inMeaning.test(loose(w.gloss + ' ; ' + w.head.gloss));
		});
		if (!want) return rows;
		// the word itself or its meaning first, then what begins with it, then the rest in the order of the dictionary
		const near = (s: string) => { const x = loose(s); return x === want || x === want + 'a' ? 0 : x.startsWith(want) ? 1 : 2; };
		const means = (s: string) => (loose(s).split(/[;,]/).some((x) => x.replace(/\(.*?\)/g, '').replace(/^\s*(to|a|the) /, '').trim() === want) ? 0 : 2);
		const first = ({ word: w }: Row) => Math.min(
			field === 'word' || field === 'meaning' ? 2 : Math.min(near(w.head.form), near(headword(w.head).replace(/^\*|-$/g, ''))), field === 'old' || field === 'meaning' ? 2 : near(newWord(w)),
			field === 'any' || field === 'meaning' ? Math.min(means(w.head.gloss), means(w.gloss)) : 2
		) + (w.head.fresh ? 3 : 0);
		const order = new Map(rows.map((row, i) => [row, first(row) * 1e6 + i]));
		return rows.sort((a, b) => order.get(a)! - order.get(b)!);
	}

	/** The changes that nothing explains, the most frequent first. */
	openChanges(): Change[] {
		const by = new Map<string, Change>();
		for (const row of this.counted) {
			if (this.status(row) !== 'open') continue;
			for (const d of row.v!.why.rest) {
				const name = changeName(d, this.inv);
				let c = by.get(name);
				if (!c) by.set(name, (c = { name, from: d.from, to: d.to, rows: [] }));
				if (c.rows[c.rows.length - 1] !== row) c.rows.push(row);
			}
		}
		return [...by.values()].sort((a, b) => b.rows.length - a.rows.length);
	}

	/** Where a change happens, and in how many regular words the sound stays in the same surroundings: by kind of sound, then sound by sound. */
	surroundings(change: Change): { kinds: Around[]; sounds: Around[] } {
		const inv = this.inv;
		const { from } = change;
		const name = (id: number) => (id ? inv.names[id & ID] : '#');
		const kind = (id: number) => (id ? (inv.feats[id & ID].v ? 'V' : 'C') : '#');
		const count = (say: (id: number) => string) => {
			const by = new Map<string, Around>();
			for (const row of change.rows) for (const d of row.v!.why.rest) if (changeName(d, inv) === change.name) {
				const l = say(d.l), r = say(d.r);
				const at = by.get(l + ' ' + r);
				if (at) at.n++;
				else by.set(l + ' ' + r, { l, r, n: 1, kept: 0 });
			}
			for (const row of this.counted) if (row.r.ok) {
				const o = row.r.out;
				for (let i = 0; i + from.length <= o.length; i++) {
					if (!from.every((x, k) => (o[i + k] & ID) === x)) continue;
					const at = by.get(say(i ? o[i - 1] : 0) + ' ' + say(i + from.length < o.length ? o[i + from.length] : 0));
					if (at) at.kept++;
				}
			}
			return [...by.values()].sort((a, b) => b.n - a.n || a.kept - b.kept);
		};
		return { kinds: count(kind), sounds: count(name) };
	}

	/** Which sounds of the attested word differ from the expected one, for marking them. */
	marked(out: number[], target: number[]): { text: string; odd: boolean }[] {
		const inv = this.inv;
		const spell = (w: number[]) => inv.spell(w);
		const bits: { text: string; odd: boolean }[] = [];
		let i = 0;
		for (const d of diffs(out, target)) {
			// find where this difference stands in the attested word
			let at = i;
			for (; at + d.to.length <= target.length; at++) {
				const left = at ? target[at - 1] & ID : 0, right = at + d.to.length < target.length ? target[at + d.to.length] & ID : 0;
				if (left === d.l && right === d.r && d.to.every((x, k) => (target[at + k] & ID) === x)) break;
			}
			if (at > i) bits.push({ text: spell(target.slice(i, at)), odd: false });
			bits.push({ text: spell(target.slice(at, at + d.to.length)), odd: true });
			i = at + d.to.length;
		}
		if (i < target.length) bits.push({ text: spell(target.slice(i)), odd: false });
		return bits;
	}
}

export const today = () => new Date().toISOString().slice(0, 10);
