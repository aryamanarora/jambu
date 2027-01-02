// The languages the lab can test, by family, and what a reader has to know about each family.
import { BODO_GARO } from './bodoGaro.ts';
import { BURUSHASKI } from './burushaski.ts';
import { DRAVIDIAN } from './dravidian.ts';
import { INDO_IRANIAN } from './indoIranian.ts';
import { MiddleIndoAryan, NewIndoAryan, type Modern } from './language.ts';
import type { LabSource, LanguageInfo } from './labState.svelte.ts';
import { MUNDA, MUNDA_PAIRS } from './munda.ts';
import { oldIndoAryan } from './spellings.ts';
import type { OldSpelling } from './testWords.ts';

export type FamilyInfo = Pick<LabSource, 'id' | 'from' | 'diphthongs' | 'halves' | 'raised' | 'signs' | 'keys' | 'example' | 'once' | 'roots' | 'remark' | 'how' | 'languages' | 'groups'> & {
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
	/** the tag of old words that were worked out with these same laws: they cannot show that the laws hold, so only their own pages run them */
	omit?: string;
};

/** The endings of persons, tenses, participles and infinitives in the texts of older Hindi, Awadhi and Braj. */
const ENDINGS = [
	'[aāiīuūeo]ṁ?|a[iu]ṁ?|ah[iīuū]ṁ?|aha|ahai|h[iīuū]ṁ?|a?s[iī]|e[iu]|es[iī]|[ie]h[iu]', // present, imperative
	'[ai]?(?:t|nt|nd|d)(?:[aāiīuūe]|ai|au)ṁ?', // present participle
	'[iī]?y?(?:[aāeou]|au)ṁ?|is[iu]|e[uh]u|[iī]n[hʰ]?[aiī]', // past
	'[iī](?:y|jj?)?(?:ai|at[aiī]|ahiṁ?|e|a|au)', // passive
	'(?:ai|[aie])?h(?:ai|au|a[hi]i|ahu)ṁ?|(?:ai|au|ah[iu]|[aeiuū])ṁ?g(?:[āīeo]|au)|[ai]?b(?:[aāīeoui]|au)|asy(?:au|ūṁ)', // future
	'a?[nṇ](?:[aāiīuūeo]|ai|au)ṁ?|i?v(?:[oā]|au)|a?nih?ār[aāiīuo]?', // infinitive, agent
	'[aiāe]?l(?:[aāiīeu]|au)', // the past of the eastern texts
	'ān(?:[aāiīeo]|au)|i(?:kai|kari|ke)' // verbs of state; gerund
];
/** Older Hindi as Callewaert's dictionary of its poetry quotes it: every form that the texts have. */
const TEXT: Modern = {
	verb: /./, text: new RegExp(`^(?:${ENDINGS.join('|')})$`, 'u'), cases: true, nasals: true,
	// gaṁvāra has a nasal vowel, and newer books leave out the last a
	letters: [[/^v/, 'b'], [/(?<=[aāiīuūeo])ḍ(?!ḍ)/gu, 'ṛ'], [/ṁ(?=[nmṇ])/gu, ''], [/ṁ/gu, '\u0303'], [/(?<![aāiīuūeo\u0303])$/u, 'a']]
};
/** Older Gujarati and Marwari are quoted from texts as well, but v and ḍ stay as they are written. */
const TEXT_WEST: Modern = { ...TEXT, letters: [[/ṁ(?=[nmṇ])/gu, ''], [/ṁ/gu, '\u0303'], [/(?<![aāiīuūeo\u0303])$/u, 'a']] };
/** Kotgarhi and Kochi: the tones, the length of a vowel and the double consonant after a stressed one are heard, but they tell no words apart. */
const SIMLA: [RegExp, string][] = [
	[/[ᵃⁱᵘ\u0300\u0301\u0306\u0307\u030c\u0304\u0361-]/gu, ''], [/[āǎ]/g, 'a'], [/ī/g, 'i'], [/ū/g, 'u'], [/ɪ/g, 'i'], [/ʊ/g, 'u'], [/[εέὲ]/g, 'ɛ'],
	[/([kgʦʣcjṭḍtdpbmnṇlḷrṛsśv])\1/gu, '$1']
];
/**
 * Shina is written in many ways. Its books and lists mark the length of a vowel by different habits, and a last -u and -o,
 * y and v between two vowels, j and ź, ẓ and ʣ̣ are one sound each, heard differently from place to place.
 * At the end of a word a voiced sound is spoken without voice, and some write that.
 */
const SHINA: [RegExp, string][] = [
	[/[\u032F\u0325\u032Dʔʸʷʳᵉⁱᵘˣ]/gu, ''], [/[ʌə]/g, 'a'], [/[ɪɨ]/g, 'i'], [/ʊ/g, 'u'], [/[ɛæ]/g, 'e'], [/ɔ/g, 'o'], [/[āâǎ]/g, 'a'], [/[êě]/g, 'e'], [/[îǐ]/g, 'i'], [/[ôǒ]/g, 'o'], [/[ûǔ]/g, 'u'], [/[\u0304\u0302\u030C]/g, ''], [/[ẵẫ]/g, 'ã'], [/[ễ]/g, 'ẽ'], [/[ỗ]/g, 'õ'], [/έ/g, 'e'], [/r\u0303/g, 'r'],
	[/(?<=[aeiou]\u0303?)ʰ$/u, ''], [/^ʰ/, 'h'], [/([aeiou])\1/g, '$1'], [/x/g, 'kʰ'], [/ɣ/g, 'g'], [/f/g, 'pʰ'], [/q/g, 'k'],
	[/ʣ\u0323/g, 'ẓ'], [/ʣ/g, 'z'], [/ź/g, 'j'], [/gv(?=[ie])/g, 'gu'], [/(?<=[aeiouãẽĩõũ])[yv](?=[aeiouãẽĩõũ])/gu, ''],
	[/b$/, 'p'], [/d$/, 't'], [/ḍ$/, 'ṭ'], [/g$/, 'k'], [/z$/, 's'], [/ẓ$/, 'ṣ'], [/j$/, 'ś'], [/(?<=[aeiouãẽĩõũ].*)u$/u, 'o']
];

