/**
 * branches.ts — the families of languages in the order of the map colours, and their branches in the
 * order in which lists show them. A branch is made of the clades of the data (clades.ts).
 */
import { startsWord } from './match.ts';

export interface Branch {
	name: string;
	clades: string[];
}
export interface Family {
	name: string;
	/** in lists; a family that is not divided has one branch of its own name */
	branches: Branch[];
	/** clades of its old languages, which stand apart from the living ones */
	old: string[];
}

const branch = (name: string, ...clades: string[]): Branch => ({ name, clades });

export const FAMILIES: Family[] = [
	{
		name: 'Indo-Aryan',
		branches: [
			branch('Dardic', 'Pashai', 'Chitrali', 'Shinaic', 'Kohistani', 'Kunar', 'Kashmiric'),
			branch('Pahari', 'W. Pahari', 'C. Pahari', 'E. Pahari'),
			branch('Hindi', 'W. Hindi', 'E. Hindi'),
			branch('Eastern Indo-Aryan', 'Bihari', 'Eastern', 'Halbic'),
			branch('Marathi and Konkani', 'Marathi-Konkani', 'Khandeshi'),
			branch('Gujarati, Rajasthani, Bhil', 'Gujaratic', 'Rajasthanic', 'Bhil'),
			branch('Sindhi, Lahnda, Punjabi', 'Sindhic', 'Lahndic', 'Punjabic'),
			branch('Romani and Domari', 'Migratory'),
			branch('Sinhala and Dhivehi', 'Insular')
		],
		old: ['OIA', 'MIA', 'Early NIA']
	},
	{
		name: 'Dravidian',
		branches: [
			branch('South Dravidian I', 'S. Dravidian I'),
			branch('South Dravidian II', 'S. Dravidian II'),
			branch('Central Dravidian', 'C. Dravidian'),
			branch('North Dravidian', 'N. Dravidian', 'Brahui')
		],
		old: ['Old Dravidian']
	},
	{ name: 'Munda and Nihali', branches: [branch('Munda and Nihali', 'Munda', 'Nihali')], old: [] },
	{
		name: 'Iranian',
		branches: [
			branch('Southwestern Iranian', 'SW Iranian'),
			branch('Northwestern Iranian', 'NW Iranian'),
			branch('Eastern Iranian', 'E. Iranian'),
			branch('Pamir languages', 'Pamir')
		],
		old: ['Old Iranian', 'Middle Iranian']
	},
	{ name: 'Burushaski', branches: [branch('Burushaski', 'Burushaski')], old: [] },
	{ name: 'Nuristani', branches: [branch('Nuristani', 'Nuristani')], old: [] },
	{ name: 'Other families', branches: [branch('Other families', 'Other')], old: [] }
];

export const BRANCHES: Branch[] = FAMILIES.flatMap((family) => family.branches);

const familyByClade = new Map(
	FAMILIES.flatMap((family, i) => [...family.old, ...family.branches.flatMap((b) => b.clades)].map((clade) => [clade, i]))
);
const branchByClade = new Map(BRANCHES.flatMap((b, i) => b.clades.map((clade) => [clade, i])));

/** Index in FAMILIES; what is not listed there is another family. */
export const familyOf = (clade: string): number => familyByClade.get(clade) ?? FAMILIES.length - 1;
/** Index in BRANCHES; -1 for a clade of old languages. */
export const branchOf = (clade: string): number => {
	const found = branchByClade.get(clade);
	return found ?? (familyByClade.has(clade) ? -1 : BRANCHES.length - 1);
};

/** Branch and family in one text, to search in. */
export const branchName = (clade: string): string => `${BRANCHES[branchOf(clade)]?.name ?? ''} ${FAMILIES[familyOf(clade)].name}`;

/** What else a language is called. */
const ALSO: Record<string, string> = { 'Indo-Aryan': 'Sanskrit' };
/** Two languages are known by the name of their family. Others that have such a name hold a few words of
 *  which no more is known: 15 stand under ‘Dardic’. There the name means the whole family or branch. */
const KNOWN_AS_ONE = ['Indo-Aryan', 'Burushaski'];
const GROUPS = new Set([...FAMILIES, ...BRANCHES].flatMap(({ name }) => (KNOWN_AS_ONE.includes(name) ? [] : [name.toLowerCase()])));

/** Which languages of a list a typed name means: those of exactly this name, or else all whose name,
 *  branch or family begins with it. */
export function namedLanguages<Language extends { name: string; clade: string }>(typed: string, languages: Language[]): Language[] {
	const wanted = typed.trim().toLowerCase();
	const exact = GROUPS.has(wanted) ? [] : languages.filter(({ name }) => [name, ALSO[name]].some((one) => one?.toLowerCase() === wanted));
	if (exact.length) return exact;
	const fits = startsWord(typed);
	return languages.filter(({ name, clade }) => fits(`${name} ${ALSO[name] ?? ''} ${branchName(clade)}`));
}
/** What to search all words for to get those of this language alone. */
export const languageAlone = ({ id, name }: { id: string; name: string }): string =>
	GROUPS.has(name.toLowerCase()) ? `${name} [${id}]` : name;

/** Clades with a short name in the data. */
const LONG: Record<string, string> = {
	OIA: 'Old Indo-Aryan',
	MIA: 'Middle Indo-Aryan',
	'Early NIA': 'Early New Indo-Aryan',
	'W. Pahari': 'Western Pahari',
	'C. Pahari': 'Central Pahari',
	'E. Pahari': 'Eastern Pahari',
	'W. Hindi': 'Western Hindi',
	'E. Hindi': 'Eastern Hindi',
	Eastern: 'Eastern Indo-Aryan',
	Insular: 'Insular Indo-Aryan',
	Migratory: 'Romani and Domari',
	'S. Dravidian I': 'South Dravidian I',
	'S. Dravidian II': 'South Dravidian II',
	'C. Dravidian': 'Central Dravidian',
	'N. Dravidian': 'North Dravidian',
	Brahui: 'North Dravidian',
	'Old Dravidian': 'Dravidian',
	'SW Iranian': 'Southwestern Iranian',
	'NW Iranian': 'Northwestern Iranian',
	'E. Iranian': 'Eastern Iranian',
	Pamir: 'Pamir languages'
};
/** What kind of language it is, in words: ‘Western Hindi, Indo-Aryan’. Nothing if its own name says
 *  the same, or if all that is known is that it belongs to another family. */
export function cladeTitle(clade: string, language = ''): string {
	const family = FAMILIES[familyByClade.get(clade) ?? -1];
	if (family === FAMILIES.at(-1)) return '';
	let title = LONG[clade] ?? clade;
	if (title === language) title = (family?.branches.length > 1 && BRANCHES[branchOf(clade)]?.name) || '';
	return !title || !family || family.branches.length < 2 || title.includes(family.name) ? title : `${title}, ${family.name}`;
}

/** The name of a clade among others. Two have the name of a larger group as their title. */
export const groupName = (clade: string): string => (['Brahui', 'Old Dravidian'].includes(clade) ? clade : (LONG[clade] ?? clade));

/** Colours of the nth group on a map: a pale one for the area and a dark one for the words. Only six
 *  can be told apart, so all the others are grey with black words. */
export const COLOURS = 6;
export const groupColours = (n: number): { fill: string; ink: string } =>
	n >= 0 && n < COLOURS ? { fill: `--a${n + 1}`, ink: `--t${n + 1}` } : { fill: '--a0', ink: '--ink' };
