/**
 * What counts as the same word when somebody types it without Jambu's letters: aankh, akh and ā̃kʰ
 * are one, and so are chaand and cā̃d, shakkar and śakkar, gaanv and gā̃v.
 *
 * The search box looks words up in the table `spellings` by this form of what was typed, and the list
 * of all words does in the table `word_lex`.
 * scripts/site_db.py fills both with the same function and MUST stay in sync with this one;
 * scripts/verify_site_db.mjs compares their results for every word.
 */

import { inLatin } from './scripts.ts';

/** Letters that are not a basic letter plus accents, by how most people type them. */
const TYPED = new Map(
	Object.entries({
		h: 'ʰʱɦħ', n: 'ŋɲɳɴƞⁿᵑ', m: 'ɱᵐ', c: 'ʦʧʨ', j: 'ʤʥʄɟɉȷʝ', z: 'ʣʒ', s: 'ʃʂɕ', a: 'əǝɐʌɑɜᵊᵃ',
		e: 'æɛɘεᴂ', o: 'ɔͻɒøœɵ', i: 'ɨɪıɩʏ', u: 'ʊɯʉ', r: 'ɾɽɻɹʀ', t: 'ʈ', d: 'ɖđɗᶑ', l: 'ɭłɫɬʎʟλ',
		v: 'ʋwʷᵛ', b: 'βɓ', g: 'ɡɣγɠɢ', y: 'ʸյ', k: 'q', kh: 'xχ', ph: 'fɸ', th: 'θϑ', dh: 'ð'
	}).flatMap(([typed, letters]) => [...letters].map((letter) => [letter, typed] as const))
);

const plainLetters = (word: string): string =>
	word
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z \0]|[wqxf]/g, (letter) => TYPED.get(letter) ?? '');

/** n or m before another consonant is often how a nasal vowel is written, if it is not before r as in amr̩ta. */
const withoutNasals = (text: string): string =>
	text.replace(/[^\0]{4,}/g, (plain) => plain.replace(/[nm](?=[b-df-hj-km-np-qs-tv-z])/g, ''));

/** Also takes many words at once, with a NUL behind each, which is much faster than one by one. */
export function looseSpelling(word: string): string {
	// long vowels and doubled consonants count as single ones, ch and chh as c, sh as s
	const single = plainLetters(word)
		.replace(/a+/g, 'a')
		.replace(/ee|i+/g, 'i')
		.replace(/oo|u+/g, 'u')
		.replace(/chh?/g, 'c')
		.replace(/sh/g, 's')
		.replace(/([b-df-hj-np-tv-z])\1/g, '$1');
	return withoutNasals(single)
		.replace(/ *\0 */g, '\0')
		.trim();
}

/** n or m before another consonant, which may be there for a nasal vowel */
const NASAL = /[nm](?=[b-df-hj-kp-qs-tv-z])/g;

/** The same with two letters for a long vowel or consonant, and with an n for every nasal before a consonant. */
function closeSpelling(word: string): string {
	const marked = word
		.normalize('NFD')
		.replace(/([aiu])(?=[\u0300-\u036f]*\u0304)/gi, '$1$1')
		.replace(/\u0303([\u0300-\u036f]*)(?=[^\Waeiou])/gi, '$1n');
	return plainLetters(marked)
		.replace(/ee/g, 'ii')
		.replace(/oo/g, 'uu')
		.replace(/chh?/g, 'c')
		.replace(/sh/g, 's')
		.replace(NASAL, 'n')
		.trim();
}

/** In words of Dravidian languages, two letters that count as r are the sound that most people write zh. */
const WRITTEN_ZH = /ṛ\u0306|ɻ/gu;
/** The spellings by which a word is found: Tamil paṛ̆am by param, and by pazam like Proto-Dravidian *paẓam. */
export const wordSpellings = (word: string): string[] =>
	[...new Set([word, word.normalize('NFC').replace(WRITTEN_ZH, 'z')].map(looseSpelling))].filter(Boolean);

/** What the table `word_lex` lists a word under: its spellings or, if it has none because it stands there in
 *  another script, what is written. */