/** Khowar: the length of a vowel is not written, or by habit; r before a stop is heard as h, x or hr; ʦ̣h stands for ʦ̣ʰ, and ś for ṣ before ṭ and k; ŋ at the end is written with and without its stop. */
const KHOWAR: [RegExp, string][] = [
	[/[¹²³ᵘ\u030C\u0306]|\(h\)/gu, ''], [/[ʌəāǎ]/g, 'a'], [/[ɛæεέEÉě]/g, 'e'], [/[ɪⁱǐ]/g, 'i'], [/[ʊǔü]/g, 'u'], [/[ɔǒ]/g, 'o'], [/\u0304/g, ''], [/q/g, 'k'], [/ð/g, 'd'],
	[/(?<=[aeiou])(?:hr?|x)(?=[tṭʦc])/gu, 'r'], [/(?<=[ʦc]\u0323?)h/gu, 'ʰ'], [/\u0303?n(?=[kg])/g, 'ŋ'], [/\u0303?[nṇ](?=[ṭḍ])/g, 'ṇ'], [/\u0303n/g, 'n'], [/ŋ[kg]$/, 'ŋ'], [/ś(?=[ṭk])/g, 'ṣ'], [/f/g, 'v'], [/x$/, 'ɣ'], [/(?<=[aeo])u$/u, 'v']
];

/** Palula and its sisters: the accent is not compared; the breath of a voiced stop is written before or after its r; a last -o is -u in Ashret, unless it has the accent. */
const PALULA: [RegExp, string][] = [
	[/[\u032F\u0325\u032D\u0330ʔʸʷʳᵉᵃᵘⁱᵊˣ]/gu, ''], [/[ʌəɑ]/g, 'a'], [/[ɪɨ]/g, 'i'], [/ʊ/g, 'u'], [/[ɛæεέǽ]/g, 'e'], [/ɔ/g, 'o'],
	[/â|ǎ/g, 'a'], [/ê|ě/g, 'e'], [/î|ǐ/g, 'i'], [/ô/g, 'o'], [/û|ǔ/g, 'u'], [/[\u0302\u030C](?!$)/gu, ''], [/r\u0303/g, 'r'],
	[/([gdbjḍ])rh/g, '$1ʰr'], [/([kgcjṭḍtdpb])h/g, '$1ʰ'], [/([lrmnṇyv])ʰ/g, '$1h'], [/x/g, 'kʰ'], [/ɣ/g, 'g'], [/f/g, 'pʰ'], [/q/g, 'k'], [/ʣ/g, 'z'], [/ź/g, 'j'],
	[/(?<=[aāeiīouū].*)o$/u, 'u'], [/ǒ/g, 'o'], [/[\u0302\u030C]/gu, ''], [/([kgcjṭḍtdpbʦlmnṇrsṣśvy])\1/g, '$1'], [/[nñ](?=[kg])/g, 'ŋ'], [/[nŋ](?=[cj])/g, 'ñ'], [/n(?=[ṭḍ])/g, 'ṇ'], [/s(?=ṭ)/g, 'ṣ']
];

/** Indus Kohistani: tone is not compared; a last short vowel after nḍ is no more than an echo; ṽ makes the vowel before it nasal; a voiceless stop at the end has a breath, which only Zoller writes. */
const KOHISTANI: [RegExp, string, RegExp?][] = [
	[/[\u032F\u0325\u032D\u0330\u0308\u030A\u0307ᵃⁱᵘᵊˣʔ’*ⁿᶯʸ]/gu, ''], [/\([^)]*\)/g, ''], [/[ʌəɑåɐ]/g, 'a'], [/[ɪɨ]/g, 'i'], [/[ʊʉ]/g, 'u'], [/[ɛæε]/g, 'e'], [/ɔ/g, 'o'],
	[/[āâǎ]/g, 'a'], [/[êě]/g, 'e'], [/[îǐ]/g, 'i'], [/[ôǒ]/g, 'o'], [/[ûǔ]/g, 'u'], [/[ẵẫ]/g, 'ã'], [/ễ/g, 'ẽ'], [/ỗ/g, 'õ'], [/ŷ/g, 'y'], [/[\u0304\u0302\u030C]/gu, ''], [/r\u0303/g, 'r'], [/ỹ/g, '\u0303y'], [/ṽ/g, '\u0303v'], [/\u0303{2,}/g, '\u0303'],
	[/^sh/, 'ś'], [/ae/g, 'e'], [/([kgcjṭḍtdpbʦzẓź]\u0323?)h/g, '$1ʰ'], [/x/g, 'kʰ'], [/[ɣɢ]/g, 'g'], [/f/g, 'pʰ'], [/q/g, 'k'], [/ʣ\u0323/g, 'ẓ'], [/ʣ/g, 'z'], [/h$/, ''],
	[/([aeiou]\u0303?)[iy](?=[^aeiou\u0303])/gu, '$1y'], [/(?<=[aeiou]\u0303?)[iy]$/u, 'y'], [/n(?=[kg])/g, 'ŋ'], [/n(?=[ṭḍ])/g, 'ṇ'], [/n(?=[cjź])/g, 'ñ'], [/([kṭtpcʦ]\u0323?)$/u, '$1ʰ']
];

