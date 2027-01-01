/**
 * scripts.ts — reads what somebody types in a script of India, so that घर is found like ghar and ಮರ like mara.
 * Its Latin letters are only as fine as the spellings that they are for (spelling.ts): ā is aa, and ṭ is t.
 */

/** Signs that change the letter before them: another vowel or none, a dot, a nasal. */
const [NO_VOWEL, DOT, NASAL] = ['\u094d', '\u093c', '\u0902'];

const LATIN = new Map<number, string>();
const row = (first: number, letters: string, [before, after]: string[] = ['', '']) =>
	letters.split(' ').forEach((letter, i) => LATIN.set(first + i, before + letter + after));
/** a consonant has a vowel of its own, which may be silent, and a sign for a vowel takes its place */
const [WITH_VOWEL, VOWEL_SIGN] = [['', 'ə'], [NO_VOWEL, '']];

// nine scripts, from Devanagari to Malayalam, have their letters at the same places of their blocks
for (let block = 0x900; block < 0xd80; block += 0x80) {
	if (block < 0xb80) row(block + 0x01, NASAL);
	row(block + 0x02, `${NASAL} h`);
	row(block + 0x05, 'a aa i ii u uu ɹ l e e e ai o o o au');
	row(block + 0x15, 'k kʰ g gʰ n c cʰ j jʰ n t tʰ d dʰ n t tʰ d dʰ n n p pʰ b bʰ m y r r l l z v s s s h', WITH_VOWEL);
	row(block + 0x3c, DOT);
	row(block + 0x3e, 'aa i ii u uu ɹ ɹ e e e ai o o o au', VOWEL_SIGN);
	row(block + 0x4d, NO_VOWEL);
	row(block + 0x60, 'ɹ l');
}
row(0x093a, 'o o', VOWEL_SIGN); // vowels of Kashmiri
row(0x0973, 'o o o u u');
row(0x0956, 'u u', VOWEL_SIGN);
row(0x097b, 'g j', WITH_VOWEL); // consonants of Sindhi
row(0x097e, 'd b', WITH_VOWEL);
row(0x09ce, 't');
row(0x09f0, 'r v', WITH_VOWEL);
row(0x0a5c, 'r', WITH_VOWEL);
row(0x0b83, 'k');
row(0x0cde, 'z', WITH_VOWEL);
row(0x0a70, NASAL);
row(0x0b5f, 'y', WITH_VOWEL);
row(0x0b71, 'v', WITH_VOWEL);
row(0x0d57, 'au', VOWEL_SIGN);
row(0x0d7a, 'n n r l l k');
// Sinhala
row(0x0d82, `${NASAL} h`);
row(0x0d85, 'a aa e e i ii u uu ɹ ɹ l l e e ai o o au');
row(0x0d9a, 'k kʰ g gʰ n ng c cʰ j jʰ n jn nj t tʰ d dʰ n nd t tʰ d dʰ n', WITH_VOWEL);
row(0x0db3, 'nd p pʰ b bʰ m mb y r', WITH_VOWEL);
row(0x0dbd, 'l', WITH_VOWEL);
row(0x0dc0, 'v s s s h l f', WITH_VOWEL);
row(0x0dca, NO_VOWEL);
row(0x0dcf, 'aa e e i ii u', VOWEL_SIGN);
row(0x0dd6, 'uu', VOWEL_SIGN);
row(0x0dd8, 'ɹ e e ai o o au l', VOWEL_SIGN);

/** The languages of the north leave many of the vowels silent that come with a consonant: घर gʰərə is ghar, and
 *  कमरा kəməra is kamrā. */
function spoken(word: string): string {
	let now = word.replace(/([aeiouəɹ].*)ə$/, '$1');
	for (let before = ''; before !== now; ) {
		before = now;
		now = now.replace(/^(.*[aeiouəɹ][^aeiouəɹʰ]ʰ?)ə([^aeiouəɹʰ]ʰ?[aeiouəɹ])/, '$1$2');
	}
	return now;
}

/** A text in one of these scripts in Latin letters, and in the north also without the vowels that may be
 *  silent; nothing for any other text. */
export function inLatin(text: string): string[] {
	if (!/[\u0900-\u0dff]/.test(text)) return [];
	const latin = text
		.normalize('NFC')
		.replace(/[\u200c\u200d]/g, '')
		.replace(/[\u0900-\u0dff]/g, (sign) => LATIN.get(sign.charCodeAt(0)) ?? '')
		.replace(/([jd])(ʰ?)ə\u093c/g, (_, letter, breath) => `${letter === 'j' ? 'z' : 'r'}${breath}ə`)
		.replace(/ə?\u094d|\u093c/g, '')
		// at the end a nasal is m in the south, and the sound of the vowel in the north
		.replace(/\u0902(?!\S)/g, /[\u0c00-\u0dff]/.test(text) ? 'm' : '')
		.replace(/\u0902(?=[laeiouəɹ])/g, 'm')
		.replace(/\u0902/g, 'n');
	return /[\u0900-\u0aff]/.test(text) ? [latin, latin.replace(/\S+/g, spoken)] : [latin];
}
