// How the words of the dictionary are written for the laws: one sign for one sound, in every source.
// What the source writes stays beside it. What is left out here says nothing about the sound: stress
// marks, brackets, and a y or v that only fills the gap between two vowels.

const nfc = (s: string) => s.normalize('NFC');
const nfd = (s: string) => s.normalize('NFD');
const without = (s: string, marks: RegExp) => nfc(nfd(s).replace(marks, ''));

const NASAL: Record<string, string> = { k: 'ŋ', g: 'ŋ', c: 'ñ', j: 'ñ', ṭ: 'ṇ', ḍ: 'ṇ', t: 'n', d: 'n', p: 'm', b: 'm' };
/** A nasal before a stop is spoken where the stop is, however it is written: aṁka, aŋka. */
const nasals = (s: string, written = /[ṁŋñṇnm](?=([kgcjṭḍtdpb]))/gu) => s.replace(written, (_, stop: string) => NASAL[stop]);

/** An Old Indo-Aryan headword. `stem`: it is a root or a stem, and the word itself had an ending. */
export function oldIndoAryan(word: string): { form: string; stem: boolean } {
	let f = nfc(word).trim();
	if (/-\s+'/.test(f)) f = f.replace(/\s+'.*'$/, '');
	const root = f.startsWith('√');
	f = f.replace(/[*√?¹²³(){}' ]/g, '').replace(/ᵃ/g, 'a');
	if (root) f = f.replace(/([kgcjṭḍtdpb])h/gu, '$1ʰ');
	f = f.replace(/ṅ/g, 'ŋ').replace(/ḥ/g, 'ḣ').replace(/õ/g, 'ō').replace(/ẽ/g, 'ē');
	// e and o are always long, and most sources do not mark it; r̥ and r̩ are one sound
	f = nfc(nfd(f).replace(/([eo])\u0301/g, '$1\u0304\u0301'));
	f = nfc(f.replace(/e(?!\u0304)/g, 'ē').replace(/o(?!\u0304)/g, 'ō'));
	f = nfc(nfd(f).replace(/\u0325/g, '\u0329').replace(/\u0306/g, ''));
	let stem = root;
	if (f.endsWith('-')) {
		f = f.slice(0, -1);
		stem = true;
		if (/[^aāiīuūēō]$/u.test(without(f, /[\u0300\u0301]/g)) && !f.endsWith('r̩')) f += 'a';
		f = f.replace(/at[iē](?=(?:ṭṭ|tt|kk|ll?|[ḍsr])a$)/u, 'a'); // *lipyatēṭṭ-, made from the verb lipyatē with -ṭṭ-
	}
	// roots and expressive words that are given without the vowel at their end: *ṭʰēkk, *ḍaŋk
	if (/(?![aāiīuūēō])([\p{L}\p{N}])\1ʰ?$|[ŋñṇnm][kgcjṭḍtdpb]ʰ?$/u.test(without(f, /\u0301/g))) {
		f += 'a';
		stem = true;
	}
	f = f.replace(/a-u/g, 'aü').replace(/a-i/g, 'aï').replace(/-/g, '');
	return { form: nasals(f), stem };
}

/** A word of Pali, Prakrit or another Middle Indo-Aryan language; null for a part of a word. */
export function middleIndoAryan(word: string, pali = false): string | null {
	if (/[°.\u0370-\u03ff\u1f00-\u1ffc]/.test(word) || nfc(word).includes(' ')) return null;
	let f = nfc(word).replace(/\([^)]*\)/g, '').replace(/^\*|-/g, '').replace(/ü/g, 'u').replace(/ï/g, 'i');
	if (!/[śṣ]/.test(f)) f = without(f, /\u0301/g);
	f = nasals(f);
	// e and o are short before two consonants, where Sheth's dictionary marks them long
	f = f.replace(/ē(?=[^aāiīuūeēoō][^aāiīuūeēoōʰ])/gu, 'e').replace(/ō(?=[^aāiīuūeēoō][^aāiīuūeēoōʰ])/gu, 'o').replace(/m̐/g, 'ṁ');
	// y between vowels only fills the gap and is written or not: sāyara, sāara
	if (!pali) f = f.replace(/(?<=[aāiīuūeēoō])y(?=[aāiīuūeēoō])/gu, '').replace(/(?<=[aā])(?=[aā])/gu, 'y');
	f = f.replace(/(?<=[mnṇñlyv])h/gu, 'ʰ'); // mh and mʰ are one sound
	return pali ? f.replace(/in$/, 'i') : f; // hattʰin-, hattʰi-
}

/**
 * The same as the laws of the later languages read it: ai and au are two vowels each, Prakrit writes ṇ for a first n,
 * and verbs still have the t of their ending, which the laws take away themselves, and causatives their -āpaya-.
 */
export const fromMiddle = (form: string) =>
	form.replace(/ai/g, 'aï').replace(/au/g, 'aü').replace(/^ṇ/, 'n').replace(/(?<=.[aāēō])[iï]$/, 'ti').replace(/(?<=[aāiīuūēō].*)ā[pv]ēti$/, 'āpayati');

/** A word of a modern Indo-Aryan language; null for a part of a word and for several words. `mid`: e and o are short or long; `raised`: ü is another vowel than u. */
export function newIndoAryan(word: string, quantity = true, mid = false, raised = false): string | null {
	if (/[° ]/.test(word)) return null;
	let f = nfc(word).replace(/'/g, '').replace(/\([^)]*\)/g, '').replace(/^\*?-?|-$/g, '');
	f = nfc(nfd(f).replace(/([aeiouəɔɛæʌɨ][\u0303\u0304]*)[\u0301\u0300]/gu, '$1'));
	if (!raised) f = f.replace(/ü/g, 'u');
	f = f.replace(/ï/g, 'i').replace(/ṝ/g, 'r̩');
	if (!mid) f = f.replace(/ē/g, 'e').replace(/ō/g, 'o');
	f = nasals(f, /ṁ(?=([kgcjṭḍtdpb]))/gu);
	// one i and one u, written long or short by habit; a final ⁱ that is no longer spoken
	if (!quantity) f = nfc(nfd(f).replace(/([iu]\u0303?)\u0304/g, '$1').replace(/ⁱ$/, ''));
	// siyār, siār; kʰāruyā, kʰāruā
	return nfc(nfd(f).replace(/(?<=[ieuo])([\u0303\u0304]*)y(?=[aeiouəɔɛæʌɨ])/gu, '$1').replace(/(?<=[uo])([\u0303\u0304]*)v(?=[aeiouəɔɛæʌɨ])/gu, '$1'));
}
