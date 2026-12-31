// The languages the lab can test, by family, and what a reader has to know about each family.
import { CentralIndoAryan, MiddleIndoAryan } from './language.ts';
import type { LabSource } from './labState.svelte.ts';
import { oldIndoAryan } from './spellings.ts';
import type { OldSpelling } from './testWords.ts';

export type FamilyInfo = Pick<LabSource, 'id' | 'from' | 'diphthongs' | 'keys' | 'example' | 'once' | 'remark' | 'how' | 'languages'> & {
	/** the language of the old words in the dictionary, and how they are written for the laws */
	old: string;
	spell: OldSpelling;
};

export const INDO_ARYAN: FamilyInfo = {
	id: 'indo-aryan',
	from: 'Old Indo-Aryan',
	old: 'Indo-Aryan',
	spell: oldIndoAryan,
	diphthongs: ['ai', 'au'],
	keys: ['ʰ', 'ṭ', 'ḍ', 'ṇ', 'ñ', 'ŋ', 'ś', 'ṣ', 'ḣ', 'ṁ', 'r̩', 'ṛ', 'ā', 'ī', 'ū', 'ē', 'ō', 'ã'],
	example: 'hasta',
	how: [
		'Test words are all words that the dictionary marks as inherited from an Old Indo-Aryan word. Loans are left out.',
		'The dictionary gives a headword, but the word itself often continues it with a suffix: Hindi *gʰoṛā* goes back to *gʰōṭaka*, not to *gʰōṭa*. The ending of the attested word decides which one it is tested from, and each word says so. A Hindi verb is tested in the 3rd person singular.',
		'Sounds that the spelling leaves open are not compared: a *y* or *v* that only fills the gap between two vowels.'
	],
	languages: [
		{ id: 'Pa', name: 'Pali', make: (id, name, fam) => new MiddleIndoAryan(id, name, fam) },
		{ id: 'Pk', name: 'Prakrit', make: (id, name, fam) => new MiddleIndoAryan(id, name, fam) },
		// the survey of Kannauji, a sister of Hindi, stands under Hindi in the dictionary
		{ id: 'H', name: 'Hindi-Urdu', skip: ['kannauji'], make: (id, name, fam) => new CentralIndoAryan(id, name, fam) }
	]
};
export const FAMILIES = [INDO_ARYAN];
