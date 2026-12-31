// How Munda words are written for the laws. Every source has its own letters; here one sign stands for
// one sound: ʈ ɖ ɽ c ɟ ɲ ŋ, and ˀp ˀt ˀc ˀk for the stops that are checked at the end of a word. Length,
// stress and nasal vowels say nothing about the old words, so they are left out.

import { Language, type Built, type Reading, type Word } from './language.ts';
import type { FamilyInfo } from './source.ts';

const nfc = (s: string) => s.normalize('NFC');
const nfd = (s: string) => s.normalize('NFD');

/** Sources typed in plain letters, with capitals for the special ones. */
const TYPED = ['DSKH', 'DSGO', 'DSGT', 'DSHO'];
const CAPITALS: Record<string, string> = { D: 'ɖ', T: 'ʈ', G: 'ŋ', J: 'ɲ', R: 'ɽ', N: 'ɳ', '?': 'ʔ', O: 'ɔ', E: 'ɛ', L: 'ɭ', S: 's' };
/** Santali sources that keep ɛ from e and ɔ from o, some of them by a line under the letter. */
const OPEN_VOWELS = ['munda1968proto', 'pinnow1959versuch', 'CDES', 'BSD2', 'BSDV1', 'BSDV5', 'BSD1'];
const LETTERS: Record<string, string> = {
	ʌ: 'ə', ǝ: 'ə', ɛ: 'e', ε: 'e', ɔ: 'o', ɑ: 'a', ɐ: 'a', ɪ: 'i', ʊ: 'u', ʃ: 's', ɾ: 'r', v: 'w', ʋ: 'w', β: 'w', j: 'ɟ', y: 'j', ʄ: 'ɟ', ɓ: 'b', ɗ: 'd', ᶑ: 'ɖ', ɡ: 'g',
	ʂ: 's', '’': 'ʔ', "'": 'ʔ', ʼ: 'ʔ', ˀ: 'ʔ', '?': 'ʔ', '`': '', ʰ: 'h', ʸ: 'j', ʷ: 'w', ø: 'e', q: 'k', x: 'k', ɯ: 'ɨ', œ: 'e'
};
const DOTTED: Record<string, string> = { t: 'ʈ', d: 'ɖ', n: 'ɳ', r: 'ɽ', l: 'ɭ', s: 's', a: 'ə' };
const CHECKED: Record<string, string> = { p: 'p', b: 'p', t: 't', d: 't', ʈ: 't', ɖ: 't', c: 'c', ɟ: 'c', k: 'k', g: 'k' };
const VOWELS = 'ieaouəɨæ';
const NORTH = ['sa', 'mu', 'ho', 'kw', 'ko'];

