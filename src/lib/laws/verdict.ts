// From an explanation to a verdict: which kind of exception a word is, in words.
import { distance, explain, pack, unpack, type Diff, type Slots, type Why } from './explain.ts';
import type { Lab, Result } from './lab.ts';
import type { Language, Reading, Word } from './language.ts';
import type { Inventory } from './segments.ts';
import { ID } from './segments.ts';

/** The reasons an exception can have. The first eight are written into the list of exceptions. */
export const KINDS: [string, string][] = [
	['loan', 'Loan'],
	['analogy', 'Analogy'],
	['affix', 'Affix'],
	['dialect', 'Dialect'],
	['sporadic', 'Irregular change'],
	['etymology', 'Another word or stem'],
	['spelling', 'Spelling'],
	['data', 'Error in the data']
];
export const kindName = (k: string) => KINDS.find((x) => x[0] === k)?.[1] ?? k;

export type Note = { kind: string; note: string; law?: string; by: string; date: string };
export type Verdict = {
	kind: string; // '' if nothing explains the word
	why: Why;
	ending: boolean; // the stem is regular, only the end of the word is another
	crossed: boolean; // the dictionary says that it was mixed with another word
	suffix: Reading | null; // it is regular if the old word had this suffix
	built: string; // a reason that lies in how the word is built or written
};

/** How well a word stands for its old word: regular ones first, then those with a reason, last those that belong elsewhere. */
export const rank = (r: Result, kind: string) =>
	r.ok ? +r.open : (/loan|etymology|data/.test(kind) ? 300 : kind ? 100 : 200) + distance(r.out, r.reading.target);

/** The stem comes out right and only the ending differs: dʰā̃g, dʰā̃gar. */
export function otherEnding(out: number[], target: number[], inv: Inventory): boolean {
	let n = 0;
	while (n < out.length && n < target.length && (out[n] & ID) === (target[n] & ID)) n++;
	const last = out.length - 1;
	const stem = inv.feats[out[last] & ID]?.v ? last : out.length; // without a final vowel
	const cons = (w: number[], a: number, b: number) => w.slice(a, b).some((x) => !inv.feats[x & ID].v);
	if (n < stem || n < 2 || !cons(out, 0, n)) return false;
	if (n === out.length && n === target.length) return false;
	return target.length - n <= 3 && target.length > n - 1;
}

const NOTHING = { kind: '', ending: false, crossed: false, suffix: null, built: '' };
/** A verdict that no law has a part in; the word stays as the laws give it. */
const apart = (kind: string, out: number[], more: Partial<Verdict>): Verdict => ({ ...NOTHING, kind, why: { devs: [], rest: [], out }, ...more });
const suffixed = (lab: Lab, suffix: Reading) => apart('affix', lab.outcome(suffix.basis.form).out, { suffix });

export function judge(why: Why, target: number[], lang: Language, crossed = false): Verdict {
	const v: Verdict = { ...NOTHING, why };
	if (!why.rest.length) {
		const kinds = why.devs.map((d) => (d.how === 'odd' ? d.law.kind : (d.named?.kind ?? d.law.fails?.kind)) || '');
		if (!kinds.includes('')) return { ...v, kind: [...new Set(kinds)].join('+') };
	} else if (!why.devs.length && !lang.roots && otherEnding(why.out, target, lang.fam.inv)) return { ...v, kind: 'affix', ending: true };
	return crossed ? { ...v, kind: 'analogy', crossed: true } : v;
}

/** The account of a word that does not come out right: the smallest one that the laws and lists give. */
export function account(lab: Lab, s: Slots, word: Word, r: Result): Verdict {
	const { inv } = lab.lang.fam;
	const { reading } = r;
	const form = inv.cut(reading.basis.form);
	const fold = (o: number[]) => lab.lang.fold(o);
	const one = explain(s, form, reading.target, lab.lang.fam, fold, false);
	const plain = one.rest.length ? null : judge(one, reading.target, lab.lang, word.crossed);
	if (plain?.kind) return plain;
	const built = lab.because(word, r);
	if (built || plain) return built ? apart(built[0], r.out, { built: built[1] }) : plain!;
	const suffix = lab.suffixed(word);
	if (suffix) return suffixed(lab, suffix);
	return judge(explain(s, form, reading.target, lab.lang.fam, fold), reading.target, lab.lang, word.crossed);
}
/** The same in short, to be kept in a file, and back again. */
export const packVerdict = (v: Verdict) => (v.suffix ? '~' + v.suffix.basis.label : v.built ? '=' : pack(v.why));
export function unpackVerdict(text: string, lab: Lab, s: Slots, word: Word, r: Result): Verdict | null {
	const { inv } = lab.lang.fam;
	if (text[0] === '~') {
		const suffix = lab.lang.others(word).find((x) => '~' + x.basis.label === text);
		return suffix ? suffixed(lab, suffix) : null;
	}
	if (text === '=') {
		const built = lab.because(word, r);
		return built && apart(built[0], r.out, { built: built[1] });
	}
	const why = unpack(text, s, inv.cut(r.reading.basis.form), r.reading.target, lab.lang.fam, (o) => lab.lang.fold(o));
	return why && judge(why, r.reading.target, lab.lang, word.crossed);
}

export const changeName = (d: Diff, inv: Inventory) => (d.from.map((x) => inv.names[x]).join(' ') || '∅') + ' > ' + (d.to.map((x) => inv.names[x]).join(' ') || '∅');

/** The name of a law in the middle of a sentence: “a single stop …” for “A single stop …”. V for a vowel stays as it is, and so does a person: “Sheth writes …”. */
export const inText = (name: string) => name.replace(/^(?!\S+ writes )(A(?= )|[A-Z](?=[a-z]))/, (c) => c.toLowerCase());

/** What is odd about a word, one line for each deviation. */
export function reasons(v: Verdict, inv: Inventory): string[] {
	if (v.built) return [v.built];
	if (v.crossed) return ['mixed with another word, says the dictionary'];
	if (v.suffix) return [`regular with the suffix ${v.suffix.basis.label}`];
	if (v.ending) return ['the stem is regular, the ending is another'];
	return [
		...v.why.devs.map((d) => (d.how === 'odd' ? inText(d.law.name) : inText(d.named?.name ?? d.law.fails?.note ?? '') || `does not follow “${d.law.name}”`)),
		...v.why.rest.map((d) => changeName(d, inv))
	];
}
export const kindNames = (kinds: string) => kinds.split('+').filter(Boolean).map(kindName).join(', ');
/** Of a verb that comes out right in one of its two forms only, the other has the stem: what to say about that. */
export const levelled = ([third, infinitive]: Result[]) =>
	!infinitive || third.ok === infinitive.ok ? '' : third.ok ? 'infinitive by analogy with the 3rd person' : '3rd person by analogy with the infinitive';

/** ‘ ’ around meanings, whatever was typed. */
export const quotes = (s: string) => s.replace(/(^|[\s(])'([^']+)'/g, '$1‘$2’');
/** A meaning short enough for one line of a list. */
export function brief(gloss: string, max = 44): string {
	const s = gloss.split(';')[0].replace(/\s*\([^)]*\)/g, '').replace(/^\W+/, '').trim() || gloss;
	if (s.length <= max) return s;
	return s.slice(0, max).replace(/[\s,]+\S*$/, '') + ' …';
}