/**
 * Pashai is a group of dialects that are as far apart as languages. Those with the most words are tested each by itself,
 * and together the words of all others and those whose dialect the sources do not say.
 */
const PASHAI_DIALECTS: [id: string, name: string, more?: string[]][] = [
	['laur', 'Laurowani'], ['dar', 'Darrai-i Nur', ['HKAT-psi_am', 'zoller-pas-darrainur']], ['ar', 'Areti', ['HKAT-aee_at']],
	['deg', 'Gorayk', ['zoller-pas-degano']], ['kur', 'Kurangali', ['kurd', 'HKAT-aee_kg']], ['weg', 'Wegali'], ['gul', 'Gulbahari']
];
/** ə, æ and ɔ are only heard for a and o; x is a sound of its own; Lehr writes L for ɬ, and ś for ṣ before a stop; n stands for every nasal before its stop. */
const PASHAI: [RegExp, string, RegExp?][] = [
	[/[\u032F\u0325\u032D\u0330\u0308\u030A\u0307ᵃⁱᵘᵉᵊᵆʷʔ’']/gu, ''], [/\([^)]*\)/g, ''], [/L/g, 'ɬ'], [/æ(?=\u0304?\u0303?$)/u, 'e'], [/[ʌəæ]/g, 'a'], [/ǣ/g, 'ā'], [/ɨ/g, 'i'], [/[ɛεẹ]/g, 'e'], [/[ɔọ]/g, 'o'], [/ü/g, 'u'],
	[/[ǎâ]/g, 'a'], [/[ěê]/g, 'e'], [/[ǐî]/g, 'i'], [/[ǒô]/g, 'o'], [/[ǔû]/g, 'u'], [/(?<=[eo])\u0304/g, ''], [/[\u030C\u0302\u0306-]/gu, ''],
	[/q/g, 'k'], [/χ/g, 'x'], [/ðl/g, 'l'], [/ð/g, 'd'], [/ḷ/g, 'l'], [/ḣ/g, 'h'], [/ś(?=[ṭp])/g, 'ṣ', /lehr/], [/([kgcjṭḍtdpbmnlrvsśṣ])\1/g, '$1'], [/n(?=[kg])/g, 'ŋ'], [/n(?=[cjź])/g, 'ñ'], [/n(?=[ṭḍ])/g, 'ṇ']
];
const pashai = (id: string, name: string, dialect: LanguageInfo['dialect'], more: Partial<Modern> = {}): LanguageInfo => ({
	id, name, dialect, make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=.)em$|y[aā]m$/, third: true, quantity: false, oblique: [['akka', '-akka-'], ['ikka', '-ikka-']], letters: PASHAI, ...more })
});

/**
 * Kalasha: the length of a vowel tells no words apart. A vowel with a dot is spoken with the tip of the tongue turned back; it took in
 * an older ṇ, ṭ or ḍ and is read as a vowel with ṛ after it, as Birir still has it and Morgenstierne writes it: pẹ̃, pr̆ẽ 'hand'. A last u after another vowel is v.
 */
const KALASHA: [RegExp, string, RegExp?][] = [
	[/[\u0301\u0300\u0302\u0308\u030C\u0304ᵘᵊˢᵃᵉⁱ]/gu, ''], [/tsh/g, 'c'], [/sh/g, 'ś'], [/[āǎâæǣǽʌəə̄]/gu, 'a'], [/[īǐî]/g, 'i'], [/[ūǔûü]/g, 'u'], [/[ɛεέêě]/g, 'e'], [/[ɔôǒò]/g, 'o'], [/\u0304/g, ''],
	[/[rʳ]\u0306/gu, 'ṛ'], [/(?<=[^aeiouạẹịọụ\u0303\u0323])ị(?=k$)/u, 'i'], [/ạ/g, 'a\u0323'], [/ẹ/g, 'e\u0323'], [/ị/g, 'i\u0323'], [/ọ/g, 'o\u0323'], [/ụ/g, 'u\u0323'], [/\u0323(?=\u0303?[ṣẓ]|\u0303?ʦ\u0323)(?<=[aeiou]\u0323)/gu, ''],
	[/([aeiou])\u0303?([aeiou])\u0323\u0303/gu, '$1\u0303ṛ$2'], [/([aeiou]\u0303?)([aeiou])\u0323/gu, '$1ṛ$2'], [/([aeiou])\u0323(\u0303?)/gu, '$1$2ṛ'],
	[/^([^aeiouãẽĩõũ\u0303]+)ṛ([aeiouãẽĩõũ]\u0303?)ṛ?/u, '$1$2ṛ'], [/(?<=[aeiouãẽĩõũ]\u0303?ṛ[aeiouãẽĩõũ]\u0303?)ṛ/gu, ''], [/ḷ/g, 'l'], [/([kgtdpb])r[hʰ]/gu, '$1ʰr'], [/([kgcjṭḍtdpbʦ]\u0323?)h/gu, '$1ʰ'], [/(?<=[rlmn])ʰ/gu, 'h'], [/q/g, 'k'], [/ʣ/g, 'z'], [/([aeiou])\1/g, '$1'],
	[/n(?=[kg])/g, 'ŋ'], [/n(?=[cjź])/g, 'ñ'], [/n(?=[ṭḍ])/g, 'ṇ'], [/ṇ(?![ṭḍ])/gu, 'n'], [/(?<=[^aeiouãẽĩõũ\u0303-])y(?=[aeiouãẽĩõũ])/gu, 'i'], [/(?<=[ae])[uo]$|(?<=[io])u$/u, 'v'], [/ʰ$/, '']
];
const kalasha = (id: string, name: string, dialect: LanguageInfo['dialect']): LanguageInfo => ({
	id, name, dialect, make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=.)[ie]?k$/, noun: 'ikka', alike: true, quantity: false, level: { passive: /(?!)/, cause: /(?!)/, aya: /(?<=.)ek$/ }, oblique: [['āmi', '1st person in -āmi'], ['ayāmi', '1st person in -ayāmi'], ['akka', '-akka-'], ['ikka', '-ikka-'], ['iyakka', '-iyakka-'], ['alakka', '-alakka-'], ['assa', 'genitive in -assa']], letters: KALASHA })
});

