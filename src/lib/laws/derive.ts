// One old word in several languages at once: a table of laws against languages, in which languages
// share a cell as long as they share their history.

import { distance, slots } from './explain.ts';
import { Lab, type Result } from './lab.ts';
import { newWord, starred, type Also, type Head, type Word } from './language.ts';
import { lawsOf, oddOf, type Law, type LawFile } from './laws.ts';
import { ID, type Inventory } from './segments.ts';
import { account, kindNames, rank, reasons, type Verdict } from './verdict.ts';

/** A word and what came of it; `forms`: for a verb the 3rd person and the infinitive beside it, otherwise the same again. */
export type Found = { word: Word; r: Result; forms: Result[] };
/** An old form and what the laws make of it. */
export type Way = { form: string; label: string; out: number[]; steps: Map<Law, number[]> };
/**
 * One form of the old word (with or without a suffix) in one language, and the words that go back to it; for
 * verbs also the old noun that their infinitives go back to. Where only roots are compared, one outcome of the root.
 * `also`: the other form of the old word that these words go back to (columnsByForm).
 */
export type Column = Way & { lang: string; name: string; words: Found[]; beside?: Way; lab: Lab; also?: Also };
export type Cell = { from: number; span: number; form: number[]; changed: boolean };
export type Line = { law: Law | null; cells: Cell[] };

const key = (w: number[]) => w.join(' ');
/** Lines instead of a column for each language: where only roots are compared they start from different vowels, and more than `most` do not fit side by side. */
export const inLines = (head: Head, langs: number, most = 12) => head.root !== undefined || langs > most;

/** The columns of one language, the one with the most regular words first. */
export function columnsOf(lab: Lab, words: Word[]): Column[] {
	const by = new Map<string, Column>();
	const way = ({ reading: { basis }, out }: Result): Way => {
		const steps = new Map<Law, number[]>();
		for (const s of lab.steps(basis.form)) if (s.law) steps.set(s.law, s.form);
		return { ...basis, out, steps };
	};
	for (const word of words) {
		const r = lab.test(word), forms = lab.forms(word, r);
		const [first, beside] = forms;
		const same = lab.lang.roots ? key(first.out) : first.reading.basis.form;
		let c = by.get(same);
		if (!c) by.set(same, (c = { lang: lab.lang.id, name: lab.lang.name, ...way(first), words: [], lab }));
		if (beside) c.beside ??= way(beside);
		c.words.push({ word, r, forms });
	}
	const good = (c: Column) => c.words.filter((x) => x.r.ok).length;
	const at = (x: Found) => rank(x.r, x.word.given?.kind ?? '');
	for (const c of by.values()) c.words.sort((a, b) => at(a) - at(b));
	return [...by.values()].sort((a, b) => good(b) - good(a) || a.label.length - b.label.length || b.words.length - a.words.length);
}

/**
 * The same where the data gives the old word another form beside its headword (*viggaṭatē beside vigʰaṭatē, see Also):
 * that one has columns of its own, with the words that only it gives or that at least come nearer to it.
 */
export function columnsByForm(lab: Lab, words: Word[]): Column[] {
	const also = words[0]?.head.also?.find(({ from }) => !from);
	if (!also) return columnsOf(lab, words);
	const head: Head = { ...words[0].head, form: also.form, source: '', star: !also.about?.attested, also: undefined };
	const own: Word[] = [], theirs: Word[] = [];
	const off = ({ out, reading }: Result) => distance(out, reading.target);
	for (const w of words) {
		const r = lab.test(w), there = { ...w, head }, its = r.ok || w.old || w.given?.kind ? r : lab.test(there);
		if (its !== r && (its.ok || (off(its) < off(r) && !lab.older(w)))) theirs.push(there);
		else own.push(w);
	}
	return [...columnsOf(lab, own), ...columnsOf(lab, theirs).map((c) => ({ ...c, also }))];
}

/** Not one of those that only cut a word down to what is compared. */
export const isReal = (law: Law) => law.stage !== 'cut';
/** The laws that changed an old form. */
export const changedBy = (way: Way): Law[] => [...way.steps.keys()].filter(isReal);

/** The form that was compared, if the dictionary gives another one: *agniš of *agni-, cale of calnā. */
export const compared = ({ word, forms: [{ reading }] }: Found, inv: Inventory): string => (reading.as ? (starred(word) ? '*' : '') + inv.spell(reading.target) : '');
/** How a word stands before its mark or its reason: cale (calnā); of a verb that is regular in one of its two forms the other one. */
export function shapeOf(x: Found, inv: Inventory): [text: string, more: string] {
	const as = compared(x, inv), own = newWord(x.word), [third, infinitive] = x.forms;
	return !as || (infinitive && x.r.ok && third.ok) ? [own, ''] : [as, infinitive && x.r.ok ? '' : own];
}

const accounts = new WeakMap<Found, Verdict>();
/** The account of an exception, worked out when somebody asks for it. */
export function accountOf({ lab, lang }: Column, x: Found, file: LawFile): Verdict {
	const v = accounts.get(x) ?? account(lab, slots(lawsOf(file, lang), oddOf(file, lang), file.laws), x.word, x.r);
	accounts.set(x, v);
	return v;
}
/** Why a word is an exception, in words: the reason that somebody gave, or the one that was found. */
export function reasonOf(c: Column, x: Found, file: LawFile): string {
	const { given } = x.word;
	if (given?.kind) return kindNames(given.kind) + (given.note ? ': ' + given.note : '');
	const v = accountOf(c, x, file);
	return (v.kind ? kindNames(v.kind) : 'unexplained') + ': ' + reasons(v, c.lab.lang.fam.inv).join('; ');
}

/** What the laws make of a root, and the languages in which they do so. */
export type Outcome = { out: number[]; laws: Law[]; cols: Column[] };
/** Languages with the same outcome by the same laws together, in the order of the languages. */
export function outcomesOf(cols: Column[]): Outcome[] {
	const by = new Map<string, Outcome>();
	for (const c of cols) {
		const laws = changedBy(c), same = key(c.out) + '|' + laws.map((law) => law.id).join(' ');
		const known = by.get(same);
		if (known) known.cols.push(c);
		else by.set(same, { out: c.out, laws, cols: [c] });
	}
	return [...by.values()];
}

/** Languages that went the same way for longer stand closer together; otherwise they keep their order. */
export function sideBySide(cols: Column[]): Column[] {
	const paths = new Map(cols.map((c) => [c, [c.form, ...[...c.steps].map(([law, form]) => law.id + ':' + key(form))]]));
	const arrange = (group: Column[], depth: number): Column[] => {
		if (group.length < 3) return group;
		const next = new Map<string, Column[]>();
		for (const c of group) {
			const step = paths.get(c)![depth] ?? '';
			next.set(step, [...(next.get(step) ?? []), c]);
		}
		return [...next].flatMap(([step, same]) => (step ? arrange(same, depth + 1) : same));
	};
	return arrange(cols, 0);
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
