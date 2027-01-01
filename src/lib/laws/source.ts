// The languages the lab can test, by family, and what a reader has to know about each family.
import { BODO_GARO } from './bodoGaro.ts';
import { BURUSHASKI } from './burushaski.ts';
import { DRAVIDIAN } from './dravidian.ts';
import { INDO_IRANIAN } from './indoIranian.ts';
import { MiddleIndoAryan, NewIndoAryan } from './language.ts';
import type { LabSource } from './labState.svelte.ts';
import { MUNDA, MUNDA_PAIRS } from './munda.ts';
import { oldIndoAryan } from './spellings.ts';
import type { OldSpelling } from './testWords.ts';

export type FamilyInfo = Pick<LabSource, 'id' | 'from' | 'diphthongs' | 'halves' | 'signs' | 'keys' | 'example' | 'once' | 'roots' | 'remark' | 'how' | 'languages'> & {
	/** the language of the old words in the dictionary, and how they are written for the laws */
	old: string;
	spell: OldSpelling;
	/** the reconstructed languages of single branches: their words are old words too, in entries that have none of `old` */
	branches?: string[];
	/** other names under which the dictionary has words of the old language: no laws lead to them, and none are missed */
	same?: string[];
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
	same: ['Sk', 'BHSk'],
	spell: oldIndoAryan,
	diphthongs: ['ai', 'au'],
	keys: ['ʰ', 'ṭ', 'ḍ', 'ṇ', 'ñ', 'ŋ', 'ś', 'ṣ', 'ḣ', 'ṁ', 'r̩', 'ṛ', 'ā', 'ī', 'ū', 'ē', 'ō', 'ã'],
	example: 'hasta',
	how: [
		'Test words are all words that the dictionary marks as inherited from an Old Indo-Aryan word. Loans are left out.',
		'The dictionary gives a headword, but the word itself often continues it with a suffix: Hindi *gʰoṛā* goes back to *gʰōṭaka*, not to *gʰōṭa*. The ending of the attested word decides which one it is tested from, and each word says so.',
		'The laws run on a verb in the 3rd person singular, the form in which the dictionary gives the old one: *cálati* becomes Hindi *cale*. The modern dictionaries give the infinitive, *calnā*, from which that form follows. The infinitive stands beside it and goes back to a noun made from the verb, *calnā* to *calanaka* and Gujarati *calvũ* to *calitavyakam*. A verb counts as regular if one of the two comes out right, because the other often follows it by analogy: Hindi *pūcʰnā* has the long vowel of *pūcʰe*.',
		'Participles, gerunds and old infinitives are tested with their own endings, and where no rule can find the old form, as for Pali *katvā* from *kr̩tvā*, the data names it.',
		'A word that does not come out right from the headword of the dictionary is also tried from the Pali and Prakrit words of the same entry: Hindi *pāhan* ‘stone’ is regular from Prakrit *pāhaṇa* beside *pāṣāṇá*. It stays an exception, because that form is irregular itself.',
		'Sounds that the spelling leaves open are not compared: a *y* or *v* that only fills the gap between two vowels, the length of *i* and *u* in Kholosi, Gujarati, Nepali, Maithili, Bengali, Assamese and Odia, *ś* and *ṣ* beside *s* in Nepali, Bengali and Odia, and in Punjabi and Lahnda *n* beside *ṇ* after a consonant and a double beside a single consonant before another one.',
		'Some sources write a language by its letters and others by its sounds, and all of them are read in one way: Assamese with *s*, *z* and *x* also where a source has *c*, *j* and *ś*, and Lahnda with plain stops, *b* for a *ɓ* that is spoken with the breath drawn in.'
	],
	languages: [
		{ id: 'Pa', name: 'Pali', make: (id, name, fam) => new MiddleIndoAryan(id, name, fam) },
		{ id: 'Pk', name: 'Prakrit', make: (id, name, fam) => new MiddleIndoAryan(id, name, fam) },
		// `skip`: surveys of a sister language that stand under the big one in the dictionary, such as
		// Kannauji under Hindi or Bajjika under Maithili, and two that write Bengali as it sounds
		{ id: 'H', name: 'Hindi-Urdu', skip: ['kannauji'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /nā$/, noun: 'anaka' }) },
		{ id: 'P', name: 'Punjabi', skip: ['bagri'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[aᵃ]?[ṇn]ā$/, noun: 'anaka', either: true, letters: [[/(?<=ā)iā/g, 'yā'], [/ᵃ/g, '']] }) },
		{ id: 'L', name: 'Lahnda', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[aᵃ]?[ṇn]$/, noun: 'ana', alike: true, cases: true, either: true, letters: [[/[ᵃⁱᵘ]/g, ''], [/(?<=[aiu]\u0303?)[ɓᶑɠʄ]/gu, '$&$&'], [/ɓ/g, 'b'], [/ᶑ/g, 'ḍ'], [/ɠ/g, 'g'], [/ʄ|j̱/gu, 'j'], [/ɔ/g, 'au'], [/ɛ/g, 'ai']] }) },
		{ id: 'S', name: 'Sindhi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[ai]ṇu$/, noun: 'anaḣ', cases: true }) },
		{ id: 'Khol', name: 'Kholosi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /en$/, noun: 'ana', cases: true, quantity: false, letters: [[/đ/g, 'z']] }) },
		{ id: 'G', name: 'Gujarati', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=h)[eɛ]v[ũu]$|v[ũu]$/, noun: 'itavyakam', cases: true, quantity: false }) },
		{ id: 'M', name: 'Marathi', skip: ['bundeli'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /i?ṇ(ẽ|e)$/, noun: 'anakam', cases: true }) },
		{ id: 'Ku', name: 'Kumaoni', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /a?ṇo$|aṇ$/, noun: 'anakaḣ', cause: /(?<=[aāiīuūeo]\u0303?[^aāiīuūeo\u0303]+)(?:au|ū|o)$/u, cases: true, letters: [[/[ᵃⁱᵘ]|ə$/gu, ''], [/ʦ/g, 'c'], [/ʣ/g, 'j'], [/[ʌə]/g, 'a'], [/ɔ[\u030c\u0304]*/gu, 'au'], [/ɛ\u0304?/gu, 'ai'], [/ãṛ̃/g, 'aṇ'], [/ĩṛ̃/g, 'iṇ'], [/ũṛ̃/g, 'uṇ'], [/\u0303?ṛ̃/gu, 'ṇ'], [/i$/, 'ī'], [/u$/, 'ū']] }) },
		{ id: 'N', name: 'Nepali', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /a?nu$/, noun: 'anakaḣ', cases: true, quantity: false, letters: [[/[śṣ]/g, 's']] }) },
		{ id: 'Mth', name: 'Maithili', skip: ['regmi2014bajjika'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=[āeo])eb$|ab$/, noun: 'itavya', quantity: false, letters: [[/[ᵃⁱᵘ]/g, '']] }) },
		{ id: 'B', name: 'Bengali', skip: ['kim-kim-sangma-ahmad2011tripura', 'kim-kim-sangma2012garo'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=ā)n[ao]$|(?<=[aāeiou])[ov]ā$|ā$/, noun: 'aka', causal: 'āpana', last: /(?<=ān)[ao]$/, alike: true, quantity: false, worn: { e: ['iā', 'ā'], o: ['uā', 'ā'] }, letters: [[/[śṣ]/g, 's'], [/ṇ/g, 'n'], [/(?<=[aāeiu]\u0303?)o(?=[aāei])/gu, 'v']] }) },
		{ id: 'A', name: 'Assamese', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /ib[aā]$/, noun: 'itavya', last: /(?<=ib)a$/, stem: true, quantity: false, letters: [[/cʰ?/g, 's'], [/jʰ?/g, 'z'], [/[śṣ]/g, 'x'], [/ṛʰ?/g, 'r'], [/ṇ/g, 'n'], [/ɔ/g, 'a']] }) },
		{ id: 'Or', name: 'Odia', skip: ['beine2017bhatri'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /ibā$/, noun: 'itavyaka', quantity: false, letters: [[/[śṣ]/g, 's']] }) }
	]
};
export const FAMILIES = [INDO_ARYAN, INDO_IRANIAN, DRAVIDIAN, MUNDA, ...MUNDA_PAIRS, BURUSHASKI, BODO_GARO];
