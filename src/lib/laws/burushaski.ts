// Burushaski is one language in the dictionary. Its dialects are tested here like languages: Hunza and
// Nager, which are close to each other, on one side, and Yasin on the other.

import { PlainLanguage } from './language.ts';
import type { FamilyInfo } from './source.ts';

class Burushaski extends PlainLanguage {
	/** Without the hyphens, which only stand for the prefix or the ending that a word needs: -, -́, -̇ and -̈. Of a phrase, the first word is compared. */
	spell(word: string) {
		return this.written(word).split(' ')[0].normalize('NFD').replace(/-[\u0301\u0307\u0308]?/g, '').normalize('NFC') || null;
	}
	whole(word: string) {
		const written = this.written(word);
		return written === this.spell(word) ? '' : written;
	}
	/** Berger writes w, the dictionary v as in all living languages. And it cuts off the hyphen before the first letter, but not the sign on it. */
	private written(word: string) {
		return word.replace(/^(?=[\u0301\u0307\u0308])/, '-').replace(/v/g, 'w');
	}
}

export const BURUSHASKI: FamilyInfo = {
	id: 'burushaski',
	from: 'Proto-Burushaski',
	old: 'PBr',
	spell: (word) => (/^\*[^\s,/()~V]+$/.test(word) ? { form: word.slice(1) } : null),
	diphthongs: [],
	halves: true,
	signs: true,
	variants: true,
	keys: ['á', 'ẹ', 'ā̂', 'ā̌', 'ʦ', 'ʦ̣', 'ʣ̣', 'ś', 'ṣ', 'ṭ', 'ḍ', 'ỵ', 'ŋ', 'ɣ', 'ʰ', '-́'],
	example: 'yẹ́k',
	once: true,
	remark: { text: 'These old forms are Jambu’s own. They were worked out from the words that they are tested on, and only two sides can be compared, Yasin with Hunza and Nager. So a good fit here proves little.' },
	how: [
		'The words are the native ones of Berger’s dictionary of 1998 that Yasin has beside Hunza or Nager. More than a hundred old words are left out, most of them because the word is borrowed or because the two sides are too unlike each other.',
		'Every old word counts once in each dialect, by the word that fits it best. Unfold a line to see the others with their reasons.',
		'One sound of the old forms is found in no dialect: *ẹ*, a vowel between *i* and *e*. Berger’s *w* is kept here, although Jambu writes it *v* in the words of today.',
		'“-” at the beginning is the prefix that most verbs and the words for body parts and relatives need, as in *-yẹ́k* ‘name’. “-́” is the same prefix with the accent. “-” at the end stands for the ending of a verb. These signs and the accent are not compared.',
		'A fairer test was made while the laws were worked out: from the Hunza or Nager word alone, they allow about four Yasin words on average, and in 67% of 916 cases the real one is among them.',
		'Berger wrote a study of the older sounds himself (*Beiträge zur historischen Laut- und Formenlehre des Burushaski*, 2008). It was not available, so some of these laws may be there already.'
	],
	// "NH" are the words that Berger heard from Nasiruddin Hunzai, whose dialect is that of Hunza
	languages: [['Berger-HZ', 'Hunza', 'Berger-NH'], ['Berger-NG', 'Nager'], ['Berger-YS', 'Yasin']].map(([id, name, ...more]) => ({
		id, name, only: ['berger-auto', 'berger'], dialect: { of: 'Bur', codes: [id, ...more] }, make: (id, name, fam) => new Burushaski(id, name, fam)
	}))
};
