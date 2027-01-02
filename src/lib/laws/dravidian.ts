// How Dravidian words are read for the laws. Only the root of a word is compared: its first consonant,
// its first vowel, and the consonant or cluster after it. What follows differs from word to word, but
// some laws look at the vowel that comes next (Telugu e and o before a), so that one is kept as well.

import { Language, type Built, type Reading, type Word } from './language.ts';
import { ID } from './segments.ts';
import type { FamilyInfo } from './source.ts';

const nfc = (s: string) => s.normalize('NFC');
const nfd = (s: string) => s.normalize('NFD');

/** A word cut to its root. */
export type Root = {
	form: string;
	/** the vowel after it as the laws see it: a, ay, i or u; '' for none or one that only helps to speak; '?' for another */
	next: string;
	/** l or r stands before the vowel and not after it, as in Telugu rē- from *er- */
	moved: boolean;
	/** a suffix begins with a consonant, which may have changed the one of the root */
	joined: boolean;
};

const VOWELS = 'aiueoɛɔəɨɯøöüɵʉEʌ';
const isVowel = (x: string) => VOWELS.includes(nfd(x)[0]);
const isLong = (x: string) => nfd(x).includes('\u0304') || x.includes('ː');
const sounds = (s: string) => (nfd(s).match(/.[\u0300-\u036fʰːˑ]*/gsu) ?? []).map(nfc);

const VELAR = 'kgqxɣ', PALATAL = 'cj', RETROFLEX = 'ṭḍ', LABIAL = 'pb';
/** Languages without long consonants, or whose books write them by habit. */
const SINGLE = new Set(['Kota', 'Toda', 'Gondi', 'Konda', 'Pengo', 'Manda', 'Kui', 'Kuwi', 'Kolami', 'Naikri', 'Naiki', 'Parji', 'Gadaba', 'Kurux', 'Malto', 'Brahui']);

