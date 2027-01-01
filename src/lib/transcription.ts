/**
 * transcription.ts — the letters that Jambu writes, with the IPA symbols of their sounds, and how the
 * sources write them. The letters follow the rules in the README of the data repository ("House
 * transcription policy"). How the sources write them is counted in the tables that turn their spelling
 * into Jambu's, by scripts/build_transcription_chart.py.
 */

export interface Letter {
	letter: string;
	/** the sounds that it stands for */
	ipa: string[];
}
export interface LetterRow {
	name: string;
	/** one for each column */
	cells: Letter[][];
}

/** Each line is a row: its name and its cells. A cell lists its letters, each with their IPA symbols. */
const table = (text: string): LetterRow[] =>
	text
		.trim()
		.split('\n')
		.map((line) => {
			const [name, ...cells] = line.split('|').map((cell) => cell.trim());
			const letterOf = (one: string): Letter => {
				const [letter, ...ipa] = one.trim().split(' ');
				return { letter, ipa };
			};
			return { name, cells: cells.map((cell) => (cell ? cell.split(',').map(letterOf) : [])) };
		});

/** What is written above the columns, what one letter in them is called, and how wide they are. */
export const CONSONANT_COLUMNS: { title: string; name: string; width: number }[] = [
	{ title: 'voiceless', name: 'voiceless stop', width: 57 },
	{ title: 'aspirated', name: 'aspirated stop', width: 58 },
	{ title: 'voiced', name: 'voiced stop', width: 54 },
	{ title: 'breathy', name: 'breathy voiced stop', width: 55 },
	{ title: 'implosive', name: 'implosive', width: 60 },
	{ title: '', name: 'nasal', width: 50 },
	{ title: 'voiceless', name: 'voiceless fricative', width: 66 },
	{ title: 'voiced', name: 'voiced fricative', width: 66 },
	{ title: '', name: 'lateral', width: 62 },
	{ title: '', name: 'trill or flap', width: 66 },
	{ title: '', name: 'glide', width: 48 }
];
/** What is written above these in turn, each over so many columns. */
export const CONSONANT_GROUPS: [title: string, columns: number][] = [['Stops and affricates', 5], ['Nasals', 1], ['Fricatives', 2], ['Laterals', 1], ['Rhotics', 1], ['Glides', 1]]; // prettier-ignore
export const CONSONANTS = table(`
Labial               | p p    | pʰ pʰ      | b b    | bʰ bʱ   | ɓ ɓ | m m   | f f, ɸ ɸ   | β β        |               |               | v ʋ w
Dental               | t t t̪  | tʰ tʰ      | d d d̪  | dʰ dʱ   | ɗ ɗ | n n n̪ | s s, θ θ   | z z, ð ð   | l l, ɬ ɬ      | r r ɾ ɹ       |
Dental affricate     | ʦ ts   | ʦʰ tsʰ     | ʣ dz   | ʣʰ dzʱ  |     |       |            |            |               |               |
Alveolar             | ṯ t    |            | ḏ d    |         |     | ṉ n   |            |            |               | ṟ r           |
Retroflex            | ṭ ʈ    | ṭʰ ʈʰ      | ḍ ɖ    | ḍʰ ɖʱ   | ᶑ ᶑ | ṇ ɳ   | ṣ ʂ        | ẓ ʐ        | ḷ ɭ           | ṛ ɽ, ṛʰ ɽʱ    | ṛ̆ ɻ
Retroflex affricate  | ʦ̣ ʈʂ   | ʦ̣ʰ ʈʂʰ     | ʣ̣ ɖʐ   | ʣ̣ʰ ɖʐʱ  |     |       |            |            |               |               |
Palatal              | c tʃ tɕ | cʰ tʃʰ tɕʰ | j dʒ dʑ | jʰ dʒʱ | ʄ ʄ | ñ ɲ  | ś ʃ ɕ, ç ç | ź ʒ ʑ      | ʎ ʎ           |               | y j
Velar                | k k    | kʰ kʰ      | g ɡ    | gʰ ɡʱ   | ɠ ɠ | ŋ ŋ   | x x        | ɣ ɣ        |               |               | ɰ ɰ
Uvular               | q q    |            | ɢ ɢ    |         |     |       | χ χ        |            |               |               |
Pharyngeal           |        |            |        |         |     |       | ħ ħ        | ʕ ʕ        |               |               |
Glottal              | ʔ ʔ    |            |        |         |     |       | h h ɦ      |            |               |               |
`);

