// What the lab has to know about each language: which old form a word is tested from, and how its
// words are written. The dictionary gives a headword (hásta-); the word itself often continues it with
// a suffix (hastaka-). Which one it was shows in the ending of the word, so that decides, and the page
// always says so. An old verb stands there in the 3rd person singular and a modern one in the infinitive,
// which continues a verbal noun. So verbs are tested in both: cale from cálati, and calnā from calanaka-.

import { distance } from './explain.ts';
import type { Family, Law } from './laws.ts';
import { run } from './laws.ts';
import { ACC, ID, type Inventory } from './segments.ts';
import { middleIndoAryan, newIndoAryan } from './spellings.ts';
import type { Note } from './verdict.ts';

export type Basis = { form: string; label: string };
export type Reading = {
	basis: Basis;
	target: number[];
	/** it takes the word for a verb; `sure` if the old word or the meaning says that it is one */
	verb: boolean;
	sure: boolean;
	/** it is the infinitive of a verb, which stands beside the 3rd person singular */
	beside?: boolean;
	/** in which form the word is compared, if the dictionary gives another one: in the nominative */
	as?: string;
	/** what the word has after the part that is compared: a last vowel, as in caliba */
	rest?: string;
};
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
	also?: Also[];
	given?: Note; // a reason for the exceptions among all its later words, if they have no other
};
/**
 * Another form of an old word from which later words are regular: one that an older language has (`from`: Prakrit
 * pomma beside pádma), or, with an empty `from`, the one that the data gives because several languages agree on it
 * (*viggaṭatē beside vigʰaṭatē: Hindi bigaṛnā, Panjabi vigaṛnā, Nepali bigranu).
 */
export type Also = { form: string; from: string; about?: About };
/** What the data says about such a form: whether it is Old or Middle Indo-Aryan, what is other in it, which text or dictionary has it, if any, and who gave it. */
export type About = { stage: string; change: string; attested: string; by: string };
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
	flat?: boolean; // its source does not tell long vowels from short ones
	given?: Note; // the reason for an exception that comes with the data
	/** The form of the old word that this one continues and no rule could find, and what it is: kr̥tvā, gerund, for karṓti. */
	old?: { form: string; name: string; about?: About };
};

/** An old word as the laws read it, written for a reader. */
export const oldWord = (h: Head, form = h.form) => (h.star ? '*' : '') + form;
/** The other form of an old word, as a sentence names it: Prakrit pomma, *viggaṭatē, and alasī, which a text has. */
export const alsoWord = ({ form, from, about }: Also) => (from ? from + ' ' : about?.attested ? '' : '*') + form;
/** Old or Middle Indo-Aryan, where the data says it of such a form. */
export const stageOf = (also?: Also): string | undefined => ({ OIA: 'Old Indo-Aryan', MIA: 'Middle Indo-Aryan' })[also?.about?.stage ?? ''];
/** The same as a headword: where the laws read only its root, or read a compound such as *kon-taŋ without the hyphen, it stands as in the dictionary. */
export const headword = (h: Head) => ((h.root !== undefined || /^\*[^-]+-[^-]/.test(h.source)) && h.source) || oldWord(h);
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

/** Without the accents of its vowels; the mark of ś is none. */
export const bare = (s: string) => s.normalize('NFD').replace(/(?<![a-zȷ])[\u0301\u0300]|(?<=[aeiou])[\u0301\u0300]/g, '').normalize('NFC');

/** Meanings as dictionaries give them for a 3rd person: ‘goes’, ‘*falls’, ‘(intr.) is lost’. */
const DOES = /^[*\s]*(\(?[a-z-]+\.?\)? ){0,2}[a-z-]*[a-z]s\b/;
/** Whether an old word is a verb: 2 yes, 1 perhaps, 0 no. Nouns and numerals end in -ti as well: gáti, sēnāpati, navatí. Turner gives some verbs by the root alone: *caṭṭ. */
function verbal(w: Head): number {
	const h = bare(w.form);
	if (/(?:([kgcjṭḍtdpblr])\1|[kgṭḍpblr])ʰ?$/u.test(h)) return 1;
	if (h.length < 4 || !/t[iē](aya)?$/.test(h) || /(viṁśa|nava|sapta)ti$/.test(h)) return 0;
	if (DOES.test(w.gloss)) return 2;
	return !/[aāēō]t[iē](aya)?$/.test(h) || (w.gloss && /pati$/.test(h)) ? 0 : !w.gloss || /(ē|yati|aya)$/.test(h) ? 2 : 1;
}
const ENDING = /(aya|a)?t[iē](aya)?$/;
/** The ending with everything that a causative leaves out before its -āpaya-: kar- of karōti, cal- of calati and of calāpayati. */
const ROOT = /(āpaya|āya|aya|a|ā|(?<=[aāiīuūēō\u0329].*)ō)?t[iē](aya)?$/;
/** A verb that is a causative itself, such as calāpayati. The ā of stʰāpayati belongs to its root. */
const CAUSATIVE = /[aāiīuūēō\u0329].*āpayat[iē]$/;
/** What is left of an old verb without the ending of the 3rd person: cal- of calati, kār- of kārayati, but yā- of yāti. */
const verbStem = (h: string) => {
	const stem = h.replace(ENDING, '');
	return /[aāiīuūēō\u0329].*[āō]$/.test(stem) ? stem.slice(0, -1) : stem;
};
/** The same, and niryā- of niryāti beside niry-: whether the ā belongs to the root does not show. */
const verbStems = (h: string) => [...new Set([verbStem(h), ...(/[^nṇ]ā$/.test(h.replace(ENDING, '')) ? [h.replace(ENDING, '')] : [])])];
/** With r, r̩ or ṣ before it, the n of a suffix is ṇ: karaṇa beside calana. Pali has n there as well, as in maramāna. */
const join = (stem: string, suffix: string) => (stem + suffix).replace(/(?<=(?:r|r\u0329|ṣ)[aāiīuūēōkgŋpbmyvhʰṁ]*)n(?=[aāiīuūēō])/gu, (n, at) => (at < stem.length ? n : 'ṇ'));
/** The ending of a noun whose stem ends in a consonant: nábʰas, ádʰvan, śván. In a root such as *tʰar 'tremble' or *kʰis 'slip' it is none, since no vowel would be left. */
const LAST = /(?<=[aāiīuūēōv\u0329].*)(an|in|as|us|is|ant|at|ar)$/;
/** Any other consonant at the end: MIA. has disā for díś, and a root such as *kʰēll makes its nouns with -a- as well. */
const CLOSED = /[^aāiīuūēō\u0329]$/;
const after = (stem: string, suffix: string) => (/[āēō]$/.test(stem) ? suffix.replace(/^[ai]/, '') : suffix);
const onStem = (stem: string, suffix: string) => join(stem, after(stem, suffix));

