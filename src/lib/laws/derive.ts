// One old word in several languages at once: a table of laws against languages, in which languages
// share a cell as long as they share their history.

import { Lab, type Result } from './lab.ts';
import type { Head, Word } from './language.ts';
import type { Law } from './laws.ts';
import { ID, type Inventory } from './segments.ts';
import { rank } from './verdict.ts';

export type Found = { word: Word; r: Result };
/** One form of the old word (with or without a suffix) in one language, and the words that go back to it. */
export type Column = { lang: string; name: string; form: string; label: string; words: Found[]; out: number[]; steps: Map<Law, number[]>; lab: Lab };
export type Cell = { from: number; span: number; form: number[]; changed: boolean };
export type Line = { law: Law | null; cells: Cell[] };

const key = (w: number[]) => w.join(' ');

/** The columns of one language, the one with the most regular words first. */
export function columnsOf(lab: Lab, words: Word[]): Column[] {
	const by = new Map<string, Column>();
	for (const word of words) {
		const r = lab.test(word);
		const { basis } = r.reading;
		let c = by.get(basis.form);
		if (!c) {
			const steps = new Map<Law, number[]>();
			for (const s of lab.steps(basis.form)) if (s.law) steps.set(s.law, s.form);
			by.set(basis.form, (c = { lang: lab.lang.id, name: lab.lang.name, form: basis.form, label: basis.label, words: [], out: r.out, steps, lab }));
		}
		c.words.push({ word, r });
	}
	const good = (c: Column) => c.words.filter((x) => x.r.ok).length;
	const at = (x: Found) => rank(x.r, x.word.given?.kind ?? '');
	for (const c of by.values()) c.words.sort((a, b) => at(a) - at(b));
	return [...by.values()].sort((a, b) => good(b) - good(a) || a.label.length - b.label.length || b.words.length - a.words.length);
}

/** The rows of the table: the old form, then every law that changes it in at least one language. */
export function linesOf(cols: Column[], order: Law[], inv: Inventory): Line[] {
	const now = cols.map((c) => inv.cut(c.form));
	const past = now.map(key); // what has happened so far
	const cells = (changed: boolean[]): Cell[] => {
		const out: Cell[] = [];
		cols.forEach((_, i) => {
			const last = out[out.length - 1];
			if (last && past[i] === past[i - 1] && changed[i] === changed[i - 1]) last.span++;
			else out.push({ from: i, span: 1, form: now[i], changed: changed[i] });
		});
		return out;
	};
	const lines: Line[] = [{ law: null, cells: cells(cols.map(() => true)) }];
	for (const law of order) {
		const changed = cols.map((c, i) => {
			const next = c.steps.get(law);
			if (!next) return false;
			now[i] = next;
			past[i] += '|' + law.id + ':' + key(next.map((x) => x & ID));
			return true;
		});
		if (changed.includes(true)) lines.push({ law, cells: cells(changed) });
	}
	return lines;
}
export type { Head };