export const VOWEL_COLUMNS = ['Front', 'Central', 'Back'];
export const VOWELS = table(`
High     | i i ɪ, ī iː, ü y | ɨ ɨ, ɨ̄ ɨː, ʉ ʉ | u u ʊ, ū uː, ɯ ɯ
Mid      | e e, ē eː, ø ø   | ə ə, ə̄ əː, ɘ ɘ | o o, ō oː, ɤ ɤ
Open-mid | ɛ ɛ, ɛ̄ ɛː, œ œ   |                | ɔ ɔ, ɔ̄ ɔː
Low      | æ æ, ǣ æː        | a ʌ ə ɐ, ā aː ɑː |
`);

/** Signs at a letter, each with a key, by which the map finds the words with it. */
export const MARKS: { key: string; sign: string; name: string }[] = [
	{ key: 'nasal', sign: 'ã', name: 'nasal vowels' },
	{ key: 'short', sign: 'ĕ', name: 'very short vowels' },
	{ key: 'accent', sign: 'á à ǎ', name: 'accents and tones' },
	{ key: 'small', sign: 'aⁱ tᵘ', name: 'vowels hardly heard' },
	{ key: 'syllabic', sign: 'r̩ l̩', name: 'r and l as vowels' },
	{ key: 'anusvara', sign: 'ṁ', name: 'anusvāra' },
	{ key: 'visarga', sign: 'ḣ', name: 'visarga' },
	{ key: 'long', sign: 'kk', name: 'long consonants' },
	{ key: 'prenasal', sign: 'ⁿg ᵐb', name: 'short nasals before a stop' },
	{ key: 'rounded', sign: 'kʷ', name: 'rounded consonants' },
	{ key: 'palatalised', sign: 'kʸ', name: 'palatalised consonants' }
];

/** What one has to know about some of the letters and signs. */
export const NOTES: Record<string, string> = {
	a: 'The short central vowel, however a source writes it: ʌ, ɐ, and ə too where the language has no other short a.',
	ə: 'Only where it is another vowel than a.',
	v: 'The w of the sources too.',
	y: 'IPA j. The letter j is the affricate dʒ.',
	ẓ: 'In Proto-Dravidian words it is the sound of Tamil ழ, which the words of Tamil, Malayalam and Kannada have as ṛ̆.',
	'ṛ̆': 'Tamil and Malayalam ழ, the last sound in the name of Tamil.',
	accent: 'As the source marks them.',
	small: 'Most of them stand at the end of a word.',
	anusvara: 'A nasal that the spelling leaves open: m, n or a nasal vowel.',
	visarga: 'In Arabic words it is ح.'
};

/** What the sound of a letter is called: ‘retroflex nasal’, ‘long low central vowel’. */
export function soundName(letter: string): string {
	for (const { name, cells } of CONSONANTS) {
		const column = cells.findIndex((letters) => letters.some((one) => one.letter === letter));
		if (column < 0) continue;
		const sound = CONSONANT_COLUMNS[column].name;
		const affricate = column < 4 && /affricate|Palatal/.test(name);
		return `${name.replace(' affricate', '').toLowerCase()} ${affricate ? sound.replace('stop', 'affricate') : sound}`;
	}
	for (const { name, cells } of VOWELS) {
		const column = cells.findIndex((letters) => letters.some((one) => one.letter === letter));
		if (column >= 0) return `${/\u0304/.test(letter.normalize('NFD')) ? 'long ' : ''}${name.toLowerCase()} ${VOWEL_COLUMNS[column].toLowerCase()} vowel`;
	}
	return MARKS.find(({ key }) => key === letter)?.name ?? '';
}

// ---- the letters of a word ----------------------------------------------------------

const known = new Set([...CONSONANTS, ...VOWELS].flatMap(({ cells }) => cells.flat().map(({ letter }) => letter.normalize('NFC'))));
const VOWEL = 'aeiouæœøɑɒɐʌɔəɛɜɘɵɤɨɯʉɪʊ';
const ONE_LETTER = /([\p{Ll}\p{Lo}])(\p{M}*)([ʰʷʸ]*)|[ᵃᵅᵉᵊᵋⁱᶤᶦᵒᵓᵘᶶᶷᶸ]/gu;
const LONG = new RegExp(`((?![${VOWEL}])[\\p{Ll}\\p{Lo}]\\p{M}*)\\1(?!\\p{M})`, 'u');
const ACCENT = /[\u0300\u0301\u0302\u030c]/;
const SYLLABIC = /\u0329/;
/** the signs that a vowel can have without being another letter */
const AT_VOWEL = /[\u0300-\u0303\u0306\u030c]/g;

