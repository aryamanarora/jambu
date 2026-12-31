// How an old Dravidian form is read as a root where dravidian-roots.csv says nothing about it. Most of
// these are the reconstructions of one branch, such as Proto-South Dravidian I. All laws run on them, so
// each is read as the Proto-Dravidian root that it would come from. Only the build needs this: the pages
// find the roots in its files.

import { CLEAR, dravidianRoot } from './dravidian.ts';
import type { Head } from './language.ts';

const nfc = (s: string) => s.normalize('NFC');
const unique = <T>(list: T[]) => [...new Set(list)];

/** The sounds that a capital letter leaves open. V is any vowel. */
const OPEN: Record<string, string> = {
	C: 'cj', S: 'cj', T: 'td', D: 'dt', Ṭ: 'ṭḍ', Ḍ: 'ḍṭ', P: 'pb', K: 'kg', G: 'gk', X: 'k', R: 'rṟ', L: 'lḷ', N: 'nṇñm',
	U: 'uo', Ū: 'ūō', I: 'ie', Ī: 'īē', A: 'a', Ā: 'ā', V: 'ə'
};
/** Every form that a notation stands for, the fullest first: *[p]Uḍ- is puḍ-, poḍ-, uḍ- or oḍ-. */
function spelledOut(form: string): string[] {
	const open = form.match(/[([]([^()[\]]*)[)\]]|(\p{Lu})|([āīūēō])\u0306/u);
	if (!open) return [form];
	const [all, extra, capital, long] = open;
	const sounds = capital ? [...(OPEN[capital] ?? '')] : long ? [long, long.normalize('NFD')[0]] : [extra, ''];
	return (sounds.length ? sounds : ['']).flatMap((x) => spelledOut(form.slice(0, open.index) + x + form.slice(open.index! + all.length)));
}

/** Starostin tells weak and strong stops apart where the laws have single and long ones: g and k after a vowel are k and kk. */
const WEAK: Record<string, string> = { b: 'p', d: 't', ḍ: 'ṭ', g: 'k', j: 'c', ḏ: 'ṯ' };
const starostin = (form: string) =>
	form.replace(/(?<=[aiueoāīūēōə].*)(?:([bdḍgjḏ])|(?<![ptṭkcṯbdḍgjḏṟ]-?)([ptṭkcṯ])(?!-?[ptṭkcṯbdḍgjḏṟ]))/gu, (_, weak, strong) => (weak ? WEAK[weak] : strong + strong));

/** What follows the vowel, in the letters of the laws: single stops have no voice, p between vowels is v already, and ṟ was ṯ. */
const END: Record<string, string[]> = {
	g: ['k'], j: ['c'], ḍ: ['ṭ'], d: ['t'], b: ['v'], p: ['v'], ḏ: ['ṯ'], ṟ: ['ṯ'], ṟṟ: ['ṯṯ'], ṛ: ['ẓ', 'ṭ', 'ḷ'],
	ŋ: ['ŋk', 'ŋ'], ŋg: ['ŋk'], ñj: ['ñc'], ṇḍ: ['ṇṭ'], nd: ['nt'], nḏ: ['nṯ'], nṟ: ['nṯ'], mb: ['mp']
};
/** The laws treat these unlike the short ones, but the later words are cut shorter. */
const LONG = /^[^aiueoāīūēō]*[aiueoāīūēō](?:ŋkk|ñcc|ṇṭṭ|ntt|nṯṯ|mpp|ll|ḷḷ)/u;

/** The roots that a form can stand for, the most literal first, each with the vowel that the form has after it. */
function rootsOf(word: string): Map<string, string> {
	const plain = nfc(nfc(word).normalize('NFD').replace(/(?<![cszn])[\u0300\u0301]|\u0302/g, '')) // the accents
		.replace(/ \(.*/, '').split(/[/,~ ]/)[0].replace(/^\*/, '').replace(/(?<![āīūēō])\u0306/gu, '')
		.replace(/[ʔ_]/g, '').replace(/[əä]/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ɨ/g, 'i').replace(/ń/g, 'ñ').replace(/[qxχ]/g, 'k').replace(/ɣ/g, 'g');
	const found = new Map<string, string>();
	for (const form of spelledOut(plain)) for (const f of [starostin(form), form]) {
		const sounds = f.replace(/-/g, '').replace(/^[zź]/, 'j').replace(/[szźćśçh]/g, 'c').replace(/n(?=[cj])/g, 'ñ');
		const root = dravidianRoot(sounds, 'PDr');
		const begin = root?.form.match(/^[^aiueoāīūēōə]*[aiueoāīūēō]/u)?.[0];
		if (!root || !begin) continue; // *mVk- says nothing about its vowel
		const end = root.form.slice(begin.length);
		for (const x of [sounds.match(LONG)?.[0].slice(begin.length), ...(END[end] ?? [end])])
			if (x !== undefined && !(root.moved && x) && !found.has(begin + x)) found.set(begin + x, root.next);
	}
	return found;
}

/** The ways to read an old form, with the vowels that may follow the root: its own, and the usual ones of the later words that still show them. */
export function waysToRead(word: string, later: [lang: string, word: string][]): Pick<Head, 'form' | 'root' | 'next'>[] {
	const times = new Map<string, number>();
	for (const [lang, w] of later) if (CLEAR.includes(lang)) {
		const { next } = dravidianRoot(w, lang)!;
		if (next !== '?') times.set(next, (times.get(next) ?? 0) + 1);
	}
	const usual = [...times].sort((a, b) => b[1] - a[1]).map(([v]) => v);
	return [...rootsOf(word)].map(([root, own]) => {
		const vowels = unique([...(own === '?' ? [] : [own]), ...usual]).slice(0, 3);
		const next = /[aiueoāīūēō]$/u.test(root) ? [] : vowels.length ? vowels : [''];
		return { form: root + (next[0] ?? ''), root, next };
	});
}
