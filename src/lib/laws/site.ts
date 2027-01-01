// The sound laws on the site: where the files of each family are, and what the page of a word needs.

import { base } from '$app/paths';
import { getEntryReflexes, getLemma } from '../query';
import { plainText, referenceLabel } from '../render';
import type { Lemma } from '../types';
import { inBrowser, patch } from './changes';
import { family } from './classes';
import { packedFile, textFile } from '../pageFiles';
import { columnsOf, type Column } from './derive';
import { fromFiles, type Files, type FileSource } from './files';
import { Lab } from './lab';
import { newWord, type Head, type Word } from './language';
import { lawsOf, parseFile, type Family, type LawFile } from './laws';
import { Inventory } from './segments';
import { FAMILIES, type FamilyInfo } from './source';
import { headOf, languageOf, merge, wordOf, type Entry } from './testWords';

/** The current folder of each family and its languages that have laws, from static/laws/index.json by way of vite.config.ts; null while developing. */
type Index = Record<string, { folder: string; languages: string[] }>;
declare const __JAMBU_LAWS__: Index | null;
let index: Promise<Index> | undefined;

const folder = async (family: string): Promise<string> => {
	index ??= __JAMBU_LAWS__ ? Promise.resolve(__JAMBU_LAWS__) : fetch(`${base}/laws/index.json`, { cache: 'no-cache' }).then((r) => r.json());
	return `laws/${(await index)[family].folder}`;
};
const filesOf = (family: string): Files => ({
	laws: async () => textFile(`${await folder(family)}/laws.txt`),
	rows: async (name) => packedFile(`${await folder(family)}/${name}.bin`)
});

const withLaws = (family: FamilyInfo): FamilyInfo[] => {
	if (!__JAMBU_LAWS__) return [family];
	const languages = family.languages.filter(({ id }) => __JAMBU_LAWS__[family.id]?.languages.includes(id));
	return languages.length ? [{ ...family, languages }] : [];
};
export const sources = FAMILIES.flatMap(withLaws).map((f) => fromFiles(f, filesOf(f.id), inBrowser(f.id), (head) => `${base}/entries/${head}`));

/** The address of the page of sound laws, at a language or at one of its laws. */
export const lawHref = (lang: string, law = '') => `${base}/laws?lang=${lang}${law ? '&law=' + law : ''}`;

const entryOf = (l: Lemma): Entry => ({
	id: l.id, word: l.word ?? '', gloss: plainText(l.gloss ?? ''), notes: plainText(l.notes ?? ''), tags: l.tags ?? '',
	sources: (l.references ?? []).filter((r) => r.id !== 'CDIAL').map((r) => ({ id: r.id, name: referenceLabel(r) }))
});

export type Derivation = {
	cols: Column[];
	head: Head;
	fam: Family;
	file: LawFile;
	/** the language of the old word, and the one that the laws begin with, which is another if the word is the reconstruction of a branch */
	from: string;
	begin: string;
	/** the descendant that was asked for, or another source's entry for the same word */
	form: string;
	/** the languages that the laws lead to here */
	langs: { id: string; name: string }[];
	/** the reader has changed laws of this family */
	changed: boolean;
	/** one word stands for the old one in each language, because the others are mostly other spellings of it */
	once?: boolean;
};

/** What the laws make of a word in the dictionary: as an old word, and as a descendant of one. */
export async function derivationsOf(id: string): Promise<Derivation[]> {
	const lemma = await getLemma(id);
	if (!lemma) return [];
	const found = await Promise.all(sources.map(async (source) => {
		const old = [source.old, ...(source.branches ?? [])];
		if (old.includes(lemma.language_id)) return derivation(source, lemma);
		if (!source.languages.some((l) => languageOf(l) === lemma.language_id)) return null;
		const main = source.variants && lemma.relation === 'variant' ? lemma.origin_lemma : null;
		let from = main ? await getLemma(main.id) : lemma;
		do from = from?.relation === 'reflex' && from.origin_lemma ? await getLemma(from.origin_lemma.id) : null;
		while (from && source.through?.includes(from.language_id));
		return from && old.includes(from.language_id) ? derivation(source, from, lemma.id) : null;
	}));
	// where it came from before what became of it: agní has laws above and below it
	return found.filter((d): d is Derivation => !!d).sort((a, b) => +!a.form - +!b.form);
}

/** The words that an old word is inherited in, also by way of a language in between. */
async function descendants(id: string, { through = [], variants }: Pick<FileSource, 'through' | 'variants'>): Promise<Lemma[]> {
	const { langGroups } = await getEntryReflexes(id, variants);
	const words = langGroups.flatMap(([, lemmas]) => lemmas).filter((l) => l.relation === 'reflex' && !l.secondary);
	const more = await Promise.all(words.filter((l) => through.includes(l.language_id)).map((l) => descendants(l.id, { through, variants })));
	return [words, ...(variants ? words.map((l) => l.variants ?? []) : []), ...more].flat();
}

/** One old word in every language of its family; null if it has no test words, or if the one asked for is none. */
async function derivation(source: FileSource, old: Lemma, form = ''): Promise<Derivation | null> {
	const head = source.read ? (await source.heads()).find((h) => h.id === old.id) : headOf(entryOf(old), source.spell);
	if (!head) return null;
	const [lemmas, text, given, saved, olds] = await Promise.all([descendants(old.id, source), source.laws(), source.given(), source.saved(), source.olds()]);
	const fam = family(new Inventory(source));
	const file = patch(parseFile(text, fam), saved.laws, fam);
	const cols: Column[] = [];
	const langs: Derivation['langs'] = [];
	let asked = '';
	for (const info of source.languages) {
		if (!file.langs[info.id]) continue;
		const { id, name } = info, language = info.make(id, name, fam);
		const all = lemmas.filter((l) => l.language_id === languageOf(info)).map((l) => wordOf(entryOf(l), head, language, info)).filter((w): w is Word => !!w);
		for (const w of all) w.given = saved.notes[w.id] ?? given.get(w.id);
		const mine = all.find((w) => w.id === form);
		for (const w of all) w.old = olds.get(w.id);
		const words = merge(all);
		if (!words.length) continue;
		if (mine) asked = words.find((w) => newWord(w) === newWord(mine))!.id;
		cols.push(...columnsOf(new Lab(language, lawsOf(file, id)), words));
		langs.push({ id, name });
	}
	if (!cols.length || (form && !asked)) return null;
	return { cols, head, fam, file, from: head.from ?? source.from, begin: source.from, form: asked, langs, changed: saved.laws.length > 0, once: source.once };
}
