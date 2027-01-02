// The sound laws on the site: where the files of each family are, and what the page of a word needs.

import { base } from '$app/paths';
import { isStem } from '../dbCodec';
import { plainText } from '../render';
import { wordEntry, wordFamily, type PageEntry, type PageLanguage, type PageWord } from '../wordPage';
import { inBrowser } from './changes';
import { family } from './classes';
import { compareLaws, type Two, type TwoLaws } from './compared';
import { packedFile, textFile } from '../pageFiles';
import { fromFiles, type Files, type FileSource } from './files';
import { LAW_INDEX, lawFolder } from './folder';
import { newWord } from './language';
import { parseFile } from './laws';
import { Inventory } from './segments';
import { FAMILIES, type FamilyInfo } from './source';
import { headOf, languageOf, merge, wordOf, type Entry } from './testWords';
import { Part, WordLab, type Gathered } from './wordLab.svelte';

const filesOf = (family: string): Files => ({
	laws: async () => textFile(`${await lawFolder(family)}/laws.txt`),
	rows: async (name) => packedFile(`${await lawFolder(family)}/${name}.bin`)
});

const withLaws = (family: FamilyInfo): FamilyInfo[] => {
	if (!LAW_INDEX) return [family];
	const there = LAW_INDEX[family.id]?.languages ?? [];
	const languages = family.languages.filter(({ id }) => there.includes(id));
	return languages.length ? [{ ...family, languages }] : [];
};
export const sources = FAMILIES.flatMap(withLaws).map((f) => fromFiles(f, filesOf(f.id), inBrowser(f.id), (head) => `${base}/entries/${head}`));

const oldOnes = ({ old, branches = [] }: FileSource) => [old, ...branches];
/** Do sound laws lead from the words of one language of the dictionary to those of another? */
const reaches = (from: string, to: string): boolean =>
	sources.some((source) => {
		const { through = [] } = source;
		return [...oldOnes(source), ...through].includes(from) && [...source.languages.map(languageOf), ...through].includes(to);
	});
/** Nobody has written the laws yet from one language to another that has words from it. Reconstructed languages are not missed, nor is Sanskrit beside Old Indo-Aryan. */
export const lawless = (from: PageLanguage, to: PageLanguage): boolean =>
	!reaches(from.id, to.id) && !/^Proto-/.test(to.name) && !sources.some(({ same }) => same?.includes(to.id));
/** The language of an inherited word, if it is such a one. */
export async function lawlessOf(id: string): Promise<PageLanguage | undefined> {
	const word = await wordEntry(id);
	const origin = word?.relation === 'reflex' && word.origin_lemma_id ? await wordEntry(word.origin_lemma_id) : null;
	return origin?.language && lawless(origin.language, word!.language!) ? word!.language : undefined;
}

/**
 * The laws of two languages of the dictionary side by side: by the old language from which both have inherited the
 * most of the same words, `among` those that are asked for. Null if no laws lead to both from the same one.
 * `none`: those of the two that no laws lead to yet.
 */
export async function lawsOfTwo(ids: Two<string>, among: (old: string) => boolean): Promise<{ compared: TwoLaws | null; none: string[] }> {
	const has = ({ languages }: FileSource, id: string) => languages.some((l) => languageOf(l) === id);
	const starts = (source: FileSource, id: string) => [...oldOnes(source), ...(source.same ?? [])].includes(id);
	const both = sources.filter((source) => ids.every((id) => has(source, id) || starts(source, id)));
	const found = (await Promise.all(both.map((source) => compareLaws(source, ids, among)))).filter((one) => one !== null);
	found.sort((a, b) => b.words - a.words);
	return { compared: found[0] ?? null, none: ids.filter((id) => !sources.some((source) => has(source, id) || starts(source, id))) };
}

/** The laws of a family as they stand in the data, and how the lab calls a language of the dictionary. */
export async function lawsIn(id: string) {
	const source = sources.find((source) => source.id === id)!;
	const { laws, books } = parseFile(await source.laws(), family(new Inventory(source)), source.languages);
	const lab = (language: string) => source.languages.find((l) => languageOf(l) === language)?.id ?? language;
	return { laws: new Map(laws.map((law) => [law.id, law])), books, lab };
}

/** The families whose laws lead to a language of the dictionary, and then those whose laws lead from it: each with
 *  the languages of the lab that belong on its page. */