/** The first word of an entry without what the book adds to it, and without the ending by which it cites a verb. */
function stem(word: string, lang: string): string {
	let f = nfc(word).replace(/\(.*?\)|\[.*?\]/g, '').replace(/&.*/s, '').split(/[,;/=]/)[0].trim().split(' ')[0].replace(/^[-*.'?!\d ]+|[-*.'?!\d ]+$/g, '');
	if (lang !== 'Kui' && lang !== 'Kuwi') f = f.replace(/'/g, ''); // there it is a sound
	f = f.replace(/ṉ/g, 'n').replace(/ε/g, 'ɛ').replace(/[·ⁿᵃᵉⁱᵒᵘ-]/g, '').replace(/Q/g, lang === 'Toda' ? 'θ' : 'ʔ');
	const long = sounds(f).length;
	if (lang === 'Kurux' && long > 3) f = f.replace(/(?<=.)nā$/u, '');
	if (lang === 'Brahui' && long > 4) f = f.replace(/(ing|eng)$/, '');
	if (lang === 'Gondi' && long > 5) f = f.replace(/(iltānā|tānā|ānā)$/, '');
	return f;
}

export function dravidianRoot(word: string, lang: string): Root | null {
	// a nasal vowel loses its mark, ñ keeps it; the accent is length in Malto and says nothing elsewhere
	let f = nfd(stem(word, lang)).replace(/([aeiouɨəɛɔøʉʌEAOIU\u0304\u0301\u0300\u0323\u0308\u0306]+)\u0303/gu, '$1');
	const plain = (x: string) => x.replace(/[\u0301\u0300]/g, '');
	if (lang === 'Malto') f = f.replace(/\u0301/g, '\u0304').replace(/tʰ/g, 'd');
	else if (lang === 'Toda') f = f.split(/s[\u0301\u030C]/u).map(plain).join('ś'); // the stroke of ś is no accent there
	else f = plain(f);
	f = nfc(f).replace(/ń/g, 'ñ').replace(/ζ|z\u0321/gu, 'z');
	if (lang === 'Konda') f = f.replace(/R/g, 'ṟʱ');
	let s = sounds(f.replace(/ʰ/g, '').replace(/ʱ/g, 'ʰ')).map((x) => (x === 'ṉ' ? 'n' : x));
	if (lang === 'Naikri' || lang === 'Tulu' || lang === 'Malayalam') s = s.map((x) => (x === 'ś' ? 's' : x));
	if (lang === 'Malayalam') s = s.map((x, i) => (x === 's' && i ? 'y' : x));

	const at = s.findIndex(isVowel);
	if (at < 0) return null;
	const first = s.slice(0, at).filter((x, k, all) => !k || x !== all[k - 1]); // Kuwi vvah- is vah-
	const vowel = ({ E: 'e', ɛ: 'e', ạ: 'a', ɔ: 'o' } as Record<string, string>)[s[at]] ?? s[at];
	let rest = s.slice(at + 1);
	// kai is kay, and kauḷ- is kavḷ-
	if ((vowel === 'a' || vowel === 'o') && (rest[0] === 'i' || rest[0] === 'u') && !(rest.length > 1 && isVowel(rest[1]))) rest = [rest[0] === 'i' ? 'y' : 'v', ...rest.slice(1)];
	let end = rest.findIndex(isVowel);
	if (end < 0) end = rest.length;
	let cons = rest.slice(0, end);
	const after = rest[end] ?? '', then = rest[end + 1] ?? '';
	// Kota: the i or e of the next syllable is heard before the consonant
	const early = lang === 'Kota' && cons.length > 1 && cons[0] === 'y' && 'ṛrlḷṇnṭtcjd'.includes(cons[1]);
	if (early) cons = cons.slice(1);
	// a nasal is spoken where the stop after it is, also where the source writes ṁ for it: aṁṭu is aṇṭu
	cons = cons.map((x, k) => (!'ṁṃ'.includes(x) ? x : k + 1 < cons.length && (VELAR + PALATAL + RETROFLEX + 'tdṯḏ').includes(cons[k + 1]) ? 'n' : 'm'));
	for (let k = 0; k + 1 < cons.length; k++) {
		const stop = cons[k + 1];
		if (!('nŋ'.includes(cons[k]) || ('ṇñ'.includes(cons[k]) && !(VELAR + LABIAL).includes(stop)))) continue;
		if (VELAR.includes(stop)) cons[k] = 'ŋ';
		else if (PALATAL.includes(stop)) cons[k] = 'ñ';
		else if (RETROFLEX.includes(stop)) cons[k] = 'ṇ';
	}
	const [a, b] = cons;
	const double = cons.length > 1 && a === b;
	const nasal = cons.length > 1 && ((a === 'ŋ' && VELAR.includes(b)) || (a === 'ñ' && PALATAL.includes(b)) || (a === 'ṇ' && RETROFLEX.includes(b)) || (a === 'm' && LABIAL.includes(b))
		|| (a === 'n' && ('tdṯḏ'.includes(b) || (b === 'ṟ' && (lang === 'Tamil' || lang === 'Konda')) || (b === 'z' && lang === 'Konda'))));
	let close = cons.slice(0, 1);
	if (nasal) close = cons.slice(0, 2);
	else if (double && !['ł̣', 'ṛ', 'ṛ̆'].includes(a) && !'mnṇñŋlḷrṟyvsł'.includes(a)) close = cons.slice(0, SINGLE.has(lang) && ('kcṭtṯpqxsfh'.includes(a) || lang === 'Gondi') ? 1 : 2);
	else if (double && a === 'ṟ' && (lang === 'Tamil' || lang === 'Malayalam')) close = cons.slice(0, 2);

	const letter = after && nfd(after)[0];
	let next = !after ? '' : letter === 'a' ? (after === 'a' && (then === 'i' || then === 'y') && ['Tamil', 'Malayalam', 'Kannada', 'PDr'].includes(lang) ? 'ay' : 'a')
		: 'eɛ'.includes(letter) ? 'ay' : letter === 'i' ? 'i' : 'uɯɨ'.includes(letter) ? 'u' : letter === 'o' ? 'a' : '?';
	if (next === 'u' && (double || isLong(vowel) || cons.length > 1) && !then) next = ''; // the vowel that only helps to speak: kāṭu
	if (early && (next === '' || next === '?')) next = 'i';

	const joined = cons.length > close.length && !double;
	const moved = (first.length > 1 && !(lang === 'Toda' && first.length === 2 && first[1] === 'v')) || (first.length > 0 && 'rlḷṛṟẓ'.includes(first[0]));
	return moved ? { form: nfc([...first, vowel].join('')), next, moved, joined: false } : { form: nfc([...first, vowel, ...close].join('')), next, moved, joined };
}

/** Languages whose words show the vowel after the root as it was; the others have lost or changed it. */
export const CLEAR = ['Tamil', 'Malayalam', 'Kannada', 'Telugu'];
/** What a suffix can begin with, and what a root consonant and such a suffix can become together. */
const SUFFIX = 'k kk g x ɣ p pp b v f y t tt d δ θ n m c s h ŋk ŋg nt nd mp mb j'.split(' ');
const JOINT = 'kk cc tt pp ṭṭ ṟṟ gg jj dd bb ḍḍ ŋk ŋg ñc ñj ṇṭ ṇḍ nt nd nṟ mp mb'.split(' ');
const SONORANT = 'r l ḷ ẓ ṯ ṭ y n ṇ v m'.split(' ');
/** The vowel of almost the same height, which a vowel can turn into when it runs together with the next one. */
const NEAR: Record<string, string> = { i: 'e', e: 'i', u: 'o', o: 'u' };

export class Dravidian extends Language {
	roots = true;
	spell(word: string) {
		return dravidianRoot(word, this.id)?.form ?? null;
	}
	whole(word: string) {
		return word.split(' (')[0].trim();
	}
	/** The old root with every vowel that may have followed it: its own in a word that still shows it. */
	readings(w: Word): Reading[] {
		const target = this.cut(w.form), { root, next } = w.head;
		const { next: own, moved } = dravidianRoot(w.whole!, this.id)!; // in rēyi 'night' the vowel after the liquid is the one of the suffix
		const vowels = !next?.length ? [''] : own === '?' || moved ? next : CLEAR.includes(this.id) ? [own] : [...new Set([...next, own])];
		return vowels.map((v) => ({ basis: { form: root + v, label: '' }, target, verb: false, sure: true }));
	}
	/** Which part of the root a suffix has changed, or that nothing speaks for this root. */
	because(w: Word, out: number[], target: number[], outcome: (form: string) => number[]): Built | null {
		const { moved, joined } = dravidianRoot(w.whole!, this.id)!;
		const parts = (s: number[]) => {
			const at = s.findIndex((x) => this.fam.inv.feats[x & ID].v), say = (a: number, b?: number) => this.fam.inv.spell(s.slice(a, b));
			return { first: say(0, at), vowel: say(at, at + 1), last: say(at + 1) };
		};
		const is = parts(target), root = w.head.root!, open = !w.head.next?.length;
		/** Does the word begin with what the laws make of this old beginning? */
		const begins = (old: string) => { const o = parts(outcome(old)); return o.first === is.first && o.vowel === is.vowel; };
		if (!moved) {
			if (['', 'a', 'ay', 'i', 'u'].slice(0, open ? 1 : 5).some((v) => begins(root + v))) {
				if (open && SUFFIX.includes(is.last)) return ['affix', 'the consonant belongs to a suffix, the root ends in its vowel'];
				if (joined) return ['affix', 'the root consonant stands before the consonant of a suffix, which can change it'];
				const single = (SINGLE.has(this.id) || isLong(is.vowel)) && is.last && 'kctpṭ'.includes(is.last);
				if (SONORANT.includes(root.match(/[^aiueoāīūēō]*$/u)![0]) && (JOINT.includes(is.last) || single)) return ['affix', 'the root consonant is lost before the consonant of a suffix'];
			}
			// *tok-al is tōl and *kay-a kē-: the long vowel is made of two, and what follows belongs to the suffix
			const [, first, v] = root.match(/^(.*?)([aiueo])[yvkc]$/u) ?? [];
			const near = v === 'a' ? (root.endsWith('y') ? 'e' : 'a') : NEAR[v];
			if (v && !open && isLong(is.vowel) && [v, near].some((x) => begins(first + nfc(x + '\u0304')))) return ['sporadic', 'the vowels on both sides of *y*, *v*, *k* or *c* have become one long vowel'];
		}
		const by = parts(out);
		if (+(by.first !== is.first) + +(by.vowel !== is.vowel) + +(by.last !== is.last) > 1) return ['etymology', 'probably, as more than one part of the root differs'];
		return null;
	}
}

/** An old form is read as a root by its row in dravidian-roots.csv: *kaẓ-ay as kaẓ, with the vowels that may follow. */
function readRoot(word: string, row?: Record<string, string>) {
	if (!row || nfc(row.Form) !== nfc(word)) return null;
	const next = row.Next.split(' ').filter(Boolean).map((v) => (v === '0' ? '' : v));
	return { form: row.Root + (next[0] ?? ''), root: row.Root, next };
}

const ETYMOLOGICAL = ['dedr', 'burrow-emeneau1972den1', 'burrow-emeneau1972den2'];
export const DRAVIDIAN: FamilyInfo = {
	id: 'dravidian',
	from: 'Proto-Dravidian',
	old: 'PDr',
	branches: ['PSTDr', 'PSD1', 'PSD2', 'PCDr', 'PNDr', 'PKMDr'],
	read: 'dravidian-roots.csv',
	spell: readRoot,
	diphthongs: [],
	keys: ['ṯ', 'ṟ', 'ṭ', 'ḍ', 'ṇ', 'ḷ', 'ẓ', 'ṛ', 'ñ', 'ŋ', 'ś', 'ɣ', 'δ', 'θ', 'ā', 'ī', 'ū', 'ē', 'ō'],
	example: 'kan',
	once: true,
	roots: true,
	remark: { text: 'Most of these old forms are published ones, about 240 are Jambu’s own choice or proposal. They were chosen because they fit their words, so a good fit here proves less than for Old Indo-Aryan.' },
	how: [
		'Only the root of a word is compared: its first consonant, its first vowel and the consonant or cluster after it. Endings differ from word to word in Dravidian. What follows the root stands in grey.',
		'An old form is tested with the vowel that comes after its root, because some laws look at it: before *a*, Telugu has *e* and *o* for *i* and *u*. Where the words of an entry show several such vowels, each is tried. The last laws cut that vowel off.',
		'Every old word counts once in each language, by the word that fits it best. Unfold a line to see the others with their reasons.',
		'Two things in the old forms go beyond the published ones: a voiced first consonant (*g j ḍ d b*) where the words speak for one, and *ś* for the *c* that is lost in the south (*śup-* ‘salt’, Tamil *uppu*, Parji *cup*). Whether Proto-Dravidian had them is an open question.',
		'A fairer test was made while the laws were worked out: if one language is left out, the root is worked out from the others and its word is then predicted. 57% of 20,040 predictions were right.',
		'The words are those of the Dravidian Etymological Dictionary. In Tamil and Kannada, words of two larger dictionaries join them, the Tamil Lexicon and that of Učida and Rajapurohit, where these name one of its entries. Left out are the entries that have a cited word at their head instead of a reconstruction.',
		'Where the letters of an old form leave something open, as in *kUḷak-*, it is read in the way with which the laws give a word of the most languages. The reconstruction of a single branch, such as Proto-South Dravidian I, is read as the Proto-Dravidian root that it would come from, and all laws run on it too.'
	],
	languages: ([
		['Tamil'], ['Malayalam'], ['Kota'], ['Toda'], ['Kannada'], ['Kodagu'], ['Tulu'], ['Telugu'], ['Gondi'], ['Konda'], ['Pengo'], ['Manda'], ['Kui'], ['Kuwi'],
		['Kolami'], ['Naikri'], ['Naiki', 'Naiki (Chanda)'], ['Parji'], ['Gadaba'], ['Kurux'], ['Malto'], ['Brahui']
	] as [string, string?][]).map(([id, name = id]) => ({ id, name, only: ETYMOLOGICAL, make: (id, name, fam) => new Dravidian(id, name, fam) }))
};
