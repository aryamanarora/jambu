// The lab's files: what scripts/build_laws.mjs writes for each family and the page reads.
//   laws.txt              the laws as they stand in the data
//   old.json              every old word that has test words, one row each
//   given.json            the reasons for exceptions that stand in the data
//   <language>.json       its test words; they name their old word by its row
//   <language>-why.json   for each of these words the laws that it does not follow, in short (verdict.ts);
//                         '' if it is regular and also if nothing explains it

import type { Keeper } from './changes.ts';
import type { LabSource } from './labState.svelte.ts';
import type { Head, Word } from './language.ts';
import type { FamilyInfo } from './source.ts';
import type { Note } from './verdict.ts';

type Row = (string | number)[];
/** Rows end with their last value that says something. */
const row = (...cells: Row): Row => {
	while (cells.length && !cells[cells.length - 1]) cells.pop();
	return cells;
};
export const packHead = (h: Head) => row(h.id, h.form, h.source, h.gloss, +h.stem, +!!h.star);
export const packWord = (w: Word, at: Map<Head, number>) =>
	row(w.id, at.get(w.head)!, w.form, w.source, w.gloss, w.note, w.ref, +!!w.crossed, ...(w.given ? [w.given.kind, w.given.note, w.given.by, w.given.date] : []));
export const packGiven = (id: string, n: Note) => row(id, n.kind, n.note, n.by, n.date);

const text = (x: string | number | undefined) => String(x ?? '');
const readHead = ([id, form, source, gloss, stem, star]: Row): Head =>
	({ id: text(id), form: text(form), source: text(source), gloss: text(gloss), stem: !!stem, star: !!star });
const readWord = ([id, head, form, source, gloss, note, ref, crossed, kind, why, by, date]: Row, old: Head[]): Word => ({
	id: text(id), head: old[head as number], form: text(form), source: text(source), gloss: text(gloss), note: text(note), ref: text(ref), crossed: !!crossed,
	...(kind || why ? { given: { kind: text(kind), note: text(why), by: text(by), date: text(date) } } : {})
});

export type FileSource = FamilyInfo & LabSource & { given(): Promise<Map<string, Note>> };

/** A family whose files `get` fetches by name. Every file is read once and kept. */
export function fromFiles(info: FamilyInfo, get: (file: string) => Promise<Response>, keep: Keeper, href: LabSource['href']): FileSource {
	const got = new Map<string, Promise<unknown>>();
	const once = <T>(name: string, read: () => Promise<T>): Promise<T> => {
		if (!got.has(name)) {
			const answer = read();
			got.set(name, answer);
			answer.catch(() => got.delete(name)); // so that it can be tried again
		}
		return got.get(name) as Promise<T>;
	};
	const rows = async (file: string): Promise<Row[]> => (await get(file)).json();
	const old = () => once('old', async () => (await rows('old.json')).map(readHead));
	return {
		...info,
		...keep,
		href,
		laws: () => once('laws', async () => (await get('laws.txt')).text()),
		given: () => once('given', async () => new Map((await rows('given.json')).map(([id, kind, note, by, date]) => [text(id), { kind: text(kind), note: text(note), by: text(by), date: text(date) }]))),
		words: (lang) => once(lang, async () => {
			const [heads, words] = await Promise.all([old(), rows(lang + '.json')]);
			return words.map((r) => readWord(r, heads));
		}),
		reasons: (lang) => once(lang + '-why', async () => (await get(lang + '-why.json')).json())
	};
}
