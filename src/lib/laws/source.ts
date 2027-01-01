// The languages the lab can test, by family, and what a reader has to know about each family.
import { BURUSHASKI } from './burushaski.ts';
import { DRAVIDIAN } from './dravidian.ts';
import { INDO_IRANIAN } from './indoIranian.ts';
import { MiddleIndoAryan, NewIndoAryan } from './language.ts';
import type { LabSource } from './labState.svelte.ts';
import { MUNDA } from './munda.ts';
import { oldIndoAryan } from './spellings.ts';
import type { OldSpelling } from './testWords.ts';

export type FamilyInfo = Pick<LabSource, 'id' | 'from' | 'diphthongs' | 'halves' | 'signs' | 'keys' | 'example' | 'once' | 'roots' | 'remark' | 'how' | 'languages'> & {
	/** the language of the old words in the dictionary, and how they are written for the laws */
	old: string;
	spell: OldSpelling;
	/** the reconstructed languages of single branches: their words are old words too, in entries that have none of `old` */
	branches?: string[];
	/** the file beside the laws that says how each old word is read, where its spelling does not tell */
	read?: string;
	/** languages between the old one and the tested ones: what descends from their words descends from the old word above them */
	through?: string[];
	/** what the dictionary has as a variant of an inherited word is tested too, because the word of another dialect stands there */
	variants?: boolean;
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
		'The dictionary gives a headword, but the word itself often continues it with a suffix: Hindi *gʰoṛā* goes back to *gʰōṭaka*, not to *gʰōṭa*. The ending of the attested word decides which one it is tested from, and each word says so. The verbs of the modern languages are tested in the 3rd person singular, because their infinitives have an ending of another origin.',
		'Sounds that the spelling leaves open are not compared: a *y* or *v* that only fills the gap between two vowels, the length of *i* and *u* in Gujarati, Nepali, Bengali and Odia, and *ś* and *ṣ* beside *s* in the last three.'
	],
	languages: [
		{ id: 'Pa', name: 'Pali', make: (id, name, fam) => new MiddleIndoAryan(id, name, fam) },
		{ id: 'Pk', name: 'Prakrit', make: (id, name, fam) => new MiddleIndoAryan(id, name, fam) },
		// `skip`: surveys of a sister language that stand under the big one in the dictionary, such as
		// Kannauji under Hindi, and two that write Bengali as it sounds
		{ id: 'H', name: 'Hindi-Urdu', skip: ['kannauji'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /nā$/ }) },
		{ id: 'P', name: 'Punjabi', skip: ['bagri'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[aᵃ]?[ṇn]ā$/ }) },
		{ id: 'S', name: 'Sindhi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[ai]ṇu$/, cases: true }) },
		{ id: 'G', name: 'Gujarati', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=h)[eɛ]v[ũu]$|v[ũu]$/, cases: true, quantity: false }) },
		{ id: 'M', name: 'Marathi', skip: ['bundeli'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /i?ṇ(ẽ|e)$/, cases: true }) },
		{ id: 'N', name: 'Nepali', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /a?nu$/, cases: true, quantity: false, letters: [[/[śṣ]/g, 's']] }) },
		{ id: 'B', name: 'Bengali', skip: ['kim-kim-sangma-ahmad2011tripura', 'kim-kim-sangma2012garo'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=ā)n[ao]$|(?<=[aāeiou])[ov]ā$|ā$/, alike: true, quantity: false, letters: [[/[śṣ]/g, 's'], [/ṇ/g, 'n'], [/(?<=[aāeiu]\u0303?)o(?=[aāei])/gu, 'v']] }) },
		{ id: 'Or', name: 'Odia', skip: ['beine2017bhatri'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /ibā$/, quantity: false, letters: [[/[śṣ]/g, 's']] }) }
	]
};
export const FAMILIES = [INDO_ARYAN, INDO_IRANIAN, DRAVIDIAN, MUNDA, BURUSHASKI];
