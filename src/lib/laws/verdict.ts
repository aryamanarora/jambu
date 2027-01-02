// From an explanation to a verdict: which kind of exception a word is, in words.
import { diffs, distance, early, explain, pack, unpack, type Diff, type Slots, type Why } from './explain.ts';
import type { Lab, Result, Variant } from './lab.ts';
import { alsoWord, type Language, type Reading, type Word } from './language.ts';
import type { Inventory } from './segments.ts';
import { ID } from './segments.ts';

/** The reasons an exception can have. */
export const KINDS: [string, string][] = [
	['loan', 'Loan'],
	['analogy', 'Analogy'],
	['affix', 'Affix'],
	['dialect', 'Dialect'],
	['sporadic', 'Irregular change'],
	['older', 'Older variant'],
	['expressive', 'Expressive'],
	['etymology', 'Another word or stem'],
	['spelling', 'Spelling'],
	['data', 'Error in the data']
];
export const kindName = (k: string) => KINDS.find((x) => x[0] === k)?.[1] ?? k;

export type Note = { kind: string; note: string; law?: string; by: string; date: string };
/** Who gave a reason, for a reader: the data names a version of Claude by its key among the sources, claude-opus-5-6. */
export const author = (by: string) => by.replace(/^claude-([a-z])([a-z]*)-([\d-]+)$/, (_, first: string, name: string, version: string) => `Claude ${first.toUpperCase()}${name} ${version.replace(/-/g, '.')}`);
export type Verdict = {
	kind: string; // '' if nothing explains the word
	why: Why;
	ending: boolean; // the stem is regular, only the end of the word is another
	crossed: boolean; // the dictionary says that it was mixed with another word
	suffix: Reading | null; // it is regular if the old word had this suffix
	way: { at: number; reading: Reading } | null; // `why` begins with this other way to read the word, whose place in the list this is
	older: ReturnType<Lab['older']>; // it is regular from this other form of the old word
	from: boolean; // the account starts from that form instead, and `why` says what still differs
	built: string; // a reason that lies in how the word is built or written; `why` has the laws that it does not follow yet, if it is of an older time
};

/** How well a word stands for its old word: regular ones first, then those with a reason, last those that belong elsewhere. */
export const rank = (r: Result, kind: string) =>
	r.ok ? +r.open : (/loan|etymology|data/.test(kind) ? 300 : kind ? 100 : 200) + distance(r.out, r.reading.target);

/** The stem comes out right and only the ending differs: dʰā̃g, dʰā̃gar. So many sounds of it must be there: with two, and an exception in the stem, unrelated words fit almost as often. */
export function otherEnding(out: number[], target: number[], inv: Inventory, least = 2): boolean {
	let n = 0;
	while (n < out.length && n < target.length && (out[n] & ID) === (target[n] & ID)) n++;
	const last = out.length - 1;
	const stem = inv.feats[out[last] & ID]?.v ? last : out.length; // without a final vowel
	const cons = (w: number[], a: number, b: number) => w.slice(a, b).some((x) => !inv.feats[x & ID].v);
	if (n < stem || n < least || !cons(out, 0, n)) return false;
	if (n === out.length && n === target.length) return false;
	return target.length - n <= 3 && target.length > n - 1;
}

const NOTHING = { kind: '', ending: false, crossed: false, suffix: null, way: null, older: null, from: false, built: '' };
/** A verdict that no law has a part in; the word stays as the laws give it. */
const apart = (kind: string, out: number[], more: Partial<Verdict>): Verdict => ({ ...NOTHING, kind, why: { devs: [], rest: [], out }, ...more });
/** Another form of the old word gives the word, and nothing is left to explain. */
const regular = (out: number[], older: Verdict['older']) => apart('older', out, { older, from: true });
const suffixed = (lab: Lab, suffix: Reading) => apart('affix', lab.outcome(suffix.basis.form).out, { suffix });

export function judge(why: Why, target: number[], lang: Language, crossed = false): Verdict {
	const v: Verdict = { ...NOTHING, why }, ending = !!why.rest.length && !lang.roots && (!why.devs.length || lang.inflected) && otherEnding(why.out, target, lang.fam.inv, 2 + why.devs.length);
	if (!why.rest.length || ending) {
		const kinds = why.devs.map((d) => (d.how === 'odd' ? d.law.kind : (d.named?.kind ?? d.law.fails?.kind)) || '');
		if (!kinds.includes('')) return { ...v, kind: [...new Set([...kinds, ...(ending ? ['affix'] : [])])].join('+'), ending };
	}
	return crossed ? { ...v, kind: 'analogy', crossed: true } : v;
}