/** The letters of a word and the keys of the signs in it, each once. */
export function lettersIn(word: string): Set<string> {
	const found = new Set<string>();
	const text = word.normalize('NFD');
	if (LONG.test(text)) found.add('long');
	if (/[ⁿᵐᵑᶮᶯ]/.test(text)) found.add('prenasal');
	for (const [, letter, marks, after] of text.matchAll(ONE_LETTER)) {
		if (!letter) found.add('small');
		else if (SYLLABIC.test(marks)) found.add('syllabic');
		else {
			const vowel = VOWEL.includes(letter);
			if (vowel && marks.includes('\u0303')) found.add('nasal');
			if (vowel && marks.includes('\u0306')) found.add('short');
			if (vowel && ACCENT.test(marks)) found.add('accent');
			if (after.includes('ʷ')) found.add('rounded');
			if (after.includes('ʸ')) found.add('palatalised');
			const one = (letter + (vowel ? marks.replace(AT_VOWEL, '') : marks)).normalize('NFC');
			if (one === 'ṁ') found.add('anusvara');
			else if (one === 'ḣ') found.add('visarga');
			else if (after.includes('ʰ') && known.has(`${one}ʰ`)) found.add(`${one}ʰ`);
			else if (known.has(one)) found.add(one);
		}
	}
	return found;
}

/** How often each letter stands in the words of each language. server/letters.ts counts it, and
 *  /transcription/letters.bin has it packed. */
export interface LetterCounts {
	/** those with enough words, and how many of them have letters */
	languages: [id: string, words: number][];
	/** By the letters and the keys of the signs: how many words have it in which languages, as places in
	 *  the list above, and a few of the words. */
	letters: Record<string, { counts: [language: number, words: number][]; examples: LetterExample[] }>;
}
export type LetterExample = [language: number, word: string, meaning: string];

// ---- how the sources write them ------------------------------------------------------

/** By the letters of Jambu: how many of the tables have each spelling for it, the most frequent first. */
export type Spellings = Record<string, Record<string, number>>;
/** What only one or two books do is left out of the lists. */
const SEVERAL = 3;
const all = (found: { tables: number }[]) => found.reduce((sum, { tables }) => sum + tables, 0);
const mostFirst = (a: { tables: number }, b: { tables: number }) => b.tables - a.tables;

/** The letters in the order of the tables, each with the spellings that stand for it. Those that no source
 *  writes in another way are left out. */
export const spellingsOf = (spellings: Spellings): { letter: string; written: [spelling: string, tables: number][] }[] =>
	[...CONSONANTS, ...VOWELS].flatMap(({ cells }) =>
		cells.flat().flatMap(({ letter }) => {
			const written = Object.entries(spellings[letter.normalize('NFC')] ?? {}).filter(([, tables]) => tables >= SEVERAL);
			return written.some(([spelling]) => spelling !== letter.normalize('NFC')) ? [{ letter, written }] : [];
		})
	);

/** What a spelling stands for, in how many tables. */
export interface Meant {
	letter: string;
	/** the letter of the tables above or the sign that the map can show for it */
	key: string;
	tables: number;
}
const signs = new Set(MARKS.map(({ key }) => key));
function keyOf(letter: string): string {
	if (known.has(letter)) return letter;
	const found = [...lettersIn(letter)];
	return found.find((key) => signs.has(key)) ?? found[0] ?? '';
}
export function meantBy(written: string, spellings: Spellings): Meant[] {
	const spelling = written.trim().normalize('NFC');
	if (!spelling) return [];
	const found = (typed: string) =>
		Object.entries(spellings)
			.flatMap(([letter, tables]): Meant[] => (tables[typed] ? [{ letter, key: keyOf(letter), tables: tables[typed] }] : []))
			.filter(({ key }) => key)
			.sort(mostFirst);
	const exact = found(spelling);
	return exact.length ? exact : found(spelling.toLowerCase());
}

/** Spellings that stand for different letters, each in several tables: what one book writes for a sound is
 *  something else in another. */
export function ambiguous(spellings: Spellings): { spelling: string; meant: Meant[] }[] {
	const found = new Map<string, Meant[]>();
	for (const [letter, written] of Object.entries(spellings))
		for (const [spelling, tables] of Object.entries(written)) {
			if (tables < SEVERAL || !/^\p{Ll}/u.test(spelling)) continue;
			(found.get(spelling) ?? found.set(spelling, []).get(spelling)!).push({ letter, key: keyOf(letter), tables });
		}
	return [...found]
		.filter(([, meant]) => meant.length > 1)
		.map(([spelling, meant]) => ({ spelling, meant: meant.sort(mostFirst) }))
		.sort((a, b) => all(b.meant.slice(1)) - all(a.meant.slice(1)));
}
