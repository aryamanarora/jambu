// Running the laws of one language over all its words, and saying what is wrong with the rest.

import type { Law } from './laws.ts';
import { applyLaw } from './laws.ts';
import { distance } from './explain.ts';
import type { Also, Built, Language, Reading, Word } from './language.ts';
import { ID, type Inventory } from './segments.ts';
import { fromMiddle } from './spellings.ts';

export type Result = {
	reading: Reading;
	out: number[]; // what the laws give
	ok: boolean;
	open: boolean; // it fits only because the old form has an unknown vowel, V
	fired: number[]; // the laws that changed something, by position
};
type Run = { out: number[]; fired: number[] };
/** Another form of an old word that the data has, what comes out of it for a word, and by how much that is off. */
export type Variant = { also: Also; r: Result; off: number };

export const equal = (a: number[], b: number[]) => {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if ((a[i] & ID) !== (b[i] & ID)) return false;
	return true;
};
/** The same word, where V, the vowel nobody knows yet, stands for any vowel. */
export const fits = (a: number[], b: number[], inv: Inventory) => {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		const x = a[i] & ID, y = b[i] & ID;
		if (x !== y && !(inv.names[x] === 'V' && inv.feats[y].v)) return false;
	}
	return true;
};

/** One set of laws at work. Forms that come up twice are run once. */
export class Lab {
	lang: Language;
	laws: Law[];
	private runs = new Map<string, Run>();
	private read = new Map<Word, Reading[]>();
	private more = new Map<Word, Variant[]>();
	constructor(lang: Language, laws: Law[]) {
		this.lang = lang;
		this.laws = laws;
		lang.use(laws);
	}
	outcome(form: string): Run {
		let r = this.runs.get(form);
		if (!r) {
			const { fam } = this.lang;
			let cur = fam.inv.cut(form);
			const fired: number[] = [];
			for (let k = 0; k < this.laws.length; k++) {
				if (this.laws[k].off) continue;
				const next = applyLaw(this.laws[k], cur, fam);
				if (next !== cur) fired.push(k);
				cur = next;
			}
			r = { out: this.lang.fold(cur), fired };
			this.runs.set(form, r);
		}
		return r;
	}
	readings(w: Word): Reading[] {
		let r = this.read.get(w);
		if (!r) this.read.set(w, (r = w.old ? [this.lang.named(w)] : this.lang.readings(w)));
		return r;
	}
	private guess(form: string) {
		return form.includes('V');
	}
	private result(reading: Reading): Result {
		const r = this.outcome(reading.basis.form);
		return { reading, ...r, ok: equal(r.out, reading.target), open: false };
	}
	/** The outcome that fits, or else the nearest one: for a verb that of the 3rd person. */
	test(w: Word): Result {
		return this.best(this.readings(w));
	}
	private best(readings: Reading[]): Result {
		for (const reading of readings) {
			const r = this.result(reading);
			if (r.ok) return r;
		}
		if (this.guess(readings[0].basis.form)) for (const reading of readings) {
			const r = this.outcome(reading.basis.form);
			if (fits(r.out, reading.target, this.lang.fam.inv)) return { reading, ...r, ok: true, open: true };
		}
		let best: Result | null = null;
		let least = Infinity;
		for (const reading of readings) {
			if (reading.beside) continue;
			const r = this.result(reading);
			const d = distance(r.out, reading.target) + (reading.basis.label ? this.lang.apart : 0) + (reading.verb && !reading.sure ? 0.3 : 0);
			if (d < least) { least = d; best = r; }
		}
		return best!;
	}
	/** A verb in the 3rd person and beside it in the infinitive, where it has been tested in both; any other word as it came out. */
	forms(w: Word, r: Result): Result[] {
		if (!r.reading.verb) return [r];
		const verbs = this.readings(w).filter((x) => x.verb), infinitive = verbs.find((x) => x.beside);
		if (!infinitive) return [r];
		return r.reading === infinitive ? [this.best(verbs.filter((x) => !x.beside)), r] : [r, this.result(infinitive)];
	}
	/** The suffix with which the word would be regular, if there is one. */
	suffixed(w: Word): Reading | null {
		return (w.old ? [] : this.lang.others(w)).find((r) => equal(this.outcome(r.basis.form).out, r.target)) ?? null;
	}
	/** The other ways to read a word that come nearly as close to it as the best one, by their places in the list, and the headword itself. */
	ways(w: Word, r: Result): number[] {
		const least = distance(r.out, r.reading.target) + 1, off = new Map<number, number>();
		this.readings(w).forEach((x, i) => {
			if (x === r.reading) return;
			const d = distance(this.outcome(x.basis.form).out, x.target);
			if (d <= least) off.set(i, d);
		});
		const near = [...off.keys()].sort((a, b) => off.get(a)! - off.get(b)!).slice(0, 3);
		return near.includes(0) || r.reading === this.readings(w)[0] ? near : [...near, 0];
	}
	/** What comes of the other forms of its old word that the data has, the nearest first. */
	variants(w: Word): Variant[] {
		let all = this.more.get(w);
		if (!all) {
			all = [];
			const seen = new Set([w.head.form]);
			for (const also of (!w.old && w.head.also) || []) {
				const form = also.from ? fromMiddle(also.form) : also.form;
				if (seen.has(form) || (also.from && this.lang.middle)) continue;
				seen.add(form);
				const r = this.best(this.lang.readings({ ...w, head: { ...w.head, form } }));
				all.push({ also, r, off: r.ok ? 0 : distance(r.out, r.reading.target) });
			}
			this.more.set(w, all.sort((a, b) => a.off - b.off));
		}
		return all;
	}
	/** The one from which the word is regular. */
	older(w: Word): { also: Also; reading: Reading } | null {
		const [first] = this.variants(w);
		return first?.r.ok ? { also: first.also, reading: first.r.reading } : null;
	}
	/** What the build or the spelling of a word says about why it does not come out right. */
	because(w: Word, r: Result, outcome = (form: string) => this.outcome(form).out): Built | null {
		return this.lang.because(w, outcome(r.reading.basis.form), r.reading.target, outcome);
	}
	/** Each step of a word: the law and the form after it. */
	steps(form: string): { law: Law | null; form: number[] }[] {
		const { fam } = this.lang;
		let cur = fam.inv.cut(form);
		const out: { law: Law | null; form: number[] }[] = [{ law: null, form: cur }];
		for (const law of this.laws) {
			if (law.off) continue;
			const next = applyLaw(law, cur, fam);
			if (next !== cur) out.push({ law, form: next });
			cur = next;
		}
		return out;
	}
}

const pause = () => new Promise<void>((go) => setTimeout(go));
/** Work on many words in slices of a few milliseconds, so that the page stays smooth; false if something else has become more urgent. */
export async function sweep(n: number, mine: () => boolean, work: (i: number) => void): Promise<boolean> {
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

/** Adds to the old words how Pali and Prakrit have them, first where those do not follow the laws, because a later word can continue that. */
export function addOlder(found: [Lab, Word[]][]) {
	const middle = found.filter(([lab]) => lab.lang.middle);
	for (const ok of [false, true])
		for (const [lab, words] of middle)
			for (const w of words) if (!w.given && lab.test(w).ok === ok) (w.head.also ??= []).push({ form: w.form, from: lab.lang.name });
}