/** How laws are run on a form, all but those that the word does not follow. */
type Look = (form: number[], target: number[]) => Why | null;
/** The verdict without what only concerns the end, where the word has another ending anyway: a final vowel that is kept says nothing there. */
function fewer(v: Verdict, lab: Lab, s: Slots, form: number[], target: number[]): Verdict {
	if (!v.ending) return v;
	for (const d of v.why.devs) {
		const why = unpack(pack({ ...v.why, devs: v.why.devs.filter((x) => x !== d) }), s, form, target, lab.lang.fam, (o) => lab.lang.fold(o));
		const less = why && judge(why, target, lab.lang);
		if (less?.kind) return fewer(less, lab, s, form, target);
	}
	return v;
}
/** The word goes back to another form of its old word, and what still differs has a reason: Hindi cʰappar, which keeps its short vowel, from *cʰappara. */
function fromVariant(lab: Lab, { also, r: { reading } }: Variant, look: Look, s: Slots): Verdict | null {
	const form = lab.lang.fam.inv.cut(reading.basis.form), why = look(form, reading.target);
	const v = why && fewer(judge(why, reading.target, lab.lang), lab, s, form, reading.target);
	return v?.kind ? { ...v, kind: 'older+' + v.kind, older: { also, reading }, from: true } : null;
}
/** The form of the old word with which the second way of a word begins, if it is not the one that the laws were tested on. */
export const otherStart = (v: Verdict) => v.suffix ?? v.way?.reading ?? (v.from ? v.older!.reading : null);

/** The word as one of an older time, if that comes nearer to it than what all the laws give: Kannada paṛ̆e, which keeps the p and the ẓ of *paẓ-a. */
function asOld(lab: Lab, s: Slots, { reading: { basis, target }, out }: Result): Why | null {
	const why = early(s, lab.lang.fam.inv.cut(basis.form), target, lab.lang.fam, (o) => lab.lang.fold(o));
	return why && distance(why.out, target) < distance(out, target) ? why : null;
}
/** What the build or the spelling of a word says, beside the laws that it does not follow because it is old. */
function built(lab: Lab, s: Slots, word: Word, r: Result, old = asOld(lab, s, r)): Verdict | null {
	const { fam } = lab.lang, fold = (o: number[]) => lab.lang.fold(o);
	const is = lab.because(word, r, old ? (form) => early(s, fam.inv.cut(form), [], fam, fold)?.out ?? lab.outcome(form).out : undefined);
	if (!is) return null;
	const [kind, note] = is;
	return old && kind !== 'etymology' ? { ...NOTHING, kind: 'older+' + kind, built: note, why: old } : apart(kind, r.out, { built: note });
}

/** From another way to read the word, such as amr̥ta for Prakrit amaya, where amr̥ta-ka comes nearest: one deviation that has a reason. */
function fromWay(lab: Lab, word: Word, at: number, look: Look, s: Slots): Verdict | null {
	const reading = lab.readings(word)[at], form = reading && lab.lang.fam.inv.cut(reading.basis.form), why = reading && look(form, reading.target);
	const v = why && fewer(judge(why, reading.target, lab.lang), lab, s, form, reading.target);
	return v?.kind && v.why.devs.length ? { ...v, way: { at, reading } } : null;
}

/** The account of a word that does not come out right: the smallest one that the laws and lists give. */
export function account(lab: Lab, s: Slots, word: Word, r: Result): Verdict {
	const { fam } = lab.lang, { target, basis } = r.reading, { given } = word.head;
	const look = (form: number[], target: number[], deep: boolean) => explain(s, form, target, fam, (o) => lab.lang.fold(o), deep);
	const form = fam.inv.cut(basis.form), off = distance(r.out, target);
	/** Accounts that leave the word another ending: only where there is none of the whole word. */
	const partly: Verdict[] = [];
	const whole = (v: Verdict | null) => (v?.ending ? (partly.push(v), null) : v);
	/** From another form that the old word has: one deviation, or two if that form comes nearer to the word. */
	const others = (deep: boolean) => {
		for (const x of lab.variants(word)) {
			if (deep ? x.off >= off : x.off > off) break;
			const v = whole(fromVariant(lab, x, (from, to) => look(from, to, deep), s));
			if (v && (deep || v.why.devs.length)) return v;
		}
		return null;
	};
	const one = look(form, target, false);
	const fit = (why: Why) => fewer(judge(why, target, lab.lang, word.crossed), lab, s, form, target);
	const plain = one.rest.length ? null : fit(one);
	const older = lab.older(word);
	if (plain?.kind) return { ...plain, older };
	const old = asOld(lab, s, r);
	if (old && !old.rest.length) return { ...judge(old, target, lab.lang), older };
	const made = built(lab, s, word, r, old);
	if (made) return { ...made, older };
	if (older) return regular(r.out, older);
	for (const at of lab.ways(word, r)) {
		const v = whole(fromWay(lab, word, at, (from, to) => look(from, to, false), s));
		if (v) return v;
	}
	const near = others(false);
	if (near) return near;
	if (plain && !given) return plain;
	const suffix = lab.suffixed(word);
	if (suffix) return suffixed(lab, suffix);
	const two = fit(look(form, target, true));
	if (two.kind && !two.ending) return two;
	const far = others(true);
	if (far || given) return far ?? apart(given!.kind, r.out, { built: given!.note });
	const end = judge({ devs: [], rest: diffs(r.out, target), out: r.out }, target, lab.lang);
	if (end.kind || !lab.lang.inflected) return end.kind ? end : two;
	partly.unshift(fit(explain(s, form, target, fam, (o) => lab.lang.fold(o), false, (out, word) => (otherEnding(out, word, fam.inv, 3) ? 0 : distance(out, word)))));
	return partly.filter((v) => v.kind).sort((a, b) => a.why.devs.length - b.why.devs.length)[0] ?? two;
}
/** The same in short, to be kept in a file, and back again. Another form of the old word stands first, after > where the laws named begin with it. */
export const packVerdict = (v: Verdict) =>
	((v.older ? (v.from && v.kind !== 'older' ? '>' : '<') + v.older.also.form + ' ' : '') + (v.suffix ? '~' + v.suffix.basis.label : v.built ? (v.why.devs.length ? '=-' : '=') : (v.way ? '@' + v.way.at + ' ' : '') + pack(v.why))).trimEnd();