export function wordKeys(word: string): string[] {
	const spellings = wordSpellings(word);
	return spellings.length || !/\p{L}/u.test(word) ? spellings : [word.normalize('NFC').trim()];
}

/** Is a text in the script of some language, without the letters by which words go here? */
export const inOwnScript = (text: string): boolean => /[^\P{L}\p{Script=Latin}\p{Script=Common}]/u.test(text);

/** ri or ru without another vowel beside it, which is how most people write the vowel r̩ of Sanskrit. */
const WRITTEN_R = { inside: /(^|[^aeiou])r[iu](?=[^aeiou])/g, last: /([^aeiou])r[iu]$/ };

const distinct = (spellings: string[]) => [...new Set(spellings)].filter(Boolean);

/**
 * The spellings by which to look up what somebody typed, first the typed one itself: in `start` those that
 * a word may begin with, and in `whole` all that a word may have. Many people write ts for ʦ, which counts as
 * c, dz and zh for letters that count as z, and ri for r̩: tsovrang is Pashto ʦovrang, pazham is Tamil
 * paṛ̆am, and vriksha is vr̩kṣá. Only a whole word ends in r̩, as pitŕ̩ does, which many write pitri. Words in the
 * scripts of India are read as they are spoken.
 */
export function typedSpellings(typed: string): { start: string[]; whole: string[] } {
	const plain = typed.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
	// no word has a digit, but the numbers of entries do
	if (/\d/.test(plain)) return { start: [], whole: [] };
	const inside = plain.replace(WRITTEN_R.inside, '$1r');
	const own = looseSpelling(plain);
	const all = distinct([...inLatin(typed).map(looseSpelling), own, own.replace(/ts/g, 'c').replace(/dz|zh/g, 'z'), looseSpelling(inside)]);
	const last = looseSpelling(inside.replace(WRITTEN_R.last, '$1r'));
	return {
		// what begins with ghara begins with ghar
		start: all.filter((spelling) => !all.some((other) => other !== spelling && spelling.startsWith(other))),
		// a nasal vowel that is written with n, as in oont for ū̃ṭ, loses the n only in longer words
		whole: distinct([...all, last, ...all.map((spelling) => spelling.replace(/^([aeiou])[nm](?=[b-df-hj-km-np-tv-z]$)/, '$1'))])
	};
}

const VOICELESS: Record<string, string> = { b: 'p', d: 't', g: 'k', j: 'c', s: 'c' };
/**
 * A word of Tamil that is typed as people write it, in the spelling of the script, which most sources keep:
 * thambi is tampi, veedu vīṭu, kudhirai kutirai, and naai nāy. Nothing for what cannot be Tamil.
 */
export function asInTamil(typed: string): string | undefined {
	const plain = typed.trim().toLowerCase();
	if (!/^[a-z ]+$/.test(plain) || /[bgjkps]h/.test(plain)) return undefined;
	const read = plain.replace(/[dt]h/g, 't').replace(/zh/g, 'z').replace(/aai\b/g, 'aay').replace(/([eou])i\b/g, '$1y');
	return read.replace(/[bdgjs]/g, (letter) => VOICELESS[letter]);
}

/**
 * Tells which of the words that are found by a typed text are closer to it than others: kaam is kām and not
 * kam, and chaand cā̃d and not cāḍ. All scripts show such differences, but in Latin letters many people write
 * kam for kām, and hardly anyone a long vowel at the end, so only what a text has says something.
 */
export function closelySpelled(typed: string): (word: string) => boolean {
	const own = inLatin(typed);
	const texts = (own.length ? own : [typed, asInTamil(typed) ?? typed]).map(closeSpelling);
	const [long, nasal] = [/([a-z])\1/, NASAL].map((sign) => own.length > 0 || texts.some((text) => text.search(sign) >= 0));
	const compared = (spelling: string) => {
		const sounds = nasal ? spelling : spelling.replace(NASAL, '');
		if (!long) return sounds.replace(/([a-z])\1/g, '$1');
		return own.length ? sounds : sounds.replace(/([aiu])\1$/, '$1');
	};
	const close = new Set(texts.map(compared));
	return (word) => (long || nasal) && close.has(compared(closeSpelling(word)));
}
