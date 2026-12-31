/** devanagari.ts — Sanskrit words in Devanagari, spelled from their transcription. */

const CONSONANTS: Record<string, string> = {
	k: 'क', kʰ: 'ख', g: 'ग', gʰ: 'घ', ṅ: 'ङ', ŋ: 'ङ',
	c: 'च', cʰ: 'छ', j: 'ज', jʰ: 'झ', ñ: 'ञ',
	ṭ: 'ट', ṭʰ: 'ठ', ḍ: 'ड', ḍʰ: 'ढ', ṇ: 'ण',
	t: 'त', tʰ: 'थ', d: 'द', dʰ: 'ध', n: 'न',
	p: 'प', pʰ: 'फ', b: 'ब', bʰ: 'भ', m: 'म',
	y: 'य', r: 'र', l: 'ल', v: 'व', ś: 'श', ṣ: 'ष', s: 'स', h: 'ह', ḷ: 'ळ'
}; // prettier-ignore
/** Each as a letter of its own, and as the sign on a consonant. */
const VOWELS: Record<string, [string, string]> = {
	a: ['अ', ''], ā: ['आ', 'ा'], i: ['इ', 'ि'], ī: ['ई', 'ी'], u: ['उ', 'ु'], ū: ['ऊ', 'ू'],
	r̥: ['ऋ', 'ृ'], r̩: ['ऋ', 'ृ'], r̥̄: ['ॠ', 'ॄ'], r̩̄: ['ॠ', 'ॄ'], l̥: ['ऌ', 'ॢ'], l̩: ['ऌ', 'ॢ'],
	e: ['ए', 'े'], ē: ['ए', 'े'], ai: ['ऐ', 'ै'], o: ['ओ', 'ो'], ō: ['ओ', 'ो'], au: ['औ', 'ौ']
}; // prettier-ignore
const OTHERS: Record<string, string> = { ṁ: 'ं', ṃ: 'ं', ḣ: 'ः', ḥ: 'ः', m̐: 'ँ', "'": 'ऽ', '’': 'ऽ' };
const VIRAMA = '्';

const letters = <T>(list: Record<string, T>) => new Map(Object.entries(list).map(([key, value]) => [key.normalize('NFD'), value]));
const [consonants, vowels, others] = [letters(CONSONANTS), letters(VOWELS), letters(OTHERS)];
const longestFirst = [...consonants.keys(), ...vowels.keys(), ...others.keys()].sort((a, b) => b.length - a.length);

/** The word in Devanagari, without its accents; null if it has a sound that Sanskrit does not. */
export function devanagari(word: string): string | null {
	// the acute of ś belongs to the letter
	let rest = word.normalize('NFD').replace(/(s?)[\u0300\u0301]/g, (mark, s) => (s ? mark : '')).replace(/[-‑]$/, '');
	let out = '';
	let bare = false; // the last consonant has no vowel yet
	while (rest) {
		const letter = longestFirst.find((key) => rest.startsWith(key) && !/^[\u0300-\u036f]/.test(rest.slice(key.length)));
		if (!letter) return null;
		rest = rest.slice(letter.length);
		if (consonants.has(letter)) {
			out += (bare ? VIRAMA : '') + consonants.get(letter);
			bare = true;
		} else if (vowels.has(letter)) {
			out += vowels.get(letter)![bare ? 1 : 0];
			bare = false;
		} else {
			if (bare) return null;
			out += others.get(letter);
		}
	}
	return out + (bare ? VIRAMA : '');
}