/** The letters of a word one by one, each with its marks. */
function letters(word: string): string[] {
	const out: string[] = [];
	const marked = nfd(word).match(/[^\u0300-\u036f][\u0300-\u036f]*/gu) ?? [];
	marked.forEach((x, i) => {
		const c = [...x][0], has = (mark: string) => x.includes(mark);
		if (' '.includes(c)) return out.push(' ');
		if ('-='.includes(c)) return out.push('-');
		if (/[ˈˌˑ˘ː:~.+…·_()[\]|"“”‘*!<>\d^]/.test(c)) return;
		// an echo of the vowel after a glottal stop
		if (has('\u0306') && out.at(-1) === 'ʔ' && i === marked.length - 1) return;
		const letter = has('\u0323') && DOTTED[c] ? DOTTED[c] : c === 'n' && has('\u0303') ? 'ɲ' : (LETTERS[c] ?? c);
		if (letter) out.push(letter);
	});
	return out;
}

/** The end of a word: a stop there is checked, however it is written: daʔk, dakʔ, dag. */
function ended(word: string[], lang: string): string {
	let s = word;
	if (lang === 'so' || lang === 'Juray') {
		// -ən, the ending that makes a noun in Sora, where a hyphen sets it off
		const end = s.join('').match(/-(ə?n|en|an)$/);
		if (end) s = s.slice(0, s.lastIndexOf('-'));
	}
	while (s.length && ' -'.includes(s.at(-1)!)) s = s.slice(0, -1);
	while (s.length && ' -'.includes(s[0])) s = s.slice(1);
	s = s.filter((x) => x !== '-');
	if (s.at(-1) === 'ʔ' && s.length > 1 && CHECKED[s.at(-2)!]) s = [...s.slice(0, -2), 'ʔ', s.at(-2)!];
	const stop = CHECKED[s.at(-1) ?? ''];
	if (stop) s = [...s.slice(0, s.at(-2) === 'ʔ' ? -2 : -1), 'ˀ' + stop];
	if (s.length > 1 && s.at(-1) === 'h' && VOWELS.includes(s.at(-2)!)) s = s.slice(0, -1);
	return s.join('');
}

/** What the sources of one language write in different ways without a difference of sound. */
function even(word: string, lang: string): string {
	const v = 'iɪeɛæaəɨɤuʊoɔɯ', south = ['so', 'go', 'gu', 're', 'gt'].includes(lang);
	let s = word.replace(/<$/, '').replace(/[ː ]/g, '').replace(/(?<=[ptʈkbdɖɟgc])h/g, '');
	if (lang !== 'gt') s = s.replace(/æ/g, 'e');
	s = s.replace(/n(?=[kg])/g, 'ŋ').replace(new RegExp(`(?<=[${v}])i$`), 'j');
	if (NORTH.includes(lang)) s = s.replace(/ə/g, 'a');
	if (lang === 'so') s = s.replace(/[ɖʈɽɭɳ]/g, (c) => ({ ɖ: 'd', ʈ: 't', ɽ: 'r', ɭ: 'l', ɳ: 'n' })[c]!);
	if (lang === 'go') s = s.replace(/ɟ/g, 'z');
	if (south) {
		s = s.replace(new RegExp(`([${v}])ʔ\\1`, 'g'), '$1') // siʔi, laʔaŋ
			.replace(new RegExp(`(?<=[^${v}ʔˀ])ʔ(?=[${v}])`, 'g'), '') // sʔi, ɟʔeŋ
			.replace(new RegExp(`(?<=[${v}])ʔ(?=[mnɲŋlrj]$)`), ''); // laʔŋ
	}
	if (lang === 'gt') s = s.replace(/(?<=[^ieaouæɔɛw])[uo](?=[aeæ])/g, 'w').replace(/(?<=[^ieaouæɔɛ])ja/g, 'ia').replace(/^([^ieaou])\1/, '$1').replace(/ija/g, 'ia');
	if (lang === 'sa') s = s.replace(/ʔ$/, 'ˀk');
	if (NORTH.includes(lang)) s = s.replace(/(?<=[aouɔ])[ie]ˀc$/, 'ˀc').replace(/iʔiˀc$|iiˀc$/, 'iˀc');
	if (lang === 'ho') s = s.replace(/(?<=[aou])(ʔi|iʔ|ʔe|eʔ|jʔ|ʔj|iˀc|ʔiʔ|iʔi|ʔii)$/, 'jʔ').replace(/(?<=[aou])ˀc$/, 'jʔ').replace(/(?<=[ie])(ʔi|iʔ|ʔe|eʔ|ʔ|ˀc|iʔi)$/, 'ʔ');
	if (south || lang === 'kh' || lang === 'ju') s = s.replace(/(?<=[aou])iˀc$/, 'ˀc');
	return s;
}

/** Every spelling that a source gives of a word, in one set of letters. */
export function mundaSpellings(word: string, lang: string, source: string): string[] {
	let f = nfc(word).replace(/^\*+/, '');
	const typed = TYPED.includes(source), open = lang === 'sa' && OPEN_VOWELS.includes(source);
	if (typed) f = f.replace(/[DTGJRNOELS?]/g, (c) => CAPITALS[c]);
	if (open) {
		f = nfd(word);
		if (/^(CDES|BSD2|BSDV1|BSDV5)$/.test(source)) f = f.replace(/e[\u0320\u0331]/g, 'ɛ').replace(/o[\u0320\u0331]/g, 'ɔ');
		f = nfc(f.replace(/[\u0300-\u0302\u0304-\u0322\u0324-\u036f]/g, '')).replace(/ɟ/g, 'j').replace(/ɛ/g, '\u0001').replace(/ɔ/g, '\u0002');
	}
	return [...new Set(f.split(typed ? /\s*[/,]\s*/ : /\s*(?:~(?=\s)|\/|,,?|;)\s*/)
		.map((x) => x.replace(/\[[^\]]*\]/g, '').trim().replace(/\((?:C-F|CF|C|F|B[^)]*|M|P|D|K)\)/g, '').replace(/[()]/g, ''))
		.filter(Boolean)
		.map((x) => even(ended(letters(x), lang).replace(/\u0001/g, 'ɛ').replace(/\u0002/g, 'ɔ'), lang)))].filter(Boolean);
}