/** Dameli: ɔ is ā as Morgenstierne heard it, r̆ and ɻ are ṛ; Perder puts a hyphen before the endings of the texts. */
const DAMELI: [RegExp, string, RegExp?][] = [
	[/ʦ̣/g, 'c', /hindukush/], [/ʣ̣/g, 'j', /hindukush/], [/(?<=[aeiouāīūēōɔɛæəʌ].*)-\S*$/u, '', /perder/], [/(?<=[aeiouāīūēōɔɛæəʌ].*[^aeiouāīūēō\u0301])i?(?:n(?:uma?|un|ap|aba)|tʰ(?:iba|ima?|in|is|iyo|oba|op|ui|uma?|un|ā|en|ē)|san)$|(?<=[aeiouāīūēōɔɛæəʌ].*[^aeiouāīūēō])(?:āl|[oó]ba|[oó]\u0301?p|[uú]i|[uú]ma|iba|ima|iyo)$/u, '', /perder/], [/[-.ˈ'’ʸʷᵘᵃⁱᵒᵉ\u0308\u0300\u030C]/gu, ''],
	[/ụ\u0304?ī/gu, 'uṛi'], [/(?<=[aeiouɔɛæəʌāīūēō])\u0323/gu, ''], [/ạ/g, 'a'], [/ẹ/g, 'e'], [/ị/g, 'i'], [/ọ/g, 'o'], [/ụ/g, 'u'], [/[âấɔ]/g, 'ā'], [/[ʌəæǎǽ]/g, 'a'], [/ǣ/g, 'ā'], [/[ɛεě]/g, 'e'], [/ê/g, 'e'], [/[îǐ]/g, 'i'], [/[ôǒ]/g, 'o'], [/[ûǔ]/g, 'u'], [/[\u0302]/gu, ''], [/(?<!a)\u0304/gu, ''], [/āa|aā|āā/g, 'ā'],
	[/(?<=[aeiouā])y$/u, 'i'], [/(?<=[^aeiouāy\s])y(?=e)/gu, ''], [/r\u0306|ɻ/gu, 'ṛ'], [/([kgcjṭḍtdpbʦ]\u0323?)h/gu, '$1ʰ'], [/ʣ/g, 'z'], [/([kgcjṭḍtdpbmnlrsśṣ])\1/g, '$1'], [/n(?=[kg])/g, 'ŋ'], [/n(?=[cjź])/g, 'ñ'], [/n(?=[ṭḍ])/g, 'ṇ']
];

export const INDO_ARYAN: FamilyInfo = {
	id: 'indo-aryan',
	groups: {
		'Middle Indo-Aryan': ['Pa', 'Pk'],
		Central: ['H', 'OH', 'Aw', 'OAw', 'Brj'],
		Northwestern: ['P', 'OP', 'awan', 'L', 'srk', 'S', 'kcch', 'Khol'],
		Western: ['G', 'OG', 'OMarw', 'M', 'OM', 'Ko'],
		Pahari: ['Garh', 'Ku', 'N', 'jaun', 'kiuth', 'ktg', 'kc', 'bhal', 'bhad', 'WPah'],
		Eastern: ['Bhoj', 'Mth', 'Bi', 'B', 'MB', 'A', 'Or'],
		Dardic: ['K', 'Sh', 'Phal', 'Sv', 'Kalk', 'Mai', 'Kho', 'Kal', 'urt', 'Dm'],
		Pashai: [...PASHAI_DIALECTS.map(([id]) => id), 'Pas'],
		Insular: ['Si', 'Md']
	},
	from: 'Old Indo-Aryan',
	old: 'Indo-Aryan',
	same: ['Sk', 'BHSk'],
	spell: oldIndoAryan,
	omit: 'jambu-reconstruction',
	diphthongs: ['ai', 'au'],
	raised: true,
	keys: ['ʰ', 'ṭ', 'ḍ', 'ṇ', 'ñ', 'ŋ', 'ś', 'ṣ', 'ḣ', 'ṁ', 'r̩', 'ṛ', 'ā', 'ī', 'ū', 'ē', 'ō', 'ã'],
	example: 'hasta',
	how: [
		'Test words are all words that the dictionary marks as inherited from an Old Indo-Aryan word. Loans are left out, and so are the words whose old form Jambu worked out with these same laws.',
		'The dictionary gives a headword, but the word itself often continues it with a suffix: Hindi *gʰoṛā* goes back to *gʰōṭaka*, not to *gʰōṭa*. The ending of the attested word decides which one it is tested from, and each word says so.',
		'The laws run on a verb in the 3rd person singular, the form in which the dictionary gives the old one: *cálati* becomes Hindi *cale*. The modern dictionaries give the infinitive, *calnā*, from which that form follows. The infinitive stands beside it and goes back to a noun made from the verb, *calnā* to *calanaka* and Gujarati *calvũ* to *calitavyakam*. A verb counts as regular if one of the two comes out right, because the other often follows it by analogy: Hindi *pūcʰnā* has the long vowel of *pūcʰe*.',
		'Participles, gerunds and old infinitives are tested with their own endings, and where no rule can find the old form, as for Pali *katvā* from *kr̩tvā*, the data names it.',
		'The words of Old Hindi, Old Awadhi and Braj stand as the texts have them, in any case, person and tense. A noun is compared as it is in the nominative, and a verb in the 3rd person singular.',
		'Dictionaries give a Sinhala noun with an ending that came in later, *gama* ‘village’, and the laws lead to the word without it, *gam*. All verbs of Sinhala and Dhivehi have taken over the endings of those in *-ati*, so only the stem shows the old verb. One in *-enavā* or *-enī* goes back to the old passive.',
		'Palula, Dameli and most dialects of Pashai are cited with a verb in the 3rd or the 1st person, and it is tested as it stands. Kalasha has infinitives in *-ik* and in *-ek*. The first are tested as verbs in *-ati*, the second as verbs in *-ayati*. Pashai is a group of dialects that are as far apart as languages. The seven with the most words are tested each by itself, and together the words of all others and those whose dialect the sources do not say.',
		'A word that does not come out right from the headword of the dictionary is also tried from the Pali and Prakrit words of the same entry: Hindi *pāhan* ‘stone’ is regular from Prakrit *pāhaṇa* beside *pāṣāṇá*. Where several languages have words that the headword does not give, and one other form gives them, that form is tried as well: *viggaṭatē* beside *vigʰaṭatē* for Hindi *bigaṛnā*, Punjabi *vigaṛnā* and Nepali *bigranu*. The page of the old word shows these words in a table of their own. They stay exceptions, because the other form is irregular itself.',
		'Sounds that the spelling leaves open are not compared: a *y* or *v* that only fills the gap between two vowels, the length of *i* and *u* in Kholosi, Gujarati, Nepali, Bhojpuri, Maithili, Middle and modern Bengali, Assamese, Odia, Shina, Khowar, Kalasha, Dameli, Indus Kohistani and Pashai, *ś* and *ṣ* beside *s* in Nepali, both kinds of Bengali and Odia, in the older languages a nasal consonant beside a nasal vowel before a stop, and in Punjabi, Old Punjabi, Lahnda and Saraiki *n* beside *ṇ* after a consonant and a double beside a single consonant before another one. The dictionary of Saraiki writes most double consonants as single ones, so they are read alike there.',
		'Some sources write a language by its letters and others by its sounds, and all of them are read in one way: Assamese with *s*, *z* and *x* also where a source has *c*, *j* and *ś*, and Lahnda with plain stops, *b* for a *ɓ* that is spoken with the breath drawn in.'
	],
	languages: [
		{ id: 'Pa', name: 'Pali', make: (id, name, fam) => new MiddleIndoAryan(id, name, fam) },
		{ id: 'Pk', name: 'Prakrit', make: (id, name, fam) => new MiddleIndoAryan(id, name, fam) },
		// `skip`: surveys of a sister language that stand under the big one in the dictionary, such as
		// Kannauji under Hindi or Bajjika under Maithili, and two that write Bengali as it sounds
		{ id: 'H', name: 'Hindi-Urdu', skip: ['kannauji'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /nā$/, noun: 'anaka' }) },
		{ id: 'OH', name: 'Old Hindi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, TEXT) },
		{ id: 'Aw', name: 'Awadhi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=[āeo])[ie]?b$|ab$/, noun: 'itavya', letters: [[/[ᵃⁱᵘ]/g, ''], [/r̩/g, 'ri']] }) },
		{ id: 'OAw', name: 'Old Awadhi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, TEXT) },
		{ id: 'Brj', name: 'Braj', skip: ['bundeli'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, TEXT) },
		{ id: 'P', name: 'Punjabi', skip: ['bagri'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[aᵃ]?[ṇn]ā$/, noun: 'anaka', either: true, letters: [[/(?<=ā)iā/g, 'yā'], [/ᵃ/g, '']] }) },
		{ id: 'OP', name: 'Old Punjabi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /i$/, either: true, letters: [[/ü/g, 'u'], [/ï/g, 'i'], [/M/g, 'ṁ'], [/ṁ(?![kgcjṭḍtdpb])/gu, '\u0303']] }) },
		{ id: 'awan', name: 'Hindko', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /v?[uaᵃ]?[ṇn]$|[ṇn]ā$/, noun: 'ana', alike: true, cases: true, either: true, doubles: false, letters: [[/[ᵃⁱᵘ]/g, ''], [/(?<=[aiu]\u0303?)[ɓᶑɠʄ]/gu, '$&$&'], [/ɓ/g, 'b'], [/ᶑ/g, 'ḍ'], [/ɠ/g, 'g'], [/ʄ/gu, 'j'], [/ɔ/g, 'au'], [/ɛ/g, 'ai'], [/[qx]/g, 'kʰ']] }) },
		{ id: 'L', name: 'Lahnda', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[aᵃ]?[ṇn]$/, noun: 'ana', alike: true, cases: true, either: true, letters: [[/[ᵃⁱᵘ]/g, ''], [/(?<=[aiu]\u0303?)[ɓᶑɠʄ]/gu, '$&$&'], [/ɓ/g, 'b'], [/ᶑ/g, 'ḍ'], [/ɠ/g, 'g'], [/ʄ|j̱/gu, 'j'], [/ɔ/g, 'au'], [/ɛ/g, 'ai']] }) },
		{ id: 'srk', name: 'Saraiki', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[aᵃ]?[ṇn]$/, noun: 'ana', alike: true, cases: true, either: true, doubles: false, letters: [[/[ᵃⁱᵘ]/g, ''], [/(?<=[aiu]\u0303?)[ɓᶑɠʄ]/gu, '$&$&'], [/ɓ/g, 'b'], [/ᶑ/g, 'ḍ'], [/ɠ/g, 'g'], [/ʄ|j̱/gu, 'j'], [/ɔ/g, 'au'], [/ɛ/g, 'ai']] }) },
		{ id: 'S', name: 'Sindhi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[ai]ṇu$/, noun: 'anaḣ', cases: true }) },
		{ id: 'kcch', name: 'Kutchi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[ai]?[ṇn]ū$/, noun: 'anakam', cause: /(?<=[aāiīuūeo]\u0303?[^aāiīuūeo\u0303]+)āy?$/u, cases: true, doubles: false, letters: [[/ɓ/g, 'b'], [/ɔ/g, 'au']] }) },
		{ id: 'Khol', name: 'Kholosi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /en$/, noun: 'ana', cases: true, quantity: false, letters: [[/đ/g, 'z']] }) },
		{ id: 'G', name: 'Gujarati', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=h)[eɛ]v[ũu]$|v[ũu]$/, noun: 'itavyakam', cases: true, quantity: false }) },
		{ id: 'OG', name: 'Old Gujarati', make: (id, name, fam) => new NewIndoAryan(id, name, fam, TEXT_WEST) },
		{ id: 'OMarw', name: 'Old Marwari', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { ...TEXT_WEST, letters: [...TEXT_WEST.letters!, [/ṛ/g, 'ḍ']] }) },
		{ id: 'M', name: 'Marathi', skip: ['bundeli'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /i?ṇ(ẽ|e)$/, noun: 'anakam', cases: true }) },
		{ id: 'OM', name: 'Old Marathi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[ai]?ṇ(ẽ|e)$/, noun: 'anakam', cases: true, nasals: true, letters: [[/ṁ(?![kgcjṭḍtdpb])/gu, '\u0303']] }) },
		{ id: 'Ko', name: 'Konkani', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /tā$|ūṁk$|ũk$/, noun: 'antaka', cases: true, letters: [[/[ᵃⁱᵘª]/g, ''], [/ə/g, 'a'], [/ʦ/g, 'c'], [/[ʣz]/g, 'j'], [/ɔ/g, 'o'], [/ɛ/g, 'e']] }) },
		{ id: 'Garh', name: 'Garhwali', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /a?[ṇn]ũ?u?$/, noun: 'anakam', cases: true, letters: [[/[ᵃⁱᵘ]/g, ''], [/u\u0307/g, 'ū'], [/ɔ\u030c?/gu, 'au'], [/ɛ/g, 'ai']] }) },
		{ id: 'Ku', name: 'Kumaoni', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /a?ṇo$|aṇ$/, noun: 'anakaḣ', cause: /(?<=[aāiīuūeo]\u0303?[^aāiīuūeo\u0303]+)(?:au|ū|o)$/u, cases: true, letters: [[/[ᵃⁱᵘ]|ə$/gu, ''], [/ʦ/g, 'c'], [/ʣ/g, 'j'], [/[ʌə]/g, 'a'], [/ɔ[\u030c\u0304]*/gu, 'au'], [/ɛ\u0304?/gu, 'ai'], [/ãṛ̃/g, 'aṇ'], [/ĩṛ̃/g, 'iṇ'], [/ũṛ̃/g, 'uṇ'], [/\u0303?ṛ̃/gu, 'ṇ'], [/i$/, 'ī'], [/u$/, 'ū']] }) },
		{ id: 'N', name: 'Nepali', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /a?nu$/, noun: 'anakaḣ', cases: true, quantity: false, letters: [[/[śṣ]/g, 's']] }) },
		{ id: 'jaun', name: 'Jaunsari', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[ṇn][õo]$/, noun: 'anakam', cases: true, flat: /john2008/, letters: [[/a$/, 'ā', /john2008/], [/i$/, 'ī', /john2008/], [/u$/, 'ū', /john2008/], [/[ᵃⁱᵘ\u0306\u0307]/gu, ''], [/ə/g, 'a'], [/ç/g, 'ś'], [/ɸ/g, 'pʰ'], [/ʦ/g, 'c'], [/ʣ/g, 'j'], [/ɔ/g, 'o'], [/ɛ/g, 'e']] }) },
		{ id: 'kiuth', name: 'Kiunthali', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /a?[ṇn][uū]$/, noun: 'anakam', cases: true, letters: [[/i$/, 'ī'], [/u$/, 'ū'], [/f/g, 'pʰ'], [/ɔ/g, 'au'], [/ɛ/g, 'ai']] }) },
		{ id: 'ktg', name: 'Kotgarhi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[ṇn]õ$/, noun: 'anakam', cause: /[aɛ]u$/u, caused: 'a', schwa: 'ə', cases: true, letters: SIMLA }) },
		{ id: 'kc', name: 'Kochi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[ui]?[ṇn][õo]$/, noun: 'anakam', cause: /[aɛ]u?$/u, caused: 'a', schwa: 'ə', cases: true, letters: SIMLA }) },
		{ id: 'bhal', name: 'Bhalesi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[ṇn][ūu]$/, noun: 'anakam', cases: true, doubles: false, letters: [[/i$/, 'ī'], [/u$/, 'ū'], [/[ᵃⁱᵘ\u0306\u0307\u0361\u035c]/gu, ''], [/tl(?=[aãāeẽēiĩīoõuũū])/gu, 'ṭḷ'], [/dl(?=[aãāeẽēiĩīoõuũū])/gu, 'ḍḷ'], [/[ʌə]/g, 'a'], [/ε/g, 'ɛ'], [/ʦ/g, 'c'], [/ʣ/g, 'j'], [/ɔ/g, 'o'], [/ɛ/g, 'e']] }) },
		{ id: 'bhad', name: 'Bhadrawahi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[ṇn][ūu]$|[ao]?ṇ$/, noun: 'anakam', alike: true, cases: true, doubles: false, letters: [[/i$/, 'ī'], [/u$/, 'ū'], [/[ᵃⁱᵘ\u0306\u0307\u0361\u035c]/gu, ''], [/tl(?=[aãāeẽēiĩīoõuũū])/gu, 'ṭḷ'], [/dl(?=[aãāeẽēiĩīoõuũū])/gu, 'ḍḷ'], [/[ʌə]/g, 'a'], [/ε/g, 'ɛ'], [/ʦ/g, 'c'], [/ʣ/g, 'j'], [/ɔ/g, 'o'], [/ɛ/g, 'e']] }) },
		{ id: 'WPah', name: 'West Pahari (unspecified)', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /[ṇn](?:[õou]|ũ)$/, noun: 'anakam', cases: true, letters: [[/[ᵃⁱᵘ\u0306\u0307]/gu, ''], [/ɪ/g, 'i'], [/ʊ/g, 'u'], [/ə/g, 'a'], [/f/g, 'pʰ'], [/ʦ/g, 'c'], [/ʣ/g, 'j'], [/ɔ/g, 'a'], [/ɛ/g, 'e']] }) },
		{ id: 'Bhoj', name: 'Bhojpuri', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=[āeo])il$|a[lb]$/, quantity: false, letters: [[/[ᵃⁱᵘ]/g, ''], [/ɛ/g, 'ai'], [/ɔ/g, 'au']] }) },
		{ id: 'Mth', name: 'Maithili', skip: ['regmi2014bajjika'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=[āeo])eb$|ab$/, noun: 'itavya', quantity: false, letters: [[/[ᵃⁱᵘ]/g, '']] }) },
		{ id: 'Bi', name: 'Bihari', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=[āeo])eb$|ab$/, noun: 'itavya', letters: [[/[ᵃⁱᵘ]/g, ''], [/ɛ/g, 'e'], [/ɔ/g, 'o']] }) },
		{ id: 'B', name: 'Bengali', skip: ['kim-kim-sangma-ahmad2011tripura', 'kim-kim-sangma2012garo'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=ā)n[ao]$|(?<=[aāeiou])[ov]ā$|ā$/, noun: 'aka', causal: 'āpana', last: /(?<=ān)[ao]$/, alike: true, quantity: false, worn: { e: ['iā', 'ā'], o: ['uā', 'ā'] }, letters: [[/[śṣ]/g, 's'], [/ṇ/g, 'n'], [/(?<=[aāeiu]\u0303?)o(?=[aāei])/gu, 'v']] }) },
		{ id: 'MB', name: 'Middle Bengali', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<!ā)a$|(?<=[āeo])$/, alike: true, quantity: false, nasals: true, worn: { e: ['iā', 'ā'], o: ['uā', 'ā'] }, letters: [[/ĭ/g, 'i'], [/ŭ/g, 'u'], [/\u0306/g, ''], [/[śṣ]/g, 's'], [/ṇ(?![ṭḍ])/g, 'n'], [/^y(?=\S)/g, 'j']] }) },
		{ id: 'A', name: 'Assamese', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /ib[aā]$/, noun: 'itavya', last: /(?<=ib)a$/, stem: true, quantity: false, letters: [[/cʰ?/g, 's'], [/jʰ?/g, 'z'], [/[śṣ]/g, 'x'], [/ṛʰ?/g, 'r'], [/ṇ/g, 'n'], [/ɔ/g, 'a']] }) },
		{ id: 'Or', name: 'Odia', skip: ['beine2017bhatri'], make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /ibā$/, noun: 'itavyaka', quantity: false, letters: [[/[śṣ]/g, 's']] }) },
		{ id: 'K', name: 'Kashmiri', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /un$/, noun: 'anaḣ', cases: true, oblique: [['asya', 'dative in -asya'], ['akasya', 'dative in -kasya'], ['āyai', 'dative in -āyai'], ['ī', 'feminine in -ī'], ['inī', 'feminine in -inī'], ['ē', 'locative in -ē'], ['ika', '-ika-']], mid: true, raised: true, letters: [[/\u0306/g, ''], [/[ᵋᵊᵒᵉᶺ]/gu, 'ᵃ'], [/ɨ/g, 'ü'], [/ʣ/g, 'z']] }) },
		{ id: 'Sh', name: 'Shina', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=.)y?o(?:iki|k|n|no|eno)$/, alike: true, quantity: false, nasals: true, level: { passive: /ijo(?:iki|k|n|no|eno)$/, cause: /(?!)/ }, oblique: [['illaka', 'participle in -illa-ka-']], letters: SHINA }) },
		{ id: 'Phal', name: 'Palula', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=.)[uū]m$/, third: true, accent: true, flat: /decker/, oblique: [['ikā\u0301', '-ikā\u0301-'], ['illaka', 'participle in -illa-ka-'], ['illikā', 'participle in -illi-kā-'], ['ittaka', 'participle in -itta-ka-'], ['ittikā', 'participle in -itti-kā-'], ['ayittaka', 'participle in -ayitta-ka-'], ['ayittikā', 'participle in -ayitti-kā-']], marks: [[/[íǐ]$/u, 'ī']], letters: PALULA }) },
		{ id: 'Sv', name: 'Sauji', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?!)/, accent: true, flat: /decker/, oblique: [['illaka', 'participle in -illa-ka-'], ['illikā', 'participle in -illi-kā-']], letters: [[/ʦ̣/g, 'c', /hindukush/], [/ʣ̣/g, 'j', /hindukush/], [/(?<=\S)-(?=\S)/g, ''], ...PALULA] }) },
		{ id: 'Kalk', name: 'Kalkoti', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=.)[uū]n$/, accent: true, flat: /decker/, oblique: [['illaka', 'participle in -illa-ka-']], letters: [[/ʦ̣/g, 'c', /hindukush/], [/ʣ̣/g, 'j', /hindukush/], [/ǣ|ɛ̄/g, 'e'], [/[æɛə]/g, 'a'], [/(?<=\S)-(?=\S)/g, ''], ...PALULA] }) },
		{ id: 'Mai', name: 'Indus Kohistani', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=.)ãv$/, noun: 'ana', alike: true, level: { passive: /(?!)/, cause: /(?!)/ }, quantity: false, oblique: [['ikā\u0301', '-ikā\u0301-'], ['akī', '-akī-'], ['akī\u0301', '-akī\u0301-']], marks: [[/ī(\u0303?)[\u0302\u030C](\u0303?)$/u, 'i$1$2y']], letters: KOHISTANI }) },
		{ id: 'Kho', name: 'Khowar', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=.)i?k$/, noun: 'ikka', alike: true, quantity: false, level: { passive: /(?!)/, cause: /(?<=.)ei?k$/, kept: true }, letters: KHOWAR }) },
		{ id: 'Dm', name: 'Dameli', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=.)[ie]m$/, third: true, quantity: false, nasals: true, flat: /decker/, letters: DAMELI }) },
		kalasha('urt', 'Kalasha: Urtsun', { of: 'Kal', codes: ['urt', 'SSNP-chitral-URK'] }),
		kalasha('Kal', 'Kalasha: Bumburet, Rambur and Birir', { of: 'Kal', codes: ['urt', 'SSNP-chitral-URK'], others: true }),
		...PASHAI_DIALECTS.map(([id, name, more = []]) => pashai(id, `Pashai: ${name}`, { of: 'Pas', codes: [id, ...more] }, id === 'deg' ? { verb: /(?<=.)[ie]k$/, third: false, noun: 'ikka', alike: true, level: { passive: /(?!)/, cause: /(?!)/ } } : {})),
		pashai('Pas', 'Pashai: other dialects', { of: 'Pas', codes: PASHAI_DIALECTS.flatMap(([id, , more = []]) => [id, ...more]), others: true }),
		{ id: 'Si', name: 'Sinhala', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=[aāiīuūeēoōæǣ][^aāiīuūeēoōæǣ]+)[aieāēōǣæ]?navā$|navā$/, noun: 'ana', last: /avā$/, mid: true, level: { passive: /enavā$/, cause: /(?<=[aāiīuūeēoōæǣ].*[^aāiīuūeēoōæǣ])a?v(?=[aieāēōǣæ]?navā$)|(?<=([^aāiīuūeēoōæǣ]))\1(?=a?navā$)/ }, bare: [/[aā]$/, /(?:y|v)[aā]$/, /a[yv][aā]$/, /(?<=[eēoō])[yv]$/, /(?<=([^aāiīuūeēoōæǣ]))\1[aā]$/, /(?<=[iī](?:[ṭḍṇrḷdgb]|ⁿ[gdḍ]|ᵐb))i$|(?<=[uū](?:[ṭḍṇrḷdgb]|ⁿ[gdḍ]|ᵐb))u$/], letters: [[/(?<=\S)-(?=\S)/g, ''], [/\u0306/g, '']] }) },
		{ id: 'Md', name: 'Dhivehi', make: (id, name, fam) => new NewIndoAryan(id, name, fam, { verb: /(?<=n)n[aā]n[iī]?$|(?<=[aāeēiīoōuū].*)(?:[aāeē]n[iī]?|un)$|(?<=^[^aāeēiīoōuū]+[aāeēiīoōuū])n[iī]?$/, noun: 'ana', alike: true, mid: true, level: { passive: /(?<=[aāeēiīoōuū].*)[eē]n[iī]?$/, cause: /(?<=[aāeēiīoōuū].*)uv?(?=[aāeē]n[iī]?$)|(?<=([^aāeēiīoōuūn]))\1(?=[aāeē]n[iī]?$)/ }, letters: [[/(?<=\S)-(?=\S)/g, ''], [/r\u0306/g, 'ṣ'], [/\u030a/g, ''], [/(?<=[aou])t$/, 'i'], [/m$/, 'n']] }) }
	]
};
export const FAMILIES = [INDO_ARYAN, INDO_IRANIAN, DRAVIDIAN, MUNDA, ...MUNDA_PAIRS, BURUSHASKI, BODO_GARO];
