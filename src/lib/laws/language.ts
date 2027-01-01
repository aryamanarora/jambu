// What the lab has to know about each language: which old form a word is tested from, and how its
// words are written. The dictionary gives a headword (hásta-); the word itself often continues it with
// a suffix (hastaka-). Which one it was shows in the ending of the word, so that decides, and the page
// always says so. A word that ends in -nā may be a verb: its laws are tested on the 3rd person singular.

import type { Family, Law } from './laws.ts';
import { run } from './laws.ts';
import { ID } from './segments.ts';
import { middleIndoAryan, newIndoAryan } from './spellings.ts';
import type { Note } from './verdict.ts';

export type Basis = { form: string; label: string };
export type Reading = {
	basis: Basis;
	target: number[];
	verb: boolean;
	sure: boolean;
	/** in which form the word is compared, if the dictionary gives another one: in the nominative */
	as?: string;
};
/** In which form a word is compared, if that is not the one in the dictionary. */
export const formOf = (r: Reading) => r.as ?? (r.verb ? 'in the 3rd person singular' : '');
export type Head = {
	id: string;
	set?: string; // for old words with several forms: what they have in common; they count as one
	form: string; // in the spelling that the laws read, without an asterisk
	/** Where only roots are compared: the root in it, and the vowels that may follow it, the usual one first. */
	root?: string;
	next?: string[];
	source: string; // as the source writes it, where that is different
	gloss: string;
	stem: boolean;
	star?: boolean; // attested nowhere
	from?: string; // its language, if that is not the old language of the family but the one of a branch
	proposed?: boolean; // Jambu's own suggestion, which nobody has judged yet
	fresh?: boolean; // a set that is not in Jambu yet: shown, never counted
	about?: string; // where the form comes from
};
export type Word = {
	id: string;
	head: Head;
	form: string; // in the spelling that the laws write
	whole?: string; // the word itself, where only a part of it is compared
	source: string; // as the source writes it
	gloss: string;
	ref: string;
	note: string; // what the dictionary says about it
	crossed?: boolean; // the dictionary says that it is mixed with another word
	given?: Note; // the reason for an exception that comes with the data
};

/** An old word as the laws read it, written for a reader. */
export const oldWord = (h: Head, form = h.form) => (h.star ? '*' : '') + form;
/** The same as a headword: where the laws read only its root, it stands as in the dictionary. */
export const headword = (h: Head) => (h.root !== undefined && h.source) || oldWord(h);
/** What an old word is known by, whichever of its forms a later word goes back to. */
export const setOf = (h: Head) => h.set ?? h.id;
/** A later word as it is written for a reader. */
export const newWord = (w: Word) => w.whole ?? w.form;
/** A later word that is a reconstruction itself: *agni-, from Proto-Iranian. */
export const starred = (w: Word) => newWord(w).startsWith('*');
/** What a word has after the root that is compared; null if the root is written differently in it. */
export function afterRoot(word: string, root: string): string | null {
	const [w, r] = [word.replace(/^\*/, '').normalize('NFD'), root.normalize('NFD')];
	return w.startsWith(r) && !/^\p{M}/u.test(w.slice(r.length)) ? w.slice(r.length).normalize('NFC') : null;
}