// Prefixes and suffixes that the languages put on words of their own, the most frequent first.
const words = (s: string) => s.split(' ');
const BEFORE: Record<string, string[]> = {
	so: words('kɨn kən kin kun kəm kɨm kim kum əb əm ən aʔ ə a k əl ər'), go: words('kiN kin ki aŋ a gi gu e'), gu: words('gig gik gis gus gud gir gi gu a n bu su'),
	re: words('nse gi gu gis gus gir n m ŋ a u ku ŋk'), gt: words('ha hu gu gi ns nɖ n g m h a l s'), ju: words('ka i e a u o'), kh: words('ɟu ga te u i o ob om ub'),
	sa: ['a'], mu: ['a'], ho: ['a'], kw: ['a'], ko: ['a', 'i']
};
const AFTER: Record<string, string[]> = {
	so: words('n ən an in əi ɟi ne da'), go: words('n an a u on gi galigi tur'), gu: words('ŋ n oŋ en i a o əʔ gi gig ʔ su'), re: words('ŋ n i a teʔ ʔ baj gi su'), gt: words('ʔ a ɖia'),
	ju: words('i o a an e iŋ ŋ m te su'), kh: words('m ŋ na ɖaʔ koj koe joʔ j ga gom te'), sa: words('i a ga aˀk'), mu: words('ku i u ia a aʔ ga'), ho: words('ku i ia a aʔ ga'),
	kw: words('ku ʔ a e i aʔ'), ko: words('ku ʔ i e a u ga gi ba ɟ')
};
/** What a checked stop becomes before a vowel. */
const VOICED: Record<string, string[]> = { 'ˀp': ['b'], 'ˀt': ['r', 'd', 'ɖ', 'ɽ'], 'ˀc': ['ɟ', 'z', 'j'], 'ˀk': ['g'] };
const MELODY = 'iɪeɛæaəɨɤuʊoɔɯ';

/** The same word, but for a sound that many sources write in another way or leave out. */
function alike(old: string, word: string, lang: string): boolean {
	const loose = (s: string) => s.replace(/ɛ/g, 'e').replace(/ɔ/g, 'o');
	if (old === word || (lang === 'sa' && loose(old) === loose(word))) return true;
	const [a, b] = [[...old], [...word]];
	if (lang === 'so' && a.length === b.length && a.every((x, i) => x === b[i] || (x === 'ə' && b[i] === 'a') || (x === 'ɨ' && 'iu'.includes(b[i])))) return true;
	if (!'saju'.includes(lang) && old.endsWith('ʔ') && word === old.slice(0, -1)) return true;
	if (lang === 'ju' && old.endsWith('r') && word === old.slice(0, -1) + 'ˀt') return true;
	return (lang === 'gu' || lang === 're') && old.endsWith('ˀk') && word === old.slice(0, -2) + 'ʔ';
}

/** The expected word with something put on it: with a-, with -ku, twice. `inner`: what it is after a prefix. */
function affix(old: string, inner: string, word: string, lang: string): string {
	const same = (a: string, b: string) => alike(a, b, lang), pre = BEFORE[lang] ?? [], post = AFTER[lang] ?? [];
	const cores = inner === old ? [old] : [old, inner];
	for (const core of cores) for (const p of pre) if (word.startsWith(p) && same(core, word.slice(p.length))) return `with ${p}-`;
	for (const q of post) {
		if (!word.endsWith(q)) continue;
		if (same(old, word.slice(0, -q.length))) return `with -${q}`;
		if (VOICED[old.slice(-2)]?.some((v) => word === old.slice(0, -2) + v + q)) return `with -${q}`;
	}
	for (const core of cores) for (const p of pre) for (const q of post)
		if (word.startsWith(p) && word.endsWith(q) && word.length > p.length + q.length && same(core, word.slice(p.length, -q.length))) return `with ${p}- and -${q}`;
	const is = (c: string | undefined) => !!c && MELODY.includes(c);
	if (word.endsWith(old) && word.length > old.length + 1 && word[0] === old[0] && is(word[1])) return 'its beginning is doubled';
	if (old.length > 1 && word === old + old) return 'doubled';
	// something put into the word after its first sound: -Vn-, -Vp-
	if (old.length > 1 && word.length === old.length + 2 && word[0] === old[0] && same(old.slice(1), word.slice(3))) {
		if (!is(old[0]) && is(word[1]) && 'npmr'.includes(word[2])) return `with -${word.slice(1, 3)}- inside`;
		if (is(old[0]) && 'npm'.includes(word[1]) && is(word[2])) return `with -${word.slice(1, 3)}- inside`;
	}
	return '';
}