export function lawsAbout(id: string): { source: FileSource; languages: string[] }[] {
	const own = sources.find(({ same }) => same?.includes(id))?.old ?? id;
	const to = sources.map((source) => ({ source, languages: source.languages.filter((l) => languageOf(l) === own) }));
	const from = sources.filter((source) => oldOnes(source).includes(own)).map((source) => ({ source, languages: source.languages }));
	return [...to, ...from].filter(({ languages }) => languages.length).map(({ source, languages }) => ({ source, languages: languages.map(({ id }) => id) }));
}

/** The address of the page of sound laws, at a language or at one of its laws. */
export const lawHref = (lang: string, law = '') => `${base}/laws?lang=${lang}${law ? '&law=' + law : ''}`;

const entryOf = (l: PageEntry | PageWord): Entry => ({
	id: l.id, word: l.word ?? '', gloss: plainText(l.gloss ?? ''), notes: plainText(l.notes ?? ''), tags: l.tags ?? '',
	sources: l.references.filter((r) => r.id !== 'CDIAL').map((r) => ({ id: r.id, name: r.short }))
});

/** The entry that an old word is a stem of: the laws start from the root, which stands there. */
async function whole(old: PageEntry): Promise<PageEntry> {
	return isStem(old.id) && old.origin_lemma_id ? whole((await wordEntry(old.origin_lemma_id)) ?? old) : old;
}

/** What the laws make of a word in the dictionary, as an old word and as a descendant of one; null if no laws lead to or from it. */
export async function wordLab(id: string): Promise<WordLab | null> {
	const lemma = await wordEntry(id);
	if (!lemma) return null;
	const found = await Promise.all(sources.map(async (source) => {
		const old = oldOnes(source), between = source.through?.includes(lemma.language_id);
		if (old.includes(lemma.language_id)) return gather(source, await whole(lemma), { above: lemma.id });
		if (!between && !source.languages.some((l) => languageOf(l) === lemma.language_id)) return null;
		const main = source.variants && lemma.relation === 'variant' ? lemma.origin_lemma_id : null;
		let from = main ? await wordEntry(main) : lemma;
		do from = from?.relation === 'reflex' && from.origin_lemma_id ? await wordEntry(from.origin_lemma_id) : null;
		while (from && source.through?.includes(from.language_id));
		if (!from || !old.includes(from.language_id)) return null;
		from = await whole(from);
		return between ? gather(source, from, { above: lemma.id }) : gather(source, from, { about: lemma.id });
	}));
	// where it came from before what became of it
	const parts = found.filter((part) => part !== null).sort((a, b) => +!a.about - +!b.about);
	return parts.length ? new WordLab(parts.map((part) => new Part(part))) : null;
}

/** The words that an old word is inherited in, also by way of a language in between. */
async function descendants(id: string, { through = [], variants }: Pick<FileSource, 'through' | 'variants'>): Promise<PageWord[]> {
	const { reflexes } = await wordFamily(id);
	const words = reflexes.map(({ lemma }) => lemma).filter((l) => l.relation === 'reflex' && !l.secondary);
	const more = await Promise.all(words.filter((l) => through.includes(l.language!.id)).map((l) => descendants(l.id, { through, variants })));
	return [words, ...(variants ? words.map((l) => l.variants) : []), ...more].flat();
}

/** One old word in every language of its family, or with `above` only as far as its words come from a younger one.
 *  Null if it has no test words, or if the one that the page is `about` is none. */
async function gather(source: FileSource, entry: PageEntry, { about = '', above = entry.id } = {}): Promise<Gathered | null> {
	const old = source.read ? (await source.heads()).find((h) => h.id === entry.id) : headOf(entryOf(entry), source.spell);
	if (!old) return null;
	const [lemmas, text, given, saved] = await Promise.all([descendants(above, source), source.laws(), source.given(), source.saved()]);
	const fam = family(new Inventory(source));
	const original = parseFile(text, fam, source.languages);
	const words = source.languages.filter(({ id }) => original.langs[id]).map((info) => {
		const language = info.make(info.id, info.name, fam);
		const all = lemmas.filter((l) => l.language?.id === languageOf(info)).map((l) => wordOf(entryOf(l), old, language, info)).filter((w) => w !== null);
		for (const w of all) Object.assign(w, { given: saved.notes[w.id] ?? given.get(w.id)?.given, old: given.get(w.id)?.old });
		const words = merge(all), by = new Map(words.map((w) => [newWord(w), w]));
		return { info, words, records: new Map(all.map((w) => [w.id, by.get(newWord(w))!])) };
	}).filter(({ words }) => words.length);
	if (!words.length || (about && !words.some(({ records }) => records.has(about)))) return null;
	return { source, fam, original, changes: saved.laws, old, said: given.get(old.id), words, about };
}
