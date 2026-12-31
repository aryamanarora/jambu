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
export type Reading = { basis: Basis; target: number[]; verb: boolean; sure: boolean };
export type Head = {
	id: string;
	form: string; // in the spelling that the laws read, without an asterisk
	source: string; // as the source writes it, where that is different
	gloss: string;
	stem: boolean;
	star?: boolean; // attested nowhere
	proposed?: boolean; // Jambu's own suggestion, which nobody has judged yet
	fresh?: boolean; // a set that is not in Jambu yet: shown, never counted
	about?: string; // where the form comes from
};
export type Word = {
	id: string;
	head: Head;
	form: string; // in the spelling that the laws write
	source: string; // as the source writes it
	gloss: string;
	ref: string;
	note: string; // what the dictionary says about it
	crossed?: boolean; // the dictionary says that it is mixed with another word
	given?: Note; // the reason for an exception that comes with the data
};

/** An old word as it is written for a reader. */
export const oldWord = (h: Head) => (h.star ? '*' : '') + h.form;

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

export abstract class Language {
	id: string;
	name: string;
	fam: Family;
	constructor(id: string, name: string, fam: Family) {
		this.id = id;
		this.name = name;
		this.fam = fam;
	}
	/** Everything a word may be tested from, the most direct first. */
	abstract readings(w: Word): Reading[];
	/** A word of the dictionary in the spelling that the laws write; null for a part of a word. */
	spell(word: string): string | null {
		return word;
	}
	/** The same stem with a suffix that the dictionary does not mention. Only asked when nothing else fits. */
	others(_w: Word): Reading[] {
		return [];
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

/** Hindi and its sisters: the last letters of the modern word say what it continues. */
export class CentralIndoAryan extends Language {
	spell(word: string) {
		return newIndoAryan(word);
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
			return !(n === 'y' && 'ie'.includes(p) && this.vowel(o[i + 1]));
		});
	}
	/** nikalnā: the 3rd person nikle is what continues niṣkalati. */
	third(inf: string): number[] {
		const inv = this.fam.inv;
		const u = this.cut(inf.replace(/nā$/, ''));
		const n = u.length;
		// lavati > lave, but lavnā > launā
		if (n >= 2 && inv.names[u[n - 1] & ID] === 'u' && this.name1(u[n - 2]) === 'a') return [...u.slice(0, -1), inv.id('v'), inv.id('e')];
		if (n >= 4 && inv.names[u[n - 2] & ID] === 'a' && !this.vowel(u[n - 1]) && !this.vowel(u[n - 3]) && this.vowel(u[n - 4])) u.splice(n - 2, 1);
		return [...u, inv.id('e')];
	}
	readings(w: Word): Reading[] {
		const h = bare(w.head.form);
		const maybe = /nā$/.test(w.form);
		const sure = maybe && (/^to /.test(w.gloss) || /t[iē]$/.test(h));
		const out: Reading[] = [];
		const add = (basis: Basis, verb: boolean) => out.push({ basis, target: this.fold(verb ? this.third(w.form) : this.cut(w.form)), verb, sure: !verb || sure });
		if (!sure) for (const b of this.nouns(w.head.form, h, w.form)) add(b, false);
		if (maybe) add(this.verb(w.head.form, h, w.form), true);
		return out;
	}
	private base(h: string) {
		return h.replace(/r̩$/, '').replace(/(an|in|as|us|is|ant|at|ar)$/, '').replace(/[aāiīuūēō]$/, '') || h;
	}
	private verb(head: string, h: string, att: string): Basis {
		const isVerb = /t[iē]$/.test(h) && h.length > 3;
		const root = isVerb ? h.replace(/(āpaya|āya|aya|a|ā)?t[iē]$/, '') : this.base(h).replace(/ak$/, '');
		// a stem in -ā is a causative or a verb made from a noun, unless the root itself ends in ā
		if (/ānā$/.test(att) && !/ā(ti|tē|yati|yatē|payati|dati|hati|nāti)$/.test(h)) return { form: root + 'āpayati', label: '-āpaya-' };
		return isVerb ? { form: head, label: '' } : { form: root + 'ati', label: 'as a verb, -ati' };
	}
	private nouns(head: string, h: string, att: string): Basis[] {
		const verbal = /t[iē]$/.test(h) && h.length > 3 && !/[bcdfghjklmnpqrstvwxyzʰṭḍṇśṣ]t[iē]$/.test(h) && !/[iuīūr̩]t[iē]$/.test(h);
		const root = verbal ? h.replace(/(aya|a|ā)?t[iē]$/, '') : '';
		const s = root || this.base(h);
		const as = (form: string, label: string) => [{ form, label }];
		if (/iā$/.test(att) && !/iyaka$|ikaka$/.test(h)) return as(s.replace(/([ai]k|iy)$/, '') + 'ikaka', '-ika-ka-');
		if (/uā$/.test(att) && !/ukaka$/.test(h)) return as(s.replace(/([auū]k|uv)$/, '') + 'ukaka', '-uka-ka-');
		if (/ā$/.test(att)) return /[aāiīuūr̩]ka$/.test(h) ? as(head, '') : as(s + 'aka', root ? 'as a noun, -aka-' : '-ka-');
		if (/ī$/.test(att)) return /ik[aā]$/.test(h) ? as(head, '') : as(s.replace(/ak$/, '') + 'ikā', '-ikā-');
		if (/ū$/.test(att)) return /[uū]k[aā]$/.test(h) ? as(head, '') : as(s.replace(/ak$/, '') + 'uka', '-uka-');
		const out: Basis[] = [];
		if (/ak[aā]$/.test(h) && !/[aāo]$/.test(att)) out.push({ form: h.replace(/ak([aā])$/, '$1'), label: 'without -ka-' });
		out.push({ form: root ? root + 'a' : head, label: root ? 'as a noun, -a-' : '' });
		return out;
	}
	/** hullaṛ beside hūl, cʰaṭaknā beside cʰāṭnā: the last consonant of the word shows which suffix to try. */
	others(w: Word): Reading[] {
		const h = bare(w.head.form);
		const verb = /nā$/.test(w.form) && (/^to /.test(w.gloss) || /t[iē]$/.test(h));
		const target = this.fold(verb ? this.third(w.form) : this.cut(w.form));
		const { feats, names } = this.fam.inv;
		let i = target.length - 1;
		while (i > 0 && feats[target[i] & ID].v) i--;
		const last = names[target[i] & ID];
		const cs = SUFFIX[last];
		if (!cs) return [];
		const root = verb && /t[iē]$/.test(h) ? h.replace(/(āpaya|āya|aya|a|ā)?t[iē]$/, '') : this.base(h).replace(/([aāiīuū])k$/, '');
		if (root.endsWith(last)) return []; // billā is billa- with its double consonant, not bil-l-
		const end = verb ? (/ānā$/.test(w.form) ? ['āpayati'] : ['ati']) : /ā$/.test(w.form) ? ['aka'] : /ī$/.test(w.form) ? ['ikā'] : /ū$/.test(w.form) ? ['uka'] : ['a'];
		const out: Reading[] = [];
		for (const c of cs) for (const v of ['a', 'i', 'u', 'ā', 'ē', 'ō']) for (const e of end)
			out.push({ basis: { form: root + v + c + e, label: `-${v}${c}-` }, target, verb, sure: true });
		return out;
	}
}
/** Which suffixes a consonant near the end of a word can come from. */
const SUFFIX: Record<string, string[]> = { ṛ: ['ḍ'], l: ['l', 'll'], r: ['r'], k: ['kk'], n: ['n'], ṭ: ['ṭṭ'] };