const CLASSES = ['p b m ˀp w f', 't d ʈ ɖ ˀt r ɽ n ɳ l ɭ', 'c ɟ ˀc j ɲ s z', 'k k₂ g ˀk ŋ h ʔ ˀ'].map(words);
/** How unlike two words are, from 0 to 1: two vowels, or two consonants spoken at the same place, count less. */
function unlike(old: string, word: string): number {
	const cut = (s: string) => s.match(/ˀ[ptck]|k₂|./gu) ?? [], vowel = (x: string) => MELODY.includes(x), gap = (x: string) => (vowel(x) || x === 'ʔ' || x === 'ˀ' ? 0.4 : 0.8);
	const cost = (x: string, y: string) => (x === y ? 0 : vowel(x) && vowel(y) ? 0.35 : vowel(x) !== vowel(y) ? 1.2 : CLASSES.some((c) => c.includes(x) && c.includes(y)) ? 0.4 : 1);
	const [a, b] = [cut(old), cut(word)];
	let row = b.reduce((d, y) => [...d, d.length * 0.8], [0]);
	a.forEach((x, i) => {
		const next = [(i + 1) * 0.8];
		b.forEach((y, j) => next.push(Math.min(row[j + 1] + gap(x), next[j] + gap(y), row[j] + cost(x, y))));
		row = next;
	});
	return row.at(-1)! / Math.max(1, a.length, b.length);
}

export class Munda extends Language {
	/** The first spelling that the source gives; words in an Indian script are left out. */
	spell(word: string, source = '') {
		return (!/[\u0900-\u0dff]/.test(word) && mundaSpellings(word, this.id, source)[0]) || null;
	}
	readings(w: Word): Reading[] {
		return [{ basis: { form: w.head.form, label: '' }, target: this.cut(w.form), verb: false, sure: true }];
	}
	because(w: Word, out: number[], _target: number[], outcome: (form: string) => number[]): Built | null {
		const old = this.fam.inv.spell(out), word = w.form;
		if (alike(old, word, this.id)) {
			if (old.endsWith('ʔ') && word === old.slice(0, -1)) return ['spelling', 'the source does not write the final glottal stop'];
			if (old.endsWith('ˀk') && word.endsWith('ʔ')) return ['spelling', 'written with ʔ instead of ˀk'];
			if (old.endsWith('r') && word.endsWith('ˀt')) return ['spelling', 'written with ˀt instead of r'];
			const b = [...word], odd = new Set([...old].flatMap((x, i) => (x === b[i] ? [] : [`${b[i]} for ${x}`])));
			return ['spelling', `the source writes ${[...odd].join(', ')}`];
		}
		// Sora and Gorum: what a word becomes after a prefix that ends in a vowel
		const after = this.id === 'so' || this.id === 'go' ? this.fam.inv.spell(outcome('a' + w.head.form)) : '';
		const more = affix(old, MELODY.includes(after[0] ?? '-') ? after.slice(1) : old, word, this.id);
		if (more) return ['affix', more];
		if ([old, old.replace(/ʔ$/, '')].some((x) => x.length > 2 && word.includes(x))) return ['affix', 'longer form that contains the expected one'];
		return unlike(old, word) > 0.33 ? ['etymology', 'too far from the expected form, probably another word'] : null;
	}
}

export const MUNDA: FamilyInfo = {
	id: 'munda',
	from: 'Proto-Munda',
	old: 'PMu',
	through: ['PKher'],
	// not the cited words that head an entry without a form, and not forms with a sound that Rau only numbers, such as *ɲv₂₆r
	spell: (word) => (/^\*[^v()/,;~\s]+$/.test(word) ? { form: word.slice(1) } : null),
	diphthongs: [],
	keys: ['ˀp', 'ˀt', 'ˀc', 'ˀk', 'ˀ', 'ʔ', 'k₂', 'ʈ', 'ɖ', 'ɽ', 'ɟ', 'ɲ', 'ŋ', 'ə', 'ɨ', 'ɤ', 'ɛ', 'ɔ', 'ɪ', 'ʊ', 'æ'],
	example: 'dak',
	once: true,
	remark: { text: 'A quarter of these old forms are those of Rau 2019 as they stand, the others are Jambu’s own proposals. They were chosen because they fit their words, so a good fit here proves little.' },
	how: [
		'Every old word counts once in each language, by the word that fits it best, because the sources often give several forms of one word. Unfold a line to see the others with their reasons.',
		'The forms of Rau 2019 stand as Rau gives them where the words allow it. The other forms were worked out from the words in Jambu with the laws on this page.',
		'Every source spells in its own way. Here all words stand in one set of letters, without marks for length and stress, and a stop at the end of a word is always written as a checked one: *ˀp ˀt ˀc ˀk*.',
		'A fairer test was made while the laws were worked out: if one language is left out, the old form is worked out from the others and its word is then predicted. 66% of 1,908 predictions were right.'
	],
	languages: ([
		['sa', 'Santali'], ['mu', 'Mundari'], ['ho', 'Ho'], ['kw', 'Korwa'], ['ko', 'Korku'], ['kh', 'Kharia'], ['ju', 'Juang'], ['so', 'Sora'], ['go', 'Gorum'], ['gu', 'Gutob'], ['re', 'Remo'], ['gt', 'Gtaʔ']
	] as [string, string][]).map(([id, name]) => ({ id, name, make: (id, name, fam) => new Munda(id, name, fam) }))
};
