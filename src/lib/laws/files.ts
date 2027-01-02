// The lab's files: what scripts/build_laws.mjs writes for each family and the page reads.
//   laws.txt         the laws as they stand in the data
// and, as packed JSON with one row each,
//   old.bin              every old word that has test words
//   given.bin            what the data says about single words: the reason for an exception, and the
//                        form of the old word that one continues; the same about old words, for all that
//                        became of them
//   <language>.bin       its test words; they name their old word by its row
//   <language>-why.bin   for each of these words the laws that it does not follow, in short (verdict.ts);
//                        '' if it is regular and also if nothing explains it

import type { Keeper } from './changes.ts';
import type { LabSource } from './labState.svelte.ts';
import type { Head, Word } from './language.ts';
import type { FamilyInfo } from './source.ts';

type Row = (string | number)[];
/** Rows end with their last value that says something. */
const row = (...cells: Row): Row => {
	while (cells.length && !cells[cells.length - 1]) cells.pop();
	return cells;
};
export const packHead = (h: Head) => row(h.id, h.form, h.source, h.gloss, +h.stem, +!!h.star, (h.next ?? []).map((v) => v || '0').join(' '), h.from ?? '', (h.also ?? []).filter(({ from }) => from).map(({ form, from }) => from + ':' + form).join(' '));
export const packWord = (w: Word, at: Map<Head, number>) =>
	row(w.id, at.get(w.head)!, w.form, w.whole ?? w.source, w.gloss, w.note, w.ref, +!!w.crossed + 2 * +!!w.flat, ...said(w));
export const packGiven = (w: Said & { id: string }) => row(w.id, ...said(w));

const text = (x: string | number | undefined) => String(x ?? '');
/** What the data says about a single word, or about an old word and all its later ones. */
export type Said = Pick<Word, 'given' | 'old'>;
/** Adds that to an old word: a reason for the exceptions among its later words, and another form that some of them continue. */
export const tell = (head: Head, { given, old }: Said = {}): Head => Object.assign(head, given && { given }, old && { also: [...(head.also ?? []), { form: old.form, from: '', ...(old.about && { about: old.about }) }] });
const said = ({ given: n, old }: Said): Row => [n?.kind ?? '', n?.note ?? '', n?.by ?? '', n?.date ?? '', old?.form ?? '', old?.name ?? '', ...(old?.about ? [old.about.stage, old.about.change, old.about.attested, old.about.by] : [])];
const readSaid = ([kind, why, by, date, form, name, stage, change, attested, whose]: Row): Said => ({
	...(kind || why ? { given: { kind: text(kind), note: text(why), by: text(by), date: text(date) } } : {}),
	...(form ? { old: { form: text(form), name: text(name), ...(whose ? { about: { stage: text(stage), change: text(change), attested: text(attested), by: text(whose) } } : {}) } } : {})
});
/** Where only roots are compared, the vowels that may follow the root stand with an old word. */
function readHead([id, form, source, gloss, stem, star, after, from, also]: Row, roots?: boolean): Head {
	const head: Head = { id: text(id), form: text(form), source: text(source), gloss: text(gloss), stem: !!stem, star: !!star, ...(from ? { from: text(from) } : {}) };
	if (also) head.also = text(also).split(' ').map((x) => x.split(':')).map(([from, form]) => ({ form, from }));
	if (!roots) return head;
	const next = text(after).split(' ').filter(Boolean).map((v) => (v === '0' ? '' : v));
	return { ...head, next, root: next[0] ? head.form.slice(0, -next[0].length) : head.form };
}
/** Where only a part of the word is compared, the word itself stands in place of its spelling in the source. */
const readWord = ([id, head, form, source, gloss, note, ref, marks, ...more]: Row, old: Head[], part?: boolean): Word => ({
	id: text(id), head: old[head as number], form: text(form), ...(part && source ? { whole: text(source), source: '' } : { source: text(source) }), gloss: text(gloss), note: text(note), ref: text(ref), crossed: !!(+marks & 1), flat: !!(+marks & 2),
	...readSaid(more)
});

export type FileSource = FamilyInfo & LabSource & {
	heads(): Promise<Head[]>;
	/** the reasons for exceptions, and the old forms, that the data gives for single words and whole entries */
	given(): Promise<Map<string, Said>>;
};
/** Fetches the laws, and the rows of a file that is named without its ending. */
export type Files = { laws(): Promise<string>; rows<T = Row>(name: string): Promise<T[]> };

/** A family and its files. Every file is read once and kept. */
export function fromFiles(info: FamilyInfo, files: Files, keep: Keeper, href: LabSource['href']): FileSource {
	const got = new Map<string, Promise<unknown>>();
	const once = <T>(name: string, read: () => Promise<T>): Promise<T> => {
		if (!got.has(name)) {
			const answer = read();
			got.set(name, answer);
			answer.catch(() => got.delete(name)); // so that it can be tried again
		}
		return got.get(name) as Promise<T>;
	};
	const heads = () => once('old', async () => {
		const [rows, said] = await Promise.all([files.rows('old'), about()]);
		return rows.map((r) => tell(readHead(r, info.roots), said.get(text(r[0]))));
	});
	const about = () => once('given', async () => new Map((await files.rows('given')).map(([id, ...more]): [string, Said] => [text(id), readSaid(more)])));
	return {
		...info,
		...keep,
		href,
		heads,
		laws: () => once('laws', files.laws),
		given: about,
		words: (lang) => once(lang, async () => {
			const [old, words] = await Promise.all([heads(), files.rows(lang)]);
			return words.map((r) => readWord(r, old, info.roots || info.signs));
		}),
		reasons: (lang) => once(lang + '-why', () => files.rows<string>(lang + '-why'))
	};
}
