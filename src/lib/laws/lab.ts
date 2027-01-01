// Running the laws of one language over all its words, and saying what is wrong with the rest.

import type { Law } from './laws.ts';
import { applyLaw } from './laws.ts';
import { distance } from './explain.ts';
import type { Built, Language, Reading, Word } from './language.ts';
import { ID, type Inventory } from './segments.ts';

export type Result = {
	reading: Reading;
	out: number[]; // what the laws give
	ok: boolean;
	open: boolean; // it fits only because the old form has an unknown vowel, V
	fired: number[]; // the laws that changed something, by position
};
type Run = { out: number[]; fired: number[] };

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
		const readings = this.readings(w);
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
		const both = r.reading.verb ? this.readings(w).filter((x) => x.verb) : [];
		return both.length < 2 ? [r] : both.map((x) => (x === r.reading ? r : this.result(x)));
	}
	/** The suffix with which the word would be regular, if there is one. */
	suffixed(w: Word): Reading | null {
		return (w.old ? [] : this.lang.others(w)).find((r) => equal(this.outcome(r.basis.form).out, r.target)) ?? null;
	}
	/** What the build or the spelling of a word says about why it does not come out right. */
	because(w: Word, r: Result): Built | null {
		return this.lang.because(w, r.out, r.reading.target, (form) => this.outcome(form).out);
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
