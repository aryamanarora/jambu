// The Bodo-Garo languages are known from word lists of single villages, and the villages of one language
// speak differently. So the laws lead to thirteen varieties, each known from the lists of some villages.

import { Language, type Built, type Reading, type Word } from './language.ts';
import type { FamilyInfo } from './source.ts';

const LETTERS: Record<string, string> = {
	ɑ: 'a', ʌ: 'a', ɛ: 'e', æ: 'e', ɜ: 'e', ɔ: 'o', ɪ: 'i', ʊ: 'u', ɯ: 'ɨ', ʉ: 'ɨ', ə: 'ɨ', ɾ: 'r', ɽ: 'r', ɡ: 'g', q: 'ʔ', ʼ: 'ʔ', "'": 'ʔ', ʰ: 'h', ʸ: 'y', ʲ: 'y',
	v: 'w', β: 'w', ʋ: 'w', f: 'ph', ɸ: 'ph', ɖ: 'd', ʈ: 't', '.': '', ʃ: 's', ʂ: 's', z: 'J', ʒ: 'J'
};

/** The surveys that leave a part of some words out of their comparison, in brackets: an ending, or the classifier before a numeral. The dictionary sets it off with a hyphen. */
const SET_OFF = ['kim-kim-sangma-ahmad2011tripura', 'kim-kim-sangma2012garo', 'kim-ahmad-kim-sangma2011kochbd'];
const CLASSIFIER = /^(?:kai|khrok|krɨŋ|khok|goi?|go[nt]|mɨŋ|k[eiɨ])-/;

/** A word of the lists in one spelling: one letter for each sound, without accents, length and the signs of the editors. */
export function plain(word: string, source = ''): string {
	let s = word.normalize('NFD').trim()
		.replace(/([\u0301\u0300\u0302\u0306\u030c\u0311\u0361]) (?=\S)/gu, '$1') // an accent or a tie that stands between two letters has left a space behind
		.replace(/\([^)]*\)/g, '').split('/')[0] // what stands in brackets or after a stroke is a second word
		.replace(/ ?\u032f ?/gu, '') // the arc of a diphthong, which has slipped one letter to the right
		.replace(/d\u0323z\u0301|d\u0361?[ʒʑ]/gu, 'J').replace(/t\u0361?ʃ\u0361?/gu, 'c').replace(/s\u0301/gu, 's')
		.replace(/\u0303/gu, '~').replace(/[\p{M}ː¹0+]/gu, '').normalize('NFC');
	s = [...s].map((c) => LETTERS[c] ?? c).join('').replace(/dJ|J/g, 'j');
	if (SET_OFF.includes(source)) s = CLASSIFIER.test(s) ? s.replace(CLASSIFIER, '') : s.replace(/(?<=.)-.*/, '');
	return s.replace(/\s+/g, ' ').trim();
}

const VOWEL = /[aeiouɨə]/;
/** A part that is never a word by itself. */
const PREFIX = /^(?:[^aeiouɨə]*ə|a)$/;
/** The same word in the letters of the laws: a breath after p, t, k belongs to them, and at the end of a word b, d, g cannot be told from p, t, k. */
export const inLaws = (word: string) =>
	word.replace(/[ -]/g, '').replace(/([aeiouɨ])~/g, '$1\u0303').normalize('NFC').replace(/ch/g, 'c').replace(/sh/g, 's').replace(/([ptk])h/g, '$1ʰ')
		.replace(/(?<=[aeiouɨ])y(?![aeiouɨ])/g, 'i').replace(/(?<=aʔ?)[ow](?![aeiouɨ])/g, 'u')
		.replace(/[bdg]$/, (c) => ({ b: 'p', d: 't', g: 'k' })[c]!);
/** What one village writes and the next one does not: double consonants, the glottal stop, the vowel between a consonant and r, l or a nasal. */
export const even = (word: string) =>
	word.replace(/ʔ/g, '').replace(/([^ʰ])\1/g, '$1').replace(/iy(?=[aeiouɨ])/g, 'i')
		.replace(/([ptkbdgcsjh]ʰ?)([aeiouɨ])([rl])([aeiouɨ])/g, (all, c, v, l, next) => (v === next || v === 'ɨ' ? c + l + next : all))
		.replace(/^([ptkbdgcsj]ʰ?)[ɨi](?=[nm][aeiouɨ])/, '$1');

class BodoGaro extends Language {
	spell(word: string, source = '') {
		return inLaws(plain(word, source)) || null;
	}
	fold(o: number[]) {
		return this.cut(even(this.fam.inv.spell(o)));
	}
	/** The whole old word, and then without its first or its last part: many languages lack a prefix that others have. */
	readings(w: Word): Reading[] {
		const target = this.fold(this.cut(w.form)), parts = w.head.source.replace(/^\*/, '').split('-').filter(Boolean);
		const out: Reading[] = [{ basis: { form: w.head.form, label: '' }, target, verb: false, sure: true }];
		for (let n = parts.length - 1; n > 0; n--) for (let i = parts.length - n; i >= 0; i--) {
			const form = parts.slice(i, i + n).join('');
			const left = [i > 0 && '*' + parts.slice(0, i).join('-') + '-', i + n < parts.length && '*-' + parts.slice(i + n).join('-')].filter(Boolean);
			if (VOWEL.test(form) && !PREFIX.test(form)) out.push({ basis: { form, label: 'without ' + left.join(' and ') }, target, verb: false, sure: true });
		}
		return out;
	}
	because(w: Word, _out: number[], target: number[], outcome: (form: string) => number[]): Built | null {
		const word = this.fam.inv.spell(target);
		for (const { basis } of this.readings(w)) {
			const old = this.fam.inv.spell(outcome(basis.form)), at = old.length > 1 ? word.indexOf(old) : -1;
			if (at < 0) continue;
			const more = [word.slice(0, at), word.slice(at + old.length)];
			return ['affix', 'with ' + [more[0] && more[0] + '-', more[1] && '-' + more[1]].filter(Boolean).join(' and ')];
		}
		return null;
	}
}