const NOUN = [
	['a', '-a-'], ['ā', '-ā-'], ['ī', '-ī-'], ['i', '-i-'], ['u', '-u-'], ['ū', '-ū-'],
	['aka', '-ka-'], ['ikā', '-ikā-'], ['akā', '-kā-'], ['ika', '-ika-'], ['uka', '-uka-'], ['akka', '-kka-'], ['ikya', '-ikya-'],
	['ara', '-ara-'], ['arā', '-arā-'], ['ala', '-la-'], ['alla', '-lla-'], ['illa', '-illa-'], ['ulla', '-ulla-'], ['ila', '-ila-'], ['ula', '-ula-'], ['ālu', '-ālu-'], ['āla', '-āla-'],
	['aḍa', '-ḍa-'], ['aḍī', '-ḍī-'], ['aḍaka', '-ḍa-ka-'], ['aḍikā', '-ḍikā-'], ['allaka', '-lla-ka-'], ['illaka', '-illa-ka-'], ['ullaka', '-ulla-ka-'], ['ullikā', '-ullikā-'], ['aṭa', '-ṭa-'], ['iya', '-iya-'], ['īya', '-īya-'], ['anta', '-anta-'], ['atā', '-tā-'], ['atva', '-tva-'],
	['ana', '-ana-'], ['anī', '-anī-'], ['inī', '-inī-'], ['in', '-in-'],
	['ati', 'as a verb, -ati'], ['ayati', 'as a verb, -ayati'], ['āyati', 'as a verb, -āyati'], ['yati', 'as a verb, -yati'], ['ita', '-ita-'], ['āpayati', 'as a verb, -āpayati']
];
const VERB = [
	['ati', '-ati'], ['ayati', '-ayati'], ['āpayati', '-āpaya-'], ['yati', '-ya-'], ['iyati', '-iya-'], ['ita', '-ita-'], ['itaka', '-ita-ka-'], ['āpita', '-āpita-'],
	['ana', '-ana-'], ['anā', '-anā-'], ['anaka', '-ana-ka-'], ['āpana', '-āpana-'], ['anta', '-anta-'], ['a', '-a-'], ['aka', '-aka-'], ['ā', '-ā-'], ['ikā', '-ikā-'],
	['itr̩', '-itr̩-'], ['iya', '-iya-'], ['in', '-in-'], ['ira', '-ira-'], ['itavya', '-itavya-'], ['anīya', '-anīya-'],
	['amāna', '-amāna-'], ['yamāna', '-yamāna-'], ['itum', '-itum'], ['itvā', '-itvā'], ['itvāna', '-itvāna'], ['ya', '-ya']
];
/** What Pali and Prakrit made of an old word themselves: causatives in -āvē-, passives in -ijja-, cases that became words of their own. */
const MADE = [
	['āpita', '-āpita-'], ['āpana', '-āpana-'], ['āpaka', '-āpaka-'], ['āpati', '-āpati'], ['āpayati', '-āpayati'], ['apita', '-apita-'],
	['iyyati', '-iyyati'], ['iyya', '-iyya-'], ['iyyanta', '-iyyanta-'], ['āyati', '-āyati'], ['āyita', '-āyita-'], ['ita', '-ita-'], ['ina', '-ina-'], ['inita', '-inita-'],
	['ika', '-ika-'], ['ikā', '-ikā-'], ['ēna', '-ēna'], ['am', '-am'], ['aḣ', '-aḥ', 'pronouns'], ['ē', '-ē', 'pronouns']
];
const PRONOUN = /^(k|y|s|t|ēt|ēṣ|im|an)a$/;

/** A reason that lies in how a word is built or written: its kind, and what to say. */
export type Built = [kind: string, text: string];

