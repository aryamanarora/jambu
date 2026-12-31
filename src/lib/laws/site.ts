// The sound laws on the site: where the files of each family are, and what the page of a word needs.

import { base } from '$app/paths';
import { getEntryReflexes, getLemma } from '../query';
import { plainText, referenceLabel } from '../render';
import type { Lemma } from '../types';
import { inBrowser, patch } from './changes';
import { family } from './classes';
import { columnsOf, type Column } from './derive';
import { fromFiles, type FileSource } from './files';
import { Lab } from './lab';
import type { Head, Word } from './language';
import { lawsOf, parseFile, type Family, type LawFile } from './laws';
import { Inventory } from './segments';
import { FAMILIES } from './source';
import { headOf, merge, wordOf, type Entry } from './testWords';

/** The current folder of each family, from static/laws/index.json by way of vite.config.ts; null while developing. */
declare const __JAMBU_LAWS__: Record<string, string> | null;
let folders: Promise<Record<string, string>> | undefined;

async function get(family: string, file: string): Promise<Response> {
	folders ??= __JAMBU_LAWS__ ? Promise.resolve(__JAMBU_LAWS__) : fetch(`${base}/laws/index.json`, { cache: 'no-cache' }).then((r) => r.json());
	const answer = await fetch(`${base}/laws/${(await folders)[family]}/${file}`);
	if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
	return answer;
}

export const sources = FAMILIES.filter((f) => !__JAMBU_LAWS__ || __JAMBU_LAWS__[f.id]).map((f) => fromFiles(f, (file) => get(f.id, file), inBrowser(f.id), (head) => `${base}/entries/${head}`));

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
	from: string;
	/** the descendant that was asked for, or another source's entry for the same word */
	form: string;
	/** the languages that the laws lead to here */
	langs: { id: string; name: string }[];
	/** the reader has changed laws of this family */
	changed: boolean;
};

/** What the laws make of a word in the dictionary: as an old word, and as a descendant of one. */
export async function derivationsOf(id: string): Promise<Derivation[]> {
	const lemma = await getLemma(id);
	if (!lemma) return [];
	const from = lemma.relation === 'reflex' ? lemma.origin_lemma : null;
	const found = await Promise.all(sources.map(async (source) => {
		if (source.old === lemma.language_id) return derivation(source, lemma);
		if (!from || source.old !== from.language_id || !source.languages.some((l) => l.id === lemma.language_id)) return null;
		const old = await getLemma(from.id);
		return old && derivation(source, old, lemma.id);
	}));
	return found.filter((d): d is Derivation => !!d);
}

/** One old word in every language of its family; null if it has no test words, or if the one asked for is none. */
async function derivation(source: FileSource, old: Lemma, form = ''): Promise<Derivation | null> {
	const head = headOf(entryOf(old), source.spell);
	if (!head) return null;
	const [{ langGroups }, text, given, saved] = await Promise.all([getEntryReflexes(old.id), source.laws(), source.given(), source.saved()]);
	const fam = family(new Inventory({ diphthongs: source.diphthongs }));
	const file = patch(parseFile(text, fam), saved.laws, fam);
	const cols: Column[] = [];
	const langs: Derivation['langs'] = [];
	let asked = '';
	for (const { id, name, make, skip } of source.languages) {
		const language = make(id, name, fam);
		const lemmas = langGroups.find(([l]) => l.id === id)?.[1] ?? [];
		const all = lemmas.filter((l) => l.relation === 'reflex' && !l.secondary).map((l) => wordOf(entryOf(l), head, language, skip)).filter((w): w is Word => !!w);
		for (const w of all) w.given = saved.notes[w.id] ?? given.get(w.id);
		const mine = all.find((w) => w.id === form)?.form;
		const words = merge(all);
		if (!words.length) continue;
		if (mine) asked = words.find((w) => w.form === mine)!.id;
		cols.push(...columnsOf(new Lab(language, lawsOf(file, id)), words));
		langs.push({ id, name });
	}
	if (!cols.length || (form && !asked)) return null;
	return { cols, head, fam, file, from: source.from, form: asked, langs, changed: saved.laws.length > 0 };
}
