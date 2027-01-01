/**
 * What counts as the same word when somebody types it without Jambu's letters: aankh, akh and ā̃kʰ
 * are one, and so are chaand and cā̃d, shakkar and śakkar, gaanv and gā̃v.
 *
 * The search box looks words up in the table `spellings` by this form of what was typed, and the list
 * of all words does in the table `word_lex`.
 * scripts/site_db.py fills both with the same function and MUST stay in sync with this one;
 * scripts/verify_site_db.mjs compares their results for every word.
 */

/** Letters that are not a basic letter plus accents, by how most people type them. */
const TYPED = new Map(
	Object.entries({
		h: 'ʰʱɦħ', n: 'ŋɲɳɴƞⁿᵑ', m: 'ɱᵐ', c: 'ʦʧʨ', j: 'ʤʥʄɟɉȷʝ', z: 'ʣʒ', s: 'ʃʂɕ', a: 'əǝɐʌɑɜᵊᵃ',
		e: 'æɛɘεᴂ', o: 'ɔͻɒøœɵ', i: 'ɨɪıɩʏ', u: 'ʊɯʉ', r: 'ɾɽɻɹʀ', t: 'ʈ', d: 'ɖđɗᶑ', l: 'ɭłɫɬʎʟλ',
		v: 'ʋwʷᵛ', b: 'βɓ', g: 'ɡɣγɠɢ', y: 'ʸյ', k: 'q', kh: 'xχ', ph: 'fɸ', th: 'θϑ', dh: 'ð'
	}).flatMap(([typed, letters]) => [...letters].map((letter) => [letter, typed] as const))
);

/** Also takes many words at once, with a NUL behind each, which is much faster than one by one. */
export function looseSpelling(word: string): string {
	return word
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z \0]|[wqxf]/g, (letter) => TYPED.get(letter) ?? '')
		// long vowels and doubled consonants count as single ones, ch and chh as c, sh as s
		.replace(/a+/g, 'a')
		.replace(/ee|i+/g, 'i')
		.replace(/oo|u+/g, 'u')
		.replace(/chh?/g, 'c')
		.replace(/sh/g, 's')
		.replace(/([b-df-hj-np-tv-z])\1/g, '$1')
		// n or m before another consonant is often how a nasal vowel is written
		.replace(/[^\0]{4,}/g, (plain) => plain.replace(/[nm](?=[b-df-hj-km-np-tv-z])/g, ''))
		.replace(/ *\0 */g, '\0')
		.trim();
}

/** In words of Dravidian languages, two letters that count as r are the sound that most people write zh. */
const WRITTEN_ZH = /ṛ\u0306|ɻ/gu;
/** The spellings by which a word is found: Tamil paṛ̆am by param, and by pazam like Proto-Dravidian *paẓam. */
export const wordSpellings = (word: string): string[] =>
	[...new Set([word, word.normalize('NFC').replace(WRITTEN_ZH, 'z')].map(looseSpelling))].filter(Boolean);

/** What the table `word_lex` lists a word under: its spellings or, if it has none because it is in
 *  another script, what is written. */
export function wordKeys(word: string): string[] {
	const spellings = wordSpellings(word);
	return spellings.length || !/\p{L}/u.test(word) ? spellings : [word.normalize('NFC').trim()];
}

/** Is a text in the script of some language, without the letters by which words go here? */
export const inOwnScript = (text: string): boolean => /[^\P{L}\p{Script=Latin}\p{Script=Common}]/u.test(text);

/** ri or ru without another vowel beside it, which is how most people write the vowel r̩ of Sanskrit. */
const WRITTEN_R = { inside: /(^|[^aeiou])r[iu](?=[^aeiou])/g, last: /([^aeiou])r[iu]$/ };

/**
 * The spellings by which to look up what somebody typed, first the typed one itself: in `start` those that
 * a word may begin with, and in `whole` all that a word may have. Many people write ts for ʦ, which counts as
 * c, dz and zh for letters that count as z, and ri for r̩: tsovrang is Pashto ʦovrang, pazham is Tamil
 * paṛ̆am, and vriksha is vr̩kṣá. Only a whole word ends in r̩, as pitŕ̩ does, which many write pitri.
 */
export function typedSpellings(typed: string): { start: string[]; whole: string[] } {
	const plain = typed.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
	const own = looseSpelling(plain);
	// no word has a digit, but the numbers of entries do
	if (!own || /\d/.test(plain)) return { start: [], whole: [] };
	const inside = plain.replace(WRITTEN_R.inside, '$1r');
	const start = [...new Set([own, own.replace(/ts/g, 'c').replace(/dz|zh/g, 'z'), looseSpelling(inside)])];
	return { start, whole: [...new Set([...start, looseSpelling(inside.replace(WRITTEN_R.last, '$1r'))])] };
}