/** Each variety with the language that the dictionary has its words under, and the villages whose lists it is known from; the first one is its id. */
const VARIETIES: [string, string, string][] = [
	['Garo', 'Garo', 'garobd2012-a-gajni garobd2012-d-namchapara garobd2012-e-songra garobd2012-f-nagar-sontosh garobd2012-g-sapmari garobd2012-h-digholbag garobd2012-i-chunia garobd2012-n-utrail garobd2012-o-birisiri koch2011-garo-tura tripura2011-u-gajni tripura2011-v-nagar-sontosh'],
	['A’tong', 'Garo', 'garobd2012-l-bharatpur garobd2012-m-nalchapra tripura2011-w-nalchapra'],
	['Rabha', 'Rabha', 'koch2011-rongdani-rabha-tura rabha_maituri rabha_rongdani'],
	['Tintekiya Koch', 'Koch', 'garobd2012-b-nokshi garobd2012-c-kholchanda koch2011-tintekiya-koch-haldibari koch2011-tintekiya-koch-noksi koch2011-tintekiya-koch-santipuri kochbd2011-b-nokshi kochbd2011-c-kholchanda kochbd2011-r-chandabhoi'],
	['Harigaya Koch', 'Koch', 'koch2011-harigaya-koch-ampati koch2011-harigaya-koch-harigaon'],
	['Wanang Koch', 'Koch', 'koch2011-wanang-koch-khalpara koch2011-wanang-koch-khilbui'],
	['Margan Koch', 'Koch', 'koch2011-margan-koch-marganpara'],
	['Chapra Koch', 'Koch', 'kochbd2011-q-uttor-nokshi'],
	['Koch-Rabha', 'Koch', 'koch2011-koch-rabha-debitola'],
	['Debbarma', 'Kokborok', 'tripura2011-p-doluchara tripura2011-q-satchari-tripura-basti tripura2011-r-khumulung'],
	['Riang', 'Kokborok', 'tripura2011-t-oldlankar'],
	['Usoi', 'Kokborok', 'tripura2011-a-boro-pharangsia tripura2011-b-choto-madhuk tripura2011-j-robertpara tripura2011-k-bethanipara tripura2011-l-katchaptali'],
	['Kokborok', 'Kokborok', 'tripura2011-c-dolchari tripura2011-d-lombapara tripura2011-e-pakkhipara tripura2011-f-tongpaipara tripura2011-g-mildhanpara tripura2011-h-noimail-gutchagram tripura2011-i-beltolipara tripura2011-m-laiphu-karbaripara tripura2011-n-krishna-dayalpara tripura2011-o-jarichandrapara tripura2011-s-barbakpur']
];

export const BODO_GARO: FamilyInfo = {
	id: 'bodo-garo',
	from: 'Proto-Bodo-Garo',
	old: 'PBG',
	// not a published form that leaves a sound open, such as *tV-pla or *n(aʔ)ŋ
	spell: (word) => (/^\*[^\s,/()~V']+$/.test(word) ? { form: word.slice(1).replace(/-/g, '') } : null),
	diphthongs: [],
	once: true,
	keys: ['ʰ', 'ʔ', 'ŋ', 'ɨ', 'ə', 'ʦ', 'ã'],
	example: 'nok',
	remark: { text: 'Most of these old forms are Jambu’s own, the others those of Burling 1959. They were chosen because they fit the words that they are tested on.' },
	how: [
		'The words come from the survey lists of 53 villages in Bangladesh and north-east India. Villages of one language that speak alike are taken together as one variety.',
		'Every old word counts once in each variety, by the word that fits it best. Unfold a line to see the others with their reasons.',
		'A hyphen in an old word sets off a prefix or the parts of a compound. Where a language has only some of the parts, the laws run on these, and the line says so.',
		'The lists spell in many ways. Here *c* and *j* stand for the affricates in *church* and *judge*, *y* for the glide, and *ʰ* for a breath. Length and tone are left out. The glottal stop and double consonants are not compared, because many lists do not write them.',
		'A fairer test was made while the laws were worked out: if one variety is left out, the old form is worked out from the others and its word is then predicted. 74% of these predictions were right, and 59% if a whole branch is left out.'
	],
	languages: VARIETIES.map(([name, of, villages]) => {
		const codes = villages.split(' ');
		return { id: codes[0], name, dialect: { of, codes }, make: (id, name, fam) => new BodoGaro(id, name, fam) };
	})
};