/** That form, or ''. */
export const olderIn = (packed: string) => packed.match(/^[<>](\S+)/)?.[1] ?? '';
export function unpackVerdict(packed: string, lab: Lab, s: Slots, word: Word, r: Result): Verdict | null {
	const { fam } = lab.lang, fold = (o: number[]) => lab.lang.fold(o);
	const form = olderIn(packed), text = form ? packed.slice(form.length + 2) : packed;
	if (packed[0] === '>') {
		const from = lab.variants(word).find(({ also }) => also.form === form);
		return from ? fromVariant(lab, from, (old, target) => unpack(text, s, old, target, fam, fold), s) : null;
	}
	if (form) {
		const older = lab.older(word);
		if (older?.also.form !== form) return null;
		if (!text) return regular(r.out, older);
		const v = unpackVerdict(text, lab, s, word, r);
		return v && { ...v, older };
	}
	if (text[0] === '@') {
		const at = parseInt(text.slice(1), 10);
		return fromWay(lab, word, at, (old, target) => unpack(text.slice(text.indexOf(' ') + 1), s, old, target, fam, fold), s);
	}
	if (text[0] === '~') {
		const suffix = lab.suffixed(word);
		return suffix && '~' + suffix.basis.label === text ? suffixed(lab, suffix) : null;
	}
	if (text === '=' || text === '=-') {
		const { given } = word.head;
		return built(lab, s, word, r) ?? (given ? apart(given.kind, r.out, { built: given.note }) : null);
	}
	const why = unpack(text, s, fam.inv.cut(r.reading.basis.form), r.reading.target, fam, fold);
	return why && judge(why, r.reading.target, lab.lang, word.crossed);
}

export const changeName = (d: Diff, inv: Inventory) => (d.from.map((x) => inv.names[x]).join(' ') || '∅') + ' > ' + (d.to.map((x) => inv.names[x]).join(' ') || '∅');

/** The name of a law in the middle of a sentence: “a single stop …” for “A single stop …”. V for a vowel stays as it is, and so does a person: “Sheth writes …”. */
export const inText = (name: string) => name.replace(/^(?!\S+ writes )(A(?= )|[A-Z](?=[a-z]))/, (c) => c.toLowerCase());

/** What is odd about a word, one line for each deviation. */
export function reasons({ older, from, ...v }: Verdict, inv: Inventory): string[] {
	if (older) {
		const old = alsoWord(older.also), all = from && v.kind === 'older', more = all ? [] : reasons({ ...v, older: null, from: false }, inv);
		return from && !all ? ['from ' + old, ...more] : [...more, 'regular from ' + old];
	}
	const missed = v.why.devs.map((d) => (d.how === 'odd' ? inText(d.law.name) : inText(d.named?.name ?? d.law.fails?.note ?? '') || `does not follow “${d.law.name}”`));
	if (v.built) return [...missed, v.built];
	if (v.crossed) return ['mixed with another word, says the dictionary'];
	if (v.suffix) return [`regular with the suffix ${v.suffix.basis.label}`];
	if (v.ending && !v.why.devs.length) return ['the stem is regular, the ending is another'];
	return [
		...missed,
		...(v.ending ? ['the ending is another'] : v.why.rest.map((d) => changeName(d, inv)))
	];
}
export const kindNames = (kinds: string) => kinds.split('+').filter(Boolean).map(kindName).join(', ');
/** Of a verb that comes out right in one of its two forms only, the other has the stem: what to say about that. */
export const levelled = ([third, infinitive]: Result[]) =>
	!infinitive || third.ok === infinitive.ok ? '' : third.ok ? 'infinitive by analogy with the 3rd person' : '3rd person by analogy with the infinitive';

/** ‘ ’ around meanings, whatever was typed. */
export const quotes = (s: string) => s.replace(/(^|[\s(])'([^']+)'/g, '$1‘$2’');
/** The same for what stands in round brackets itself. */
export const inBrackets = (s: string) => quotes(s).replace(/\(([^()]*)\)/g, '[$1]');
/** A meaning short enough for one line of a list. */
export function brief(gloss: string, max = 44): string {
	const s = gloss.split(';')[0].replace(/\s*\([^)]*\)/g, '').replace(/^\W+/, '').trim() || gloss;
	if (s.length <= max) return s;
	return s.slice(0, max).replace(/[\s,]+\S*$/, '') + ' …';
}
