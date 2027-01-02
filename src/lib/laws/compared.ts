// What sets languages apart: for two of them the laws that only one has, beside those that both have,
// each with the old words on which it can be seen; for a whole family all its changes, for the isoglosses.

import type { Change, Stage } from '../isoglosses.ts';
import { firstMeaning } from '../meaning.ts';
import { patch } from './changes.ts';
import { family } from './classes.ts';
import { isReal } from './derive.ts';
import type { FileSource } from './files.ts';
import { Lab, sweep, type Result } from './lab.ts';
import { headword, type Head, type Word } from './language.ts';
import { lawsOf, parseFile, type Law, type LawFile } from './laws.ts';
import { Inventory } from './segments.ts';
import { languageOf } from './testWords.ts';
import { rank } from './verdict.ts';

/** The word of a language that stands best for an old one, and what came of it. */
export type Best = { word: Word; r: Result };
/** Tests a word, and keeps it if no better one is known for its old word. */
export function keepBest(best: Map<Head, Best>, lab: Lab, word: Word) {
	const cost = ({ word, r }: Best) => rank(r, word.given?.kind ?? '');
	const one = { word, r: lab.test(word) }, was = best.get(word.head);
	if (!was || cost(one) < cost(was)) best.set(word.head, one);
}
/** A law that changes sounds, and not only how they are written. */
export const isChange = (law: Law) => isReal(law) && law.fails?.kind !== 'never';
/** The laws that changed an old word on its way to one that comes out exactly as they give it. Of any other word nobody can tell. */
export const seenIn = (lab: Lab, { r }: Best): Law[] => (r.ok ? r.fired.map((k) => lab.laws[k]).filter(isChange) : []);

/**
 * The laws of these languages by the changes that they bring about. Some are one change under other conditions:
 * those whose ids go on from that of another one with a hyphen, if no language has two of them. The law of the
 * most languages comes first.
 */
export function byChange(file: LawFile, languages: string[]): Law[][] {
	const own = languages.map((id) => new Set(lawsOf(file, id)));
	const among = (law: Law) => own.filter((laws) => laws.has(law)).length;
	const together = (a: Law, b: Law) => own.some((laws) => laws.has(a) && laws.has(b));
	const groups: Law[][] = [];
	const laws = file.laws.filter((law) => isChange(law) && among(law));
	for (const law of [...laws].sort((a, b) => a.id.length - b.id.length)) {
		const first = groups.findLast((group) => law.id.startsWith(group[0].id + '-') && !group.some((one) => together(one, law)));
		if (first) first.push(law);
		else groups.push([law]);
	}
	for (const group of groups) group.sort((a, b) => among(b) - among(a) || laws.indexOf(a) - laws.indexOf(b));
	return groups.sort(([a], [b]) => laws.indexOf(a) - laws.indexOf(b));
}

/** So many old words stand for a change. */
const EXAMPLES = 5;
/** What compareByLaws() in isoglosses.ts needs, with the old words on which each law can be seen in each language. */
export function changesOf(file: LawFile, languages: { id: string; seen: Map<string, Head[]> }[]): { changes: Change[]; stages: Stage[] } {
	const stages: Stage[] = [];
	const has = languages.map(({ id }) => new Set(lawsOf(file, id)));
	const changes = byChange(file, languages.map(({ id }) => id)).map((laws, k): Change => {
		const { id, name, date } = file.stages.find(({ id }) => id === laws[0].stage) ?? { id: '', name: '', date: '' };
		if (!k || stages.at(-1)!.name !== name) stages.push({ name: name || id, date, from: k });
		const often = new Map<Head, number>();
		for (const { seen } of languages) for (const law of laws) for (const head of seen.get(law.id) ?? []) often.set(head, (often.get(head) ?? 0) + 1);
		return {
			id: laws[0].id,
			name: laws[0].name,
			laws: laws.map((law) => ({ id: law.id, name: law.name, seen: new Map(languages.flatMap(({ seen }, i) => (has[i].has(law) ? [[i, seen.get(law.id)?.length ?? 0] as const] : []))) })),
			examples: [...often].sort((a, b) => b[1] - a[1]).slice(0, EXAMPLES).map(([head]) => ({ id: head.id, word: headword(head), gloss: firstMeaning(head.gloss) }))
		};
	});
	return { changes, stages };
}

export type Two<T> = [T, T];
export type LawOfTwo = {
	law: Law;
	/** which of the two languages have it */
	has: Two<boolean>;
	/** the old words on which it can be seen, and the words of the two that stand for them */
	rows: { old: Head; words: Two<Word | null>; regular: boolean }[];
};
export type TwoLaws = {
	/** the old language that the laws begin with */
	from: string;
	/** by what the page of laws knows the two; '' for the old language */
	ids: Two<string>;
	/** how many old words both have inherited, and of how many both words come out exactly */
	words: number;
	regular: number;
	/** in their order */
	laws: LawOfTwo[];
};

/**
 * The laws of two languages of a family by their ids in the dictionary; one that has none is the old language itself.
 * `among`: of which old words, by their ids. Null if they have not inherited any of these.
 */
export async function compareLaws(source: FileSource, ids: Two<string>, among = (_old: string) => true): Promise<TwoLaws | null> {
	const infos = ids.map((id) => source.languages.find((l) => languageOf(l) === id));
	if (!infos.some(Boolean)) return null;
	const [text, saved, ...lists] = await Promise.all([source.laws(), source.saved(), ...infos.map((info) => (info ? source.words(info.id) : []))]);
	const fam = family(new Inventory(source));
	const file = patch(parseFile(text, fam, source.languages), saved.laws, fam);
	const heads = lists.map((words) => new Set(words.map(({ head }) => head).filter(({ id }) => among(id))));
	const sides: ({ lab: Lab; best: Map<Head, Best> } | null)[] = [];
	for (const [side, info] of infos.entries()) {
		if (!info) {
			sides.push(null);
			continue;
		}
		const lab = new Lab(info.make(info.id, info.name, fam), lawsOf(file, info.id)), best = new Map<Head, Best>();
		const both = infos[1 - side] ? heads[1 - side] : heads[side];
		const words = lists[side].filter(({ head }) => both.has(head));
		await sweep(words.length, () => true, (i) => keepBest(best, lab, words[i]));
		sides.push({ lab, best });
	}
	const [a, b] = sides;
	const old = [...(a ?? b)!.best.keys()];
	if (!old.length) return null;
	const found = new Map<Law, LawOfTwo>();
	let regular = 0;
	for (const head of old) {
		const both = [a?.best.get(head), b?.best.get(head)];
		const right = both.every((one) => !one || one.r.ok);
		if (right) regular++;
		const row = { old: head, words: [both[0]?.word ?? null, both[1]?.word ?? null] as Two<Word | null>, regular: right };
		const seen = new Set(sides.flatMap((side, i) => (side && both[i] ? seenIn(side.lab, both[i]) : [])));
		for (const law of seen) (found.get(law) ?? found.set(law, { law, has: [!!a?.lab.laws.includes(law), !!b?.lab.laws.includes(law)], rows: [] }).get(law)!).rows.push(row);
	}
	return { from: source.from, ids: [infos[0]?.id ?? '', infos[1]?.id ?? ''], words: old.length, regular, laws: file.laws.flatMap((law) => found.get(law) ?? []) };
}