export abstract class Language {
	id: string;
	name: string;
	fam: Family;
	/** Only the roots of its words are compared, so nothing in them is an ending. */
	roots = false;
	/** It stands between the old language and the later ones, whose words can continue an irregular one of its own. */
	middle = false;
	/** Its words have endings that the laws know, so a word with one that the old word lacks can have an irregular stem as well. */
	inflected = false;
	/** How much a reading with a label counts less than the plain one, where neither fits. */
	apart = 0.4;
	constructor(id: string, name: string, fam: Family) {
		this.id = id;
		this.name = name;
		this.fam = fam;
	}
	/** Everything a word may be tested from, the most direct first. */
	abstract readings(w: Word): Reading[];
	/** The word as it stands, tested from the form of the old word that the data names for it. */
	named({ form, old }: Word): Reading {
		return { basis: { form: old!.form, label: old!.name }, target: this.fold(this.cut(form)), verb: false, sure: true };
	}
	/** A word of the dictionary in the spelling that the laws write; null for a part of a word. */
	spell(word: string, _source?: string): string | null {
		return word;
	}
	/** Whether a source leaves out which vowels are long. */
	flat(_source: string): boolean {
		return false;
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
	middle = true;
	inflected = true;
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
	/** Whether the last two sounds of a word are those of a suffix. */
	private ends2(suffix: string, target: number[]): boolean {
		const e = this.end(suffix), [n, retro] = ['n', 'ṇ'].map((x) => this.fam.inv.id(x));
		for (let i = 1; i <= Math.min(2, e.length); i++) {
			const x = target[target.length - i] & ID;
			if (e[e.length - i] !== x && !(e[e.length - i] === n && x === retro)) return false;
		}
		return true;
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
		const both = (stem: string, suffix: string, label: string) => {
			add(join(stem, suffix), label);
			add(stem + suffix, label);
		};
		add(w.head.form, '');
		const fits = (suffix: string) => this.ends2(suffix, target);
		const verb = verbal(w.head);
		if (verb) {
			add(h.replace(/t[iē]$/, 'ti'), '3rd sg. -ti');
			for (const stem of verbStems(h)) {
				const long = /[āēō]$/.test(stem);
				for (const [s, label] of VERB) if (fits(long ? s.replace(/^[ai](?=t)/, 'ā') : s)) both(stem, after(stem, s), long ? label.replace(/^-[ai](?=t)/, '-') : label);
			}
			if (verb > 1) return out;
		}
		if (/viṁśati$/.test(h)) for (const s of ['', 'm']) add(h.slice(0, -2) + s, 'without -ti');
		let b = h.replace(/r̩$/, '').replace(LAST, '').replace(/[aāiīuūēō]$/, '');
		if (!b) b = h;
		for (const [s, label] of NOUN) if (fits(s) && (s !== 'yati' || w.head.stem)) both(b, s, label);
		const v = /r̩$/.test(h) ? 'u' : (h.match(/([aiu])[nsr]?$/)?.[1] ?? 'a');
		if (fits('aka') || v !== 'a') add(b + v + 'ka', '-ka-');
		if (fits('akā') || v !== 'a') add(b + v + 'kā', '-kā-');
		if (/ā$/.test(h)) add(h + 'kā', '-kā-');
		const short = b.match(/^(.*[aāiīuūēō].*)[aiu]k$/)?.[1]; // kʰaṇḍa beside kʰaṇḍaka, ajjiā 'grandmother' beside āryaka
		if (short) for (const [s, label] of NOUN) if (fits(s)) both(short, s, s.length === 1 ? 'without -ka-' : label);
		return out;
	}
	others(w: Word): Reading[] {
		const h = bare(w.head.form), target = this.cut(w.form);
		// puñjāvia from puñja, sikkʰāvaṇa from śikṣaṇa, uraṁ from úras
		const stems = [...new Set([...(verbal(w.head) ? verbStems(h) : []), ...[/[aāiīuūēō]$/, /([aiu]k|it|i?y|an|in)[aāiīuūēō]$/, /(as|an|ant|is|us)a?$/].map((end) => h.replace(end, ''))])].filter((stem) => stem !== h && stem);
		return MADE.filter(([s, , only]) => (!only || PRONOUN.test(h)) && this.ends2(s, target)).flatMap(([s, label]) =>
			stems.flatMap((stem) => [onStem(stem, s), stem + after(stem, s)].map((form) => ({ basis: { form, label }, target, verb: false, sure: true })))
		);
	}
	because(w: Word, out: number[], target: number[]): Built | null {
		const [word, old] = [w.form, bare(w.head.form)].map((form) => AGAIN.test(form.normalize('NFD')));
		return word && !old ? ['affix', ALIKE] : added(out, target, this.fam.inv);
	}
}

/** How the dictionaries write a modern language. */
export type Modern = {
	/** the ending of the form by which they cite a verb: karnā */
	verb: RegExp;
	/** the ending of the old verbal noun that this form continues: calnā, from calanaka- */
	noun?: string;
	/** the same of a causative, where it is not that one after -āp-: karāna, from kārāpana- */
	causal?: string;
	/** a last vowel which this form has and the laws take away: caliba */
	last?: RegExp;
	/** they cite it by its stem, which is also the imperative */
	stem?: boolean;
	/** they cite it in the 3rd person singular, whose ending shows its class, or by the stem of that; the form that `verb` describes is the 1st person */
	third?: boolean;
	/** what became of a vowel depends on the old accent, so a word keeps that when it gets another ending */
	accent?: boolean;
	/** nouns end like that too, so only the meaning or the old word can show that a word is a verb */
	alike?: boolean;
	/** what the causative suffix, -āv- in the 3rd person, becomes before that ending: kamāve, but kamūṇo */
	cause?: RegExp;
	/** what stands there in the 3rd person, where it is not āv: Kotgarhi kəma-e beside kəmau-ṇõ */
	caused?: string;
	/** the vowel that is lost before the ending of the 3rd person, where it is not written a: Kotgarhi bisr-e beside bisər-nõ */
	schwa?: string;
	/** the endings of nouns go back to the nominative: -o from -akaḥ, -ũ from -akam */
	cases?: boolean;
	/** false: there is one i and one u, and the books write them long or short by habit */
	quantity?: boolean;
	/** e and o are short or long, as in Sinhala; elsewhere they are always long and written without a mark */
	mid?: boolean;
	/** endings of the oblique cases in which the dictionaries also quote a noun, and what they are: -asya of the Kashmiri dative */
	oblique?: [string, string][];
	/** short vowels are written above the line, and ü is another vowel than u, as in Kashmiri */
	raised?: boolean;
	/** the dictionaries give nouns with an ending that came in later, and the laws lead to the word without it: Sinhala gama, gam */
	bare?: RegExp[];
	/** every verb has taken over the endings of those in -ati, as in Sinhala and Dhivehi, and the vowel before the ending by which dictionaries cite it only shows its class: galanavā from gālayati */
	level?: { /** the ending of those made from the old passive in -īya- */ passive: RegExp; /** what makes a verb a causative */ cause: RegExp; /** it stands before every ending, as in Khowar -eik, -eir */ kept?: boolean };
	/** letters that the script keeps apart and the language does not; the third member names the sources of which that is true, if it is not true of all */
	letters?: [RegExp, string, RegExp?][];
	/** the same, where the accent still has to be seen */
	marks?: [RegExp, string][];
	/** sources that do not write which vowels are long: their words are compared with the length that the laws give them */
	flat?: RegExp;
	/** n or ṇ after r and ṛ, and a double or a single consonant before another one, as the writer likes */
	either?: boolean;
	/** false: a double consonant after a short vowel is often written as a single one */
	doubles?: boolean;
	/** what a vowel at the end of a noun can stand for, where its own ending does not show it: Bengali bene beside bāniyā, kuṭo beside kuṭā */
	worn?: Record<string, string[]>;
	/** the words are quoted from texts, in any case and person: what can follow the stem of a verb */
	text?: RegExp;
	/** a nasal before a stop is written as a consonant or with the sign that makes the vowel nasal, as the writer likes: bandʰa, bãdʰa */
	nasals?: boolean;
};
/** What follows a noun in the older texts, and how it ends without that, in the nominative: gʰarahi, gʰare beside gʰara. */
const CASES: [RegExp, string[]][] = [
	[/^(?:h[iīuūa]|[nṇ][iīau]|nʰ[iīau])?ṁ?$/u, ['']],
	[/^(?:ai|au|[eoāiu])ṁ?$|^aṁ$|^a(?:h[iīuūa]|[nṇ][iīau]|nʰ[iīau])ṁ?$/u, ['a', 'ā']],
	[/^iy?(?:ā|ai|au|ah[iīu]|an[iīau]|anʰ[iīau])ṁ?$/u, ['ī', 'i']]
];

// Every ending that an old word may have had in place of the one in the dictionary. The first one that
// gives the ending of the modern word counts.
const STEMS: [string, string][] = [
	['a', '-a-'], ['aka', '-ka-'], ['ā', '-ā-'], ['i', '-i-'], ['aḣ', '-aḥ'], ['u', '-u-'], ['ikā', '-ikā-'], ['uka', '-uka-'], ['akā', '-kā-'], ['ikaka', '-ika-ka-'], ['ukaka', '-uka-ka-'],
	['akaḣ', '-kaḥ'], ['akam', '-kam'], ['ikam', '-ikam'], ['ikakaḣ', '-ika-kaḥ'], ['ikakam', '-ika-kam'], ['ukakaḣ', '-uka-kaḥ'], ['ukakam', '-uka-kam']
];
type Ending = { suffix: string; label: string; end: number[] };
/** Endings of the nominative and not of the stem. */
const CASE = /[ḣm]$/;
// Nouns, adjectives and participles that the modern languages have made of their verbs.
const FORMED = ['ana', 'anaka', 'anikā', 'anta', 'antaka', 'antikā', 'āpa', 'āpana', 'āpanikā', 'āpikā', 'āpuka'];
const [V, C, A] = ['[aeiouɛɔəæ][\u0303\u0304]*', '[^aeiouɛɔəæ\u0303\u0304-]', '(?:a\u0304?)?'];
const whole = (way: string) => new RegExp(`^(?:${way})$`, 'u');
/** māmā, kaṭkaṭī, mārā-mārī */
const TWICE = whole(`(${C}+${V}(?:.*${C})?)-?\\1|(${C}+${V}.*${C})${A}-?\\2(?:${V}.{0,4}|na\u0304?u?)?`);
/** dʰūm-dʰām */
const VARIED = whole(`(${C}+)${V}(${C}+)${A}-?\\1${V}\\2${A}`);
/** āmnā-sāmnā; and haṛbaṛ, which only shows if the old word has one syllable or is double as well: candan is neither. */
const ECHO = whole(`${C}*(${V}.*)${A}-${C}*\\1.{0,3}`), CLOSE = whole(`${C}+(${V}(?:(?![nm])${C})+)${A}${C}+\\1(?:${V}.{0,4})?`);
const ONE = whole(`${C}*${V}${C}*`), DOUBLE = whole(`${C}*(${V}${C}+)${V}${C}+\\1(?:${V})?`);
/** pʰurapʰura in Prakrit, and whatever follows */
const AGAIN = new RegExp(`^(${C}+)(${V}${C}+)${V}(?:${C}?\\1|h)\\2`, 'u');
const ALIKE = 'doubled, and its two halves are kept alike';
const LEARNED = 'it still has the form of the Sanskrit word, so it was taken over from there';
/** What no inherited word has kept: a single stop between two vowels, or two different consonants in a row, other than a nasal and its stop. */
const UNWORN = /[aiueo]\u0304?(?:(?:[kgcjpb]|[td]\u0323?)ʰ?[aiueo]|([kgcjtdpbrlsh])\u0323?ʰ?(?!\1)[b-df-hj-np-tv-z]|[nmŋ]\u0323?[ymnrl])/u;
/** The word has what the laws give and more beside it, which the old word does not have: gʰar-bār ‘household’ beside dvā́ra. */
function added(out: number[], target: number[], inv: Inventory): Built | null {
	const more = target.length - out.length, vowel = (w: number[]) => w.some((x) => inv.feats[x & ID].v), name = (w: number[]) => inv.spell(w).replace(/-/g, '');
	const at = (from: number) => out.every((x, i) => (x & ID) === (target[from + i] & ID));
	if (more < 1 || out.length < 3 || !vowel(out)) return null;
	if (at(more) && vowel(target.slice(0, more))) return ['affix', `regular, but ${name(target.slice(0, more))}- stands before it`];
	return more > 3 && at(0) ? ['affix', `regular, but -${name(target.slice(out.length))} stands after it`] : null;
}
/** Whether a word is said twice or followed by an echo of itself, in words. */
function doubled(later: string, old: string): string {
	const [word, head] = [later, old.replace(ENDING, '').replace(/(?<=..)[aāiīuūēō]$/, '')].map((s) => s.normalize('NFD'));
	if (TWICE.test(word)) return ALIKE;
	if (VARIED.test(word)) return 'doubled, with another vowel in one half';
	return ECHO.test(word) || (CLOSE.test(word) && (ONE.test(head) || DOUBLE.test(head))) ? 'followed by an echo of itself' : '';
}
/** An ending as it is written for a reader: -ana-ka-, -anakaḥ. */
const written = (suffix: string) => '-' + suffix.replace(/(?<=..)k(a|ā|aḣ|am)$/, '-$&').replace('ḣ', 'ḥ') + (CASE.test(suffix) ? '' : '-');
/** nikalnā, where its stem is that of the 3rd person: nikle continues niṣkalati. */
const THIRD = 'in the 3rd person singular', NOMINATIVE = 'in the nominative', STEM = 'without the ending of the nominative';
const LENGTH = 'with the vowel length that its source leaves out';

/**
 * A modern language whose laws themselves say which ending a word continues: gʰoṛā has the one that they
 * make of -aka-. A verb is tested in the 3rd person singular, as the dictionary gives the old one, cale from
 * cálati, and beside it in the infinitive, calnā from the verbal noun calanaka-. Often only one of the two
 * comes out right and the other has its stem: the laws shorten the vowel of ā̃knā but not that of ā̃ke.
 */
export class NewIndoAryan extends Language {
	inflected = true;
	private cites: Modern;
	private laws: Law[] = [];
	private outcomes = new Map<string, number[]>();
	private menu: Ending[] | null = null;
	constructor(id: string, name: string, fam: Family, cites: Modern) {
		super(id, name, fam);
		this.cites = cites;
	}
	spell(word: string, source = '') {
		const form = newIndoAryan((this.cites.marks ?? []).reduce((f, [from, to]) => f.replace(from, to), word), this.cites.quantity, this.cites.mid, this.cites.raised);
		return form && (this.cites.letters ?? []).reduce((f, [from, to, only]) => (only && !only.test(source) ? f : f.replace(from, to)), form).normalize('NFC');
	}
	flat(source: string) {
		return !!this.cites.flat?.test(source);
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
		const w = o.filter((x, i) => {
			if (!i) return true;
			const n = this.name1(x), p = this.name1(o[i - 1]);
			if (n === 'v' && 'uo'.includes(p) && (this.vowel(o[i + 1]) || i === o.length - 1)) return false;
			return !(n === 'y' && 'ieuo'.includes(p) && this.vowel(o[i + 1]));
		});
		if (this.cites.either || this.cites.doubles === false) return this.one(w);
		const nasal = this.cites.nasals ? this.nasal(w) : w;
		return this.cites.text ? this.glides(nasal) : nasal;
	}
	private sound(x: number | undefined) {
		return x === undefined ? '' : this.fam.inv.names[x & ID];
	}
	/** Spelled in one way, for languages with `nasals`. */
	private nasal(w: number[]): number[] {
		const { inv } = this.fam, name = (i: number) => this.sound(w[i]);
		const before = (i: number) => this.vowel(w[i - 1]) && /^[ŋñṇnm]$/.test(name(i)) && /^[kgcjṭḍtdpb]/.test(name(i + 1));
		return w.flatMap((x, i) => (before(i) ? [] : [before(i + 1) ? inv.id(name(i).normalize('NFD').replace(/\u0303|$/, '\u0303').normalize('NFC')) : x]));
	}
	/** Spelled in one way, for words from texts: between a vowel and the ending of the 3rd person stands v, y or nothing, as the writer likes: jāvai, jāai, jāi. */
	private glides(w: number[]): number[] {
		const n = w.length, name = (x: number | undefined) => this.sound(x), out = [...w];
		if (n > 3 && name(out[n - 1]) === 'i' && name(out[n - 2]) === 'a') {
			if (/^[vy]$/.test(name(out[n - 3])) && this.vowel(out[n - 4])) out.splice(n - 3, 1);
			if (/[\u0304eo]/.test(name(out[out.length - 3]).normalize('NFD'))) out.splice(out.length - 2, 1);
		}
		return out;
	}
	/** Spelled in one way, for languages with `either` or without `doubles`. */
	private one(w: number[]): number[] {
		const { names } = this.fam.inv, n = w.length;
		const name = (i: number) => (i >= 0 && i < n ? names[w[i] & ID] : '');
		const sound = (i: number) => (name(i) && !this.vowel(w[i]) ? name(i) : ''); // a consonant
		// pālaṇā or pālṇā: the a before the last syllable
		const a = n > 4 && /^[nṇ]$/.test(name(n - 2)) && name(n - 1) === 'ā' && name(n - 3) === 'a' && sound(n - 4) && !sound(n - 5) ? n - 3 : -1;
		return w.flatMap((x, i) => {
			const c = sound(i);
			if (i === a || (c && sound(i + 1).startsWith(c) && (sound(i + 2) || this.cites.doubles === false))) return [];
			return [c === 'ṇ' && (sound(i - 1) || i - 1 === a) ? (x & ~ID) | this.fam.inv.id('n') : x];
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
	/** What the laws make of an ending, seen on a word of two syllables: -aka- → ā. An ending with the accent can be one that closes with y: -ikā́- → iy. */
	private ending(suffix: string) {
		const o = this.outcome('patt' + suffix), tail = this.tail(o);
		return tail.length || !suffix.normalize('NFD').includes('\u0301') ? tail : [...this.tail(o.slice(0, -1)), ...o.slice(-1)];
	}
	/** The same of the ending of a verb, which can end in a consonant: -ati → e, in Khowar ir. */
	private verbEnding(suffix: string) {
		const o = this.outcome('patt' + suffix), tail = this.tail(o);
		return tail.length ? tail : o.slice(o.findIndex((x) => this.name1(x) === 't') + 1);
	}
	private endsIn(o: number[], end: number[]) {
		return end.length <= o.length && end.every((x, i) => x === (o[o.length - end.length + i] & ID));
	}
	private base(h: string) {
		return h.replace(/r̩$/, '').replace(LAST, '').replace(/[aāiīuūēō]$/, '') || h;
	}
	/** An infinitive as it is compared: without a last vowel that it has and the laws take away. */
	private infinitive({ form }: Word): Pick<Reading, 'target' | 'rest'> {
		const short = this.cites.last ? form.replace(this.cites.last, '') : form;
		return { target: this.fold(this.cut(short)), ...(short === form ? {} : { rest: form.slice(short.length) }) };
	}
	named(w: Word): Reading {
		return { ...super.named(w), ...(this.cites.verb.test(w.form) && this.infinitive(w)) };
	}
	/** Where a word can be divided into a beginning and an ending like this. */
	private divided(form: string, ending: RegExp): string[] {
		const out: string[] = [], written = (s: string) => s.normalize('NFD').replace(/\u0303/g, 'ṁ').normalize('NFC'); // -aũ is -auṁ
		for (let i = form.length - 1; i > 0; i--) if (!/^\p{M}/u.test(form.slice(i)) && ending.test(written(form.slice(i)))) out.push(form.slice(0, i));
		return out;
	}
	/** A word as it stands in a text: a noun is compared in the nominative, a verb in the 3rd person singular. */
	private quoted(w: Word): Reading[] {
		const { head, form } = w, h = bare(head.form), old = verbal(head), says = /^(?:\d+\. |\([a-z ]+\) )*to /.test(w.gloss);
		const out: Reading[] = [], seen = new Set<string>();
		const add = (reading: Reading) => {
			const same = reading.basis.form + ' ' + reading.target.join(' ');
			if (!seen.has(same)) out.push(reading);
			seen.add(same);
		};
		if (!says || !old) {
			const nominatives = CASES.flatMap(([ending, nominative]) => this.divided(form, ending).filter((x) => nominative[0] || this.vowel(this.cut(x).at(-1))).flatMap((x) => nominative.map((end) => x + end)));
			for (const one of [form, ...nominatives]) {
				const target = this.fold(this.cut(one)), as = one === form ? {} : { as: NOMINATIVE };
				if (old < 2) add({ basis: this.noun(head.form, h, target), target, verb: false, sure: true, ...as });
				if (old) add({ basis: this.noun(head.form, h, target, verbStem(h)), target, verb: false, sure: true, ...as });
			}
		}
		if (says || old) for (const stem of this.divided(form, this.cites.text!)) add({ ...this.verb(head.form, h, this.inThird(stem)), verb: true, sure: true, as: THIRD });
		if (out.length) return out;
		const target = this.fold(this.cut(form));
		return [{ basis: this.noun(head.form, h, target, old ? verbStem(h) : undefined), target, verb: false, sure: true }];
	}
	/** A noun without what the language has put after it since: gama, gam-. Before that ending a long vowel is written as a short one: gā, gaya. */
	private stems(form: string): number[][] {
		const all = new Set((this.cites.bare ?? []).map((x) => form.replace(x, '')).filter((x) => x !== form));
		for (const x of [...all]) if (/[aeiouæ]$/.test(x)) all.add((x + '\u0304').normalize('NFC'));
		return [...all].map((x) => this.cut(x)).filter((x) => x.some((y) => this.vowel(y))).map((x) => this.fold(x));
	}
	/** A word as the laws write the length of its vowels, where its source leaves that out: nak beside nāk. */
	private lengthened(word: number[], out: number[]): number[] {
		const { names } = this.fam.inv, short = (w: number[]) => w.map((x) => (this.vowel(x) ? names[x & ID].normalize('NFD').replace('\u0304', '') : names[x & ID]));
		const [a, b] = [short(word), short(out)], off = a.concat('').map((_, i) => b.concat('').map((_, j) => (i && j ? 0 : i + j)));
		const swap = (i: number, j: number) => off[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
		for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) off[i][j] = Math.min(swap(i, j), off[i - 1][j] + 1, off[i][j - 1] + 1);
		const long = [...word];
		for (let i = a.length, j = b.length; i && j;) {
			if (off[i][j] === swap(i, j)) { if (a[--i] === b[--j] && this.vowel(word[i])) long[i] = (word[i] & ~ID) | (out[j] & ID); }
			else if (off[i][j] === off[i - 1][j] + 1) i--;
			else j--;
		}
		return long;
	}
	readings(w: Word): Reading[] {
		const all = this.cites.text ? this.quoted(w) : this.read(w);
		if (w.flat) for (const r of all) {
			const target = this.lengthened(r.target, this.outcome(r.basis.form));
			if (target.some((x, i) => x !== r.target[i])) Object.assign(r, { target, as: r.as ?? LENGTH });
		}
		return all;
	}
	private read(w: Word): Reading[] {
		const { head } = w, h = bare(head.form), old = verbal(head);
		const { noun, causal, stem, alike } = this.cites;
		const cited = this.cites.verb.test(w.form);
		const sure = cited && (/^to /.test(w.gloss) || old > 1 || (!!old && !!alike));
		const target = this.fold(this.cut(w.form));
		const out: Reading[] = [];
		const add = (basis: Basis, verb = false) => out.push({ basis, target, verb, sure: sure || !verb });
		if (!sure) {
			if (old < 2) {
				add(this.noun(head.form, h, target));
				if (!old && CLOSED.test(h) && !LAST.test(h)) add({ form: head.form + 'a', label: '-a-' });
				const end = this.tail(target).map((x) => this.fam.inv.names[x & ID]).join('');
				for (const worn of this.cites.worn?.[end] ?? []) add(this.noun(head.form, h, this.cut(worn)));
			}
			if (/viṁśati$/.test(h)) add({ form: h.slice(0, -2), label: 'without -ti' });
			if (old) {
				const root = verbStem(h);
				if (stem && /^to /.test(w.gloss)) {
					if (!CAUSATIVE.test(h)) add({ form: onStem(root, 'a'), label: 'imperative -a' });
					add({ form: onStem(CAUSATIVE.test(h) ? h.replace(ROOT, '') : root, 'āpaya'), label: 'imperative -āpaya' });
					out.push({ ...this.verb(head.form, h, this.inThird(w.form)), verb: true, sure: false, as: THIRD });
				}
				add(this.noun(head.form, h, target, root));
				if (old > 1) for (const s of FORMED) add({ form: onStem(root, s), label: `as a noun, ${written(s)}` });
			}
			for (const base of this.stems(w.form)) for (const root of [...(old < 2 ? [undefined] : []), ...(old ? [verbStem(h)] : [])])
				out.push({ basis: this.noun(head.form, h, base, root), target: base, verb: false, sure: true, as: STEM });
		}
		if (this.cites.third) { if (old || cited || /^to /.test(w.gloss)) out.push(...this.persons(w, h, cited, sure || old > 1)); }
		else if (sure || (cited && !alike)) {
			const thirds = this.cites.level ? this.levelled(head.form, h, w.form, this.cites.level) : [this.verb(head.form, h, this.third(w.form))];
			for (const third of thirds) out.push({ ...third, verb: true, sure, as: THIRD });
			const { form, label } = thirds[0].basis;
			if (noun) {
				const made = /^-āp/.test(label), suffix = !made ? noun : (causal ?? 'āp' + noun);
				const root = made ? form.replace(/āpa(?:ya)?ti$/, '') : verbStem(bare(form));
				out.push({ basis: { form: onStem(root, suffix), label: (/^as/.test(label) ? 'as a verb, ' : '') + written(suffix) }, ...this.infinitive(w), verb: true, sure, beside: true });
			}
		}
		return out;
	}
	/** A verb that is cited in the 1st or the 3rd person, or by the stem of the 3rd. Each class has an ending of its own there, and a verb can have gone over to another class. */
	private persons({ form, head }: Word, h: string, first: boolean, sure: boolean): Reading[] {
		const isVerb = /t[iē]$/.test(h) && h.length > 3, root = isVerb ? h.replace(ROOT, '') : this.base(h).replace(/ak$/, '');
		const word = this.cut(form), own = isVerb ? /(āpaya|aya|a)?t[iē]$/.exec(h)![1] ?? 'a' : '';
		const classes = [['a', '-a-'], ['aya', '-aya-'], ['āpaya', '-āpaya-']].map(([suffix, label]) => ({ suffix, basis: suffix === own ? { form: head.form, label: '' } : { form: root + suffix + 'ti', label: isVerb ? label : `as a verb, ${label}` } }));
		if (first) return classes.map(({ suffix, basis }) => ({ basis: { form: root + suffix.slice(0, -1) + 'āmi', label: `1st person${basis.label && ', '}${basis.label}` }, target: this.fold(word), verb: true, sure }));
		const ends = classes.map(({ suffix, basis }) => ({ basis, end: this.verbEnding(suffix + 'ti') }));
		return [
			...ends.filter(({ basis, end }) => !basis.label || this.endsIn(word, end)).map(({ basis }) => ({ basis, target: this.fold(word), verb: true, sure })),
			...ends.map(({ basis, end }) => ({ basis, target: this.fold([...word, ...end]), verb: true, sure, as: THIRD }))
		];
	}
	private endings() {
		return (this.menu ??= [...STEMS.filter(([suffix]) => this.cites.cases || !CASE.test(suffix)), ...(this.cites.oblique ?? [])].map(([suffix, label]) => ({ suffix, label, end: this.ending(suffix) })));
	}
	/** The old word with the suffix that the ending of the modern one shows; `verb` is the stem of an old verb. */
	private noun(head: string, h: string, att: number[], verb = ''): Basis {
		const end = this.tail(att.map((x) => x & ID)), word = att.map((x) => x & ID);
		const exact = ({ form }: Basis) => { const o = this.outcome(form); return o.length === word.length && this.endsIn(o, word); };
		if (!verb) {
			const own = this.tail(this.outcome(head)), as = { form: head, label: '' };
			if (own.length === end.length && this.endsIn(end, own) && (!this.cites.oblique || exact(as))) return as;
		}
		// several suffixes can have led to the same ending
		const longest = (e: number[]) => {
			const fit = this.endings().filter((m) => (m.end.length ? this.endsIn(this.vowel(m.end.at(-1)) ? e : word, m.end) : !e.length)), most = Math.max(0, ...fit.map((m) => m.end.length));
			return fit.filter((m) => m.end.length === most);
		};
		// pā̃cvā̃ 'fifth' has the ending of cauṛā, and a nasal
		let fit = longest(end);
		if (!fit.length) fit = longest(end.map((x) => this.fam.inv.id(this.fam.inv.names[x].normalize('NFD').replace('\u0303', '').normalize('NFC'))));
		const ways = fit.map((m) => this.withSuffix(head, h, m, verb));
		// -asya ends in a consonant like kan, so there the whole word decides
		const nearest = () => ways.reduce((a, b) => (distance(this.outcome(b.form), word) < distance(this.outcome(a.form), word) ? b : a));
		return (ways.length > 1 ? (ways.find(exact) ?? (this.cites.oblique && nearest())) : null) ?? ways[0] ?? (verb ? { form: onStem(verb, 'a'), label: 'as a noun, -a-' } : { form: head, label: '' });
	}
	private withSuffix(head: string, h: string, { suffix, label }: Ending, verb: string): Basis {
		if (verb) return { form: onStem(verb, suffix), label: `as a noun, ${label}` };
		let root = this.base(h);
		// the ending takes the place of an older one with -k-
		const k = /[aāiīuūēō].*[aiu]k$/.test(root);
		if (k || (suffix.length > 2 && root.endsWith(suffix.slice(0, 2)))) root = root.slice(0, -2); // śuka- + -uka-ka-: śukaka-
		else if (/^i/.test(suffix)) root = root.replace(/iy$/, '');
		else if (/^u/.test(suffix)) root = root.replace(/uv$/, '');
		const form = join(root, suffix);
		if (form === h) return { form: head, label: '' };
		return { form: this.cites.accent ? this.accented(head, root, form) : form, label: !k ? label : suffix.length === 1 ? 'without -ka-' : `-${suffix.replace('ḣ', 'ḥ')}` + (CASE.test(suffix) ? '' : '-') };
	}
	/** The accent of an old word after its ending has changed: on the same vowel, if that is still there and the ending has no accent of its own. */
	private accented(head: string, root: string, form: string): string {
		const { inv } = this.fam, vowels = (w: number[]) => w.flatMap((x, i) => (this.vowel(x) ? [i] : []));
		const old = inv.cut(head), word = inv.cut(form), at = vowels(old).findIndex((i) => old[i] & ACC);
		if (at < 0 || at >= vowels(inv.cut(root)).length || word.some((x) => x & ACC)) return form;
		word[vowels(word)[at]] |= ACC;
		return inv.spell(word);
	}
	/** The 3rd person of a verb: nikle beside nikalnā. */
	private third(form: string): number[] {
		return this.inThird(form.replace(this.cites.verb, ''));
	}
	private inThird(stem: string): number[] {
		const { inv } = this.fam;
		const u = this.cut(this.cites.cause ? stem.replace(this.cites.cause, this.cites.caused ?? 'āv') : stem).map((x) => x & ID);
		const n = u.length;
		if (n >= 2 && inv.names[u[n - 1]] === 'u' && this.vowel(u[n - 2])) u[n - 1] = inv.id('v'); // lavati > lave, but lavnā > launā
		else if (n >= 4 && inv.names[u[n - 2]] === (this.cites.schwa ?? 'a') && !this.vowel(u[n - 1]) && !this.vowel(u[n - 3]) && this.vowel(u[n - 4]) && this.drops()) u.splice(n - 2, 1);
		return this.fold([...u, ...this.verbEnding('ati')]);
	}
	/** Whether a short vowel is lost before the ending of the 3rd person. */
	private drops() {
		const o = this.outcome('nikkalati');
		let l = o.length - 1;
		while (l > 0 && this.vowel(o[l])) l--;
		return !this.vowel(o[l - 1]);
	}
	private verb(head: string, h: string, target: number[]): { basis: Basis; target: number[] } {
		const again = /t[iē]aya$/.test(h); // *pacyatē + -aya-
		const isVerb = again || (/t[iē]$/.test(h) && h.length > 3);
		const root = isVerb ? h.replace(ROOT, '') : this.base(h).replace(/ak$/, '');
		// the stem of a causative or of a verb made from a noun, unless the root itself ends like that
		const cause = this.outcome('pattāpayati'), from = cause.findIndex((x) => this.name1(x) === 't') + 1;
		if (this.endsIn(target, cause.slice(from)) && !/ā(ti|tē|yati|yatē|payati|dati|vati|hati|nāti)$/.test(h)) return { basis: { form: root + 'āpayati', label: '-āpaya-' }, target };
		return { basis: again ? { form: root + 'ayati', label: '-aya-' } : isVerb ? { form: head, label: '' } : { form: root + 'ati', label: 'as a verb, -ati' }, target };
	}
	/** The same where the classes of verbs have fallen together, in every way that the form allows. */
	private levelled(head: string, h: string, form: string, { passive, cause, kept }: NonNullable<Modern['level']>): { basis: Basis; target: number[] }[] {
		const isVerb = /t[iē]$/.test(h) && h.length > 3, root = isVerb ? h.replace(ROOT, '') : this.base(h).replace(/ak$/, '');
		const ending = (suffix: string, whole = form) => {
			const [stem, end] = [this.cut(whole.replace(this.cites.verb, '')), this.verbEnding(suffix)];
			if (this.name1(stem.at(-1)) === 'a' && this.name1(end[0]) === 'a') stem.pop(); // ka-, kā
			return this.fold([...stem, ...end]);
		};
		if (cause.test(form) && (CAUSATIVE.test(h) || !/[pvm]a(ya)?t[iē]$/.test(h))) {
			const of = kept ? form : form.replace(cause, 'av');
			return [passive.test(form) ? { basis: { form: root + 'āpīyati', label: 'passive of a causative, -āpīya-' }, target: ending('īyati', of) } : { basis: { form: root + 'āpati', label: '-āpaya- with the endings of -ati' }, target: ending('ati', of) }];
		}
		// an old passive can have been made into one again: utpadyatē, uppajjīyati
		const passives = passive.test(form) ? [{ basis: { form: root + 'īyati', label: 'passive, -īya-' }, target: ending('īyati') }] : [];
		if (passives.length && !/yat[iē]$/.test(h)) return passives;
		const plain = isVerb ? h.replace(/(?<=[aāiīuūēō\u0329].*)(?:aya|a|ā|ō)t[iē]$/, 'ati') : root + 'ati';
		return [{ basis: plain === h ? { form: head, label: '' } : { form: plain, label: isVerb ? 'with the endings of -ati' : 'as a verb, -ati' }, target: ending(/īyati$/.test(plain) ? 'īyati' : 'ati') }, ...passives];
	}
	because(w: Word, out: number[], target: number[]): Built | null {
		const old = bare(w.head.form), short = w.form.replace(this.cites.verb, ''), how = doubled(w.form, old) || doubled(short, old);
		if (how) return ['affix', how];
		const learned = !w.head.star && this.written(old).some((x) => UNWORN.test(x + 'a') && [w.form, short].some((y) => this.written(y).includes(x)));
		return learned ? ['loan', LEARNED] : added(out, target, this.fam.inv);
	}
	/** A word without its ending, and without the letters that are only another way to write it: prakaṭ for Sanskrit prakaṭa and for prakaṭaṇẽ. */
	private written(word: string): string[] {
		const s = word.normalize('NFD').replace(/(?<=[eo])\u0304|(?<=s)[\u0301\u0323]/g, '').replace(/(?:m\u0307|n[\u0303\u0323]?|ŋ|m|\u0303)(?=[kgcjtdpb])/g, 'n').replace(/n[\u0303\u0323]/g, 'n').replace(/r\u0329/g, 'ri').replace(/v/g, 'b').replace(/^y/, 'j');
		const same = this.cites.quantity === false ? s.replace(/(?<=[iu])\u0304/g, '') : s;
		return [...new Set([same.replace(/a(?:h\u0307|m)?$/, ''), same.replace(/(?:ay|a)?ati?e?$/, '')])].filter((x) => x.replace(/\p{M}|ʰ/gu, '').length > 2);
	}
	/** hullaṛ beside hūl, cʰaṭaknā beside cʰāṭnā: the last consonant of the word shows which suffix to try. */
	others(w: Word): Reading[] {
		const h = bare(w.head.form);
		const verb = this.cites.verb.test(w.form) && (/^to /.test(w.gloss) || verbal(w.head) > 1);
		const target = verb ? this.third(w.form) : this.fold(this.cut(w.form)).map((x) => x & ID);
		const end = this.tail(target);
		const last = target[target.length - end.length - 1];
		if (last === undefined) return [];
		const root = verb && /t[iē]$/.test(h) ? h.replace(ROOT, '') : this.base(h).replace(/([aāiīuū])k$/, '');
		const suffix = verb ? 'ati' : this.endings().find((m) => m.end.length === end.length && this.endsIn(end, m.end))?.suffix;
		if (!suffix) return [];
		const out: Reading[] = [];
		// Turner gives kʰaṭolā under “kʰáṭvā with -l-”, which Jambu writes *kʰaṭval-: the vowel can be another
		const made = w.head.stem && /-\d/.test(w.head.id) && /^(.*[^aāiīuūēō])a(ṭṭ|kk|ll?|[ḍrn])$/u.exec(root);
		if (made) return ['i', 'ī', 'u', 'ū', 'ā', 'ē', 'ō'].map((v) => ({ basis: { form: made[1] + v + made[2] + suffix, label: `-${v}${made[2]}-` }, target, verb, sure: true, ...(verb ? { as: THIRD } : {}) }));
		if (root.endsWith(this.fam.inv.names[last])) return []; // billā is billa- with its double consonant, not bil-l-
		for (const c of ['ḍ', 'l', 'll', 'r', 'kk', 'n', 'ṭṭ']) {
			const o = this.outcome('patta' + c + suffix);
			if (o[o.length - end.length - 1] !== last) continue;
			for (const v of ['a', 'i', 'u', 'ā', 'ē', 'ō']) out.push({ basis: { form: root + v + c + suffix, label: `-${v}${c}-` }, target, verb, sure: true, ...(verb ? { as: THIRD } : {}) });
		}
		return out;
	}
}