/** Finds a word that begins as a reader has typed, whatever signs there are in that: √, a hyphen, a bracket. */
export const wordStart = (typed: string) => new RegExp('(^|[^\\p{L}])' + typed.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'), 'u');

/** Without the accent marks. */
export const bare = (s: string) => s.normalize('NFD').replace(/[\u0301\u0300]/g, '').normalize('NFC');

const NOUN = [
	['a', '-a-'], ['ā', '-ā-'], ['ī', '-ī-'], ['i', '-i-'], ['u', '-u-'], ['ū', '-ū-'],
	['aka', '-ka-'], ['ikā', '-ikā-'], ['akā', '-kā-'], ['ika', '-ika-'], ['uka', '-uka-'], ['akka', '-kka-'], ['ikya', '-ikya-'],
	['ara', '-ara-'], ['arā', '-arā-'], ['ala', '-la-'], ['alla', '-lla-'], ['illa', '-illa-'], ['ulla', '-ulla-'], ['ila', '-ila-'], ['ula', '-ula-'], ['ālu', '-ālu-'], ['āla', '-āla-'],
	['aḍa', '-ḍa-'], ['aḍī', '-ḍī-'], ['aṭa', '-ṭa-'], ['iya', '-iya-'], ['īya', '-īya-'], ['anta', '-anta-'], ['atā', '-tā-'], ['atva', '-tva-'],
	['ana', '-ana-'], ['anī', '-anī-'], ['inī', '-inī-'], ['in', '-in-'],
	['ati', 'as a verb, -ati'], ['ayati', 'as a verb, -ayati'], ['āyati', 'as a verb, -āyati'], ['yati', 'as a verb, -yati'], ['ita', '-ita-'], ['āpayati', 'as a verb, -āpayati']
];
const VERB = [
	['ati', '-ati'], ['ayati', '-ayati'], ['āpayati', '-āpaya-'], ['yati', '-ya-'], ['iyati', '-iya-'], ['ita', '-ita-'], ['itaka', '-ita-ka-'], ['āpita', '-āpita-'],
	['ana', '-ana-'], ['anā', '-anā-'], ['anaka', '-ana-ka-'], ['āpana', '-āpana-'], ['anta', '-anta-'], ['a', '-a-'], ['aka', '-aka-'], ['ā', '-ā-'], ['ikā', '-ikā-'],
	['itr̩', '-itr̩-'], ['iya', '-iya-'], ['in', '-in-'], ['ira', '-ira-'], ['itavya', '-itavya-']
];

/** A reason that lies in how a word is built or written: its kind, and what to say. */
export type Built = [kind: string, text: string];

export abstract class Language {
	id: string;
	name: string;
	fam: Family;
	/** Only the roots of its words are compared, so nothing in them is an ending. */
	roots = false;
	/** How much a reading with a label counts less than the plain one, where neither fits. */
	apart = 0.4;
	constructor(id: string, name: string, fam: Family) {
		this.id = id;
		this.name = name;
		this.fam = fam;
	}
	/** Everything a word may be tested from, the most direct first. */
	abstract readings(w: Word): Reading[];
	/** A word of the dictionary in the spelling that the laws write; null for a part of a word. */
	spell(word: string, _source?: string): string | null {
		return word;
	}
	/** The word itself, where `spell` gives only a part of it. */
	whole(_word: string): string {
		return '';
	}
	/** The same stem with a suffix that the dictionary does not mention. Only asked when nothing else fits. */
	others(_w: Word): Reading[] {
		return [];
	}
	/** What the ending or the spelling of a word says about why it does not come out right. `outcome` runs the laws on another form. */
	because(_w: Word, _out: number[], _target: number[], _outcome: (form: string) => number[]): Built | null {
		return null;
	}
	/** Differences of spelling that say nothing about the sound. */
	fold(w: number[]): number[] {
		return w;
	}
	/** Called when the laws have changed. */
	use(_laws: Law[]) {}
	protected cut(s: string) {
		return this.fam.inv.cut(s, false);
	}
}

/** A language whose words are tested from the reconstructed form as it stands. */
export class PlainLanguage extends Language {
	readings(w: Word): Reading[] {
		return [{ basis: { form: w.head.form, label: '' }, target: this.cut(w.form), verb: false, sure: true }];
	}
}

/** Pali and Prakrit: a menu of suffixes, of which the ending of the attested word picks a few. */
export class MiddleIndoAryan extends Language {
	private ends = new Map<string, number[]>();
	private laws: Law[] = [];
	spell(word: string) {
		return middleIndoAryan(word, this.id === 'Pa');
	}
	use(laws: Law[]) {
		this.laws = laws;
		this.ends.clear();
	}
	/** What a suffix looks like in this language after the laws: -aka- → aya. */
	private end(suffix: string): number[] {
		let e = this.ends.get(suffix);
		if (!e) {
			e = run(this.laws, this.fam.inv.cut('patt' + suffix), this.fam).slice(4).map((x) => x & ID);
			this.ends.set(suffix, e);
		}
		return e;
	}
	readings(w: Word): Reading[] {
		const target = this.cut(w.form);
		const h = bare(w.head.form);
		const out: Reading[] = [];
		const seen = new Set<string>();
		const add = (form: string, label: string) => {
			const k = bare(form);
			if (seen.has(k)) return;
			seen.add(k);
			out.push({ basis: { form, label }, target, verb: false, sure: true });
		};
		add(w.head.form, '');
		const fits = (suffix: string) => {
			const e = this.end(suffix);
			const n = Math.min(2, e.length);
			for (let i = 1; i <= n; i++) if (e[e.length - i] !== (target[target.length - i] & ID)) return false;
			return true;
		};
		const verb = /t[iē]$/.test(h) && h.length > 3;
		if (verb) {
			const root = h.replace(/(aya|a|ā)?t[iē]$/, '');
			add(h.replace(/t[iē]$/, 'ti'), '3rd sg. -ti');
			for (const [s, label] of VERB) if (fits(s)) add(root + s, label);
			return out;
		}
		let b = h.replace(/r̩$/, '').replace(/(an|in|as|us|is|at|ant|ar)$/, '').replace(/[aāiīuūēō]$/, '');
		if (!b) b = h;
		for (const [s, label] of NOUN) if (fits(s) && (s !== 'yati' || w.head.stem)) add(b + s, label);
		const v = /r̩$/.test(h) ? 'u' : (h.match(/([aiu])[nsr]?$/)?.[1] ?? 'a');
		if (fits('aka') || v !== 'a') add(b + v + 'ka', '-ka-');
		if (fits('akā') || v !== 'a') add(b + v + 'kā', '-kā-');
		if (/ā$/.test(h)) add(h + 'kā', '-kā-');
		return out;
	}
}

/** How the dictionaries write a modern language. */
export type Modern = {
	/** the ending of the form by which they cite a verb: karnā */
	verb: RegExp;
	/** nouns end like that too, so only the meaning or the old word can show that a word is a verb */
	alike?: boolean;
	/** the endings of nouns go back to the nominative: -o from -akaḥ, -ũ from -akam */
	cases?: boolean;
	/** false: there is one i and one u, and the books write them long or short by habit */
	quantity?: boolean;
	/** letters that the script keeps apart and the language does not */
	letters?: [RegExp, string][];
};

// Every ending that an old word may have had in place of the one in the dictionary. The first one that
// gives the ending of the modern word counts.
const STEMS: [string, string][] = [
	['a', '-a-'], ['aka', '-ka-'], ['ā', '-ā-'], ['i', '-i-'], ['aḣ', '-aḥ'], ['u', '-u-'], ['ikā', '-ikā-'], ['uka', '-uka-'], ['akā', '-kā-'], ['ikaka', '-ika-ka-'], ['ukaka', '-uka-ka-'],
	['akaḣ', '-kaḥ'], ['akam', '-kam'], ['ikam', '-ikam'], ['ikakaḣ', '-ika-kaḥ'], ['ikakam', '-ika-kam'], ['ukakaḣ', '-uka-kaḥ'], ['ukakam', '-uka-kam']
];
/** Endings of the nominative and not of the stem. */
const CASE = /[ḣm]$/;

/**
 * A modern language whose laws themselves say which ending a word continues: gʰoṛā has the one that they
 * make of -aka-. Verbs are tested in the 3rd person singular, because the infinitive has an ending of
 * another origin.
 */
export class NewIndoAryan extends Language {
	private cites: Modern;
	private laws: Law[] = [];
	private outcomes = new Map<string, number[]>();
	private menu: { suffix: string; label: string; end: number[] }[] | null = null;
	constructor(id: string, name: string, fam: Family, cites: Modern) {
		super(id, name, fam);
		this.cites = cites;
	}
	spell(word: string) {
		const form = newIndoAryan(word, this.cites.quantity);
		return form && (this.cites.letters ?? []).reduce((f, [from, to]) => f.replace(from, to), form);
	}
	use(laws: Law[]) {
		this.laws = laws;
		this.outcomes.clear();
		this.menu = null;
	}
	private name1(i: number | undefined) {
		return i === undefined ? '' : this.fam.inv.names[i & ID].normalize('NFD')[0];
	}
	private vowel(i: number | undefined) {
		return i !== undefined && this.fam.inv.feats[i & ID].v;
	}
	/** y after i, e and v after u, o only fill the gap before the next vowel: siyār, siār. */
	fold(o: number[]): number[] {
		return o.filter((x, i) => {
			if (!i) return true;
			const n = this.name1(x), p = this.name1(o[i - 1]);
			if (n === 'v' && 'uo'.includes(p) && (this.vowel(o[i + 1]) || i === o.length - 1)) return false;
			return !(n === 'y' && 'ieuo'.includes(p) && this.vowel(o[i + 1]));
		});
	}
	private outcome(form: string): number[] {
		let o = this.outcomes.get(form);
		if (!o) this.outcomes.set(form, (o = this.fold(run(this.laws, this.fam.inv.cut(form), this.fam)).map((x) => x & ID)));
		return o;
	}
	/** The vowels at the end. */
	private tail(o: number[]): number[] {
		let i = o.length;
		while (i > 0 && this.vowel(o[i - 1])) i--;
		return o.slice(i);
	}
	/** What the laws make of an ending, seen on a word of two syllables: -aka- → ā. */
	private ending(suffix: string) {
		return this.tail(this.outcome('patt' + suffix));
	}
	private endsIn(o: number[], end: number[]) {
		return end.length <= o.length && end.every((x, i) => x === (o[o.length - end.length + i] & ID));
	}
	private base(h: string) {
		return h.replace(/r̩$/, '').replace(/(an|in|as|us|is|ant|at|ar)$/, '').replace(/[aāiīuūēō]$/, '') || h;
	}
	readings(w: Word): Reading[] {
		const h = bare(w.head.form);
		const old = /t[iē](aya)?$/.test(h);
		const maybe = this.cites.verb.test(w.form);
		const sure = maybe && (/^to /.test(w.gloss) || old);
		const out: Reading[] = [];
		if (!sure) {
			const target = this.fold(this.cut(w.form));
			out.push({ basis: this.noun(w.head.form, h, target), target, verb: false, sure: true });
		}
		if (sure || (maybe && !this.cites.alike)) out.push({ ...this.verb(w.head.form, h, w.form), verb: true, sure });
		return out;
	}
	private endings() {
		return (this.menu ??= STEMS.filter(([suffix]) => this.cites.cases || !CASE.test(suffix)).map(([suffix, label]) => ({ suffix, label, end: this.ending(suffix) })));
	}
	private noun(head: string, h: string, att: number[]): Basis {
		const verbal = /t[iē]$/.test(h) && h.length > 3 && !/[bcdfghjklmnpqrstvwxyzʰṭḍṇśṣ]t[iē]$/.test(h) && !/[iuīūr̩]t[iē]$/.test(h);
		const end = this.tail(att.map((x) => x & ID));
		if (!verbal) {
			const own = this.tail(this.outcome(head));
			if (own.length === end.length && this.endsIn(end, own)) return { form: head, label: '' };
		}
		let best = null;
		for (const m of this.endings()) if (m.end.length ? this.endsIn(end, m.end) && m.end.length > (best?.end.length ?? 0) : !end.length && !best) best = m;
		let root = verbal ? h.replace(/(aya|a|ā)?t[iē]$/, '') : this.base(h);
		if (!best) return verbal ? { form: root + 'a', label: 'as a noun, -a-' } : { form: head, label: '' };
		const { suffix, label } = best;
		// the ending takes the place of an older one with -k-
		const k = /[aāiīuūēō].*[aiu]k$/.test(root);
		if (k || (suffix.length > 2 && root.endsWith(suffix.slice(0, 2)))) root = root.slice(0, -2); // śuka- + -uka-ka-: śukaka-
		else if (/^i/.test(suffix)) root = root.replace(/iy$/, '');
		else if (/^u/.test(suffix)) root = root.replace(/uv$/, '');
		const form = root + suffix;
		if (form === h) return { form: head, label: '' };
		return { form, label: verbal ? `as a noun, ${label}` : !k ? label : suffix.length === 1 ? 'without -ka-' : `-${suffix.replace('ḣ', 'ḥ')}` + (CASE.test(suffix) ? '' : '-') };
	}
	/** nikalnā: the 3rd person nikle is what continues niṣkalati. */
	private third(form: string): number[] {
		const { inv } = this.fam;
		const u = this.cut(form.replace(this.cites.verb, '')).map((x) => x & ID);
		const n = u.length;
		if (n >= 2 && inv.names[u[n - 1]] === 'u' && this.vowel(u[n - 2])) u[n - 1] = inv.id('v'); // lavati > lave, but lavnā > launā
		else if (n >= 4 && inv.names[u[n - 2]] === 'a' && !this.vowel(u[n - 1]) && !this.vowel(u[n - 3]) && this.vowel(u[n - 4]) && this.drops()) u.splice(n - 2, 1);
		return this.fold([...u, ...this.ending('ati')]);
	}
	/** Whether a short vowel is lost before the ending of the 3rd person. */
	private drops() {
		return !this.outcome('nikkalati').some((x) => this.fam.inv.names[x] === 'a');
	}
	private verb(head: string, h: string, att: string): { basis: Basis; target: number[] } {
		const target = this.third(att);
		const again = /t[iē]aya$/.test(h); // *pacyatē + -aya-
		const isVerb = again || (/t[iē]$/.test(h) && h.length > 3);
		const root = isVerb ? h.replace(/(āpaya|āya|aya|a|ā)?t[iē](aya)?$/, '') : this.base(h).replace(/ak$/, '');
		// the stem of a causative or of a verb made from a noun, unless the root itself ends like that
		const cause = this.outcome('pattāpayati'), from = cause.findIndex((x) => this.name1(x) === 't') + 1;
		if (this.endsIn(target, cause.slice(from)) && !/ā(ti|tē|yati|yatē|payati|dati|hati|nāti)$/.test(h)) return { basis: { form: root + 'āpayati', label: '-āpaya-' }, target };
		return { basis: again ? { form: root + 'ayati', label: '-aya-' } : isVerb ? { form: head, label: '' } : { form: root + 'ati', label: 'as a verb, -ati' }, target };
	}
	/** hullaṛ beside hūl, cʰaṭaknā beside cʰāṭnā: the last consonant of the word shows which suffix to try. */
	others(w: Word): Reading[] {
		const h = bare(w.head.form);
		const verb = this.cites.verb.test(w.form) && (/^to /.test(w.gloss) || /t[iē]$/.test(h));
		const target = verb ? this.third(w.form) : this.fold(this.cut(w.form)).map((x) => x & ID);
		const end = this.tail(target);
		const last = target[target.length - end.length - 1];
		if (last === undefined) return [];
		const root = verb && /t[iē]$/.test(h) ? h.replace(/(āpaya|āya|aya|a|ā)?t[iē]$/, '') : this.base(h).replace(/([aāiīuū])k$/, '');
		if (root.endsWith(this.fam.inv.names[last])) return []; // billā is billa- with its double consonant, not bil-l-
		const suffix = verb ? 'ati' : this.endings().find((m) => m.end.length === end.length && this.endsIn(end, m.end))?.suffix;
		if (!suffix) return [];
		const out: Reading[] = [];
		for (const c of ['ḍ', 'l', 'll', 'r', 'kk', 'n', 'ṭṭ']) {
			const o = this.outcome('patta' + c + suffix);
			if (o[o.length - end.length - 1] !== last) continue;
			for (const v of ['a', 'i', 'u', 'ā', 'ē', 'ō']) out.push({ basis: { form: root + v + c + suffix, label: `-${v}${c}-` }, target, verb, sure: true });
		}
		return out;
	}
}
