/** server/sources.ts — BUILD-TIME reading of the works that the words come from. */
import { citationParts } from '$lib/citation';
import { ANY_LINK, LIST_PART, readDeltas, readVarints, REL_UNLINKED, SLOTS } from '$lib/dbCodec';
import { referenceProgress } from '$lib/referenceStatus';
import { referenceLabel } from '$lib/render';
import type { SourcePage, SourcesPage } from '$lib/sources';
import { allReferences, getDb, getReferenceRow, languageList, once, textsDatedBy } from './db';

interface Spoken {
	rid: number;
	id: string;
	name: string;
	clade: string;
}
const languagesByRid = () =>
	once(
		'languages of sources',
		() => new Map((getDb().prepare('SELECT rowid AS rid, id, name, clade FROM languages').all() as Spoken[]).map((l) => [l.rid, l]))
	);
/** The languages that a map can show. */
const languagesWithPlace = () =>
	once('languages with a place', () => new Set(languageList().flatMap(([id, , , long, , , time]) => (long === null || time === 2 ? [] : [id]))));
interface Recorded {
	/** how many words cite it */
	words: number;
	/** how many of them are of each language, the largest number first */
	languages: [rid: number, words: number][];
	/** how many of them are not linked to any other word yet */
	unlinked: number;
	/** how many other words have an article from it */
	articles: number;
}
const NOTHING: Recorded = { words: 0, languages: [], unlinked: 0, articles: 0 };
/** What is here from each source, by its id. */
const recorded = () =>
	once('words of sources', () => {
		const db = getDb();
		const ids = new Map(db.prepare('SELECT rowid, id FROM "references"').raw().all() as [number, string][]);
		const all = new Map<string, Recorded>();
		for (const [ref, words, langs] of db.prepare('SELECT ref_rid, forms, langs FROM ref_stats').raw().all() as [number, number, Buffer][]) {
			const numbers = readVarints(langs);
			const pairs = Array.from({ length: numbers.length / 2 }, (_, i): [number, number] => [numbers[2 * i], numbers[2 * i + 1]]);
			all.set(ids.get(ref)!, { ...NOTHING, words, languages: pairs.sort((a, b) => b[1] - a[1]) });
		}
		const unlinked = new Set(db.prepare(`SELECT rid FROM lem_core WHERE flags & ${ANY_LINK} = ${REL_UNLINKED}`).pluck().all());
		const articles = new Map<number, Set<number>>();
		for (const [ref, rid] of db.prepare(`SELECT DISTINCT ref_rid, key / ${SLOTS} FROM texts WHERE ref_rid IS NOT NULL`).raw().all() as [number, number][])
			articles.set(ref, (articles.get(ref) ?? new Set()).add(rid));
		for (const [part, data] of db.prepare('SELECT part, data FROM ref_lex').raw().all() as [number, Buffer][]) {
			const ref = Math.floor(part / LIST_PART);
			const [one, others] = [all.get(ids.get(ref)!)!, articles.get(ref)];
			for (const rid of readDeltas(data)) {
				if (unlinked.has(rid)) one.unlinked++;
				others?.delete(rid);
			}
		}
		for (const [ref, { size }] of articles) if (size) all.set(ids.get(ref)!, { ...(all.get(ids.get(ref)!) ?? NOTHING), articles: size });
		return all;
	});
/** How many words are listed for each source. */
export const wordsOfSource = (id: string): number => recorded().get(id)?.words ?? 0;

export function sourcesPage(): SourcesPage {
	const [spoken, words] = [languagesByRid(), recorded()];
	const places = new Map([...new Set([...words.values()].flatMap(({ languages }) => languages.map(([rid]) => rid)))].map((rid, place) => [rid, place]));
	return {
		languages: [...places.keys()].map((rid) => {
			const { id, name, clade } = spoken.get(rid)!;
			return { id, name, clade: clade ?? '' };
		}),
		sources: allReferences().map((reference) => {
			const name = referenceLabel(reference);
			const { words: total, languages } = words.get(reference.id) ?? NOTHING;
			return {
				id: reference.id,
				name,
				...citationParts(reference.source),
				year: Number(/ (\d{4})$/.exec(name)?.[1]) || null,
				entered: total ? { ok: 0, warn: 1, bad: 2 }[referenceProgress(reference.progress)] : 3,
				words: total,
				languages: languages.map(([rid, n]) => [places.get(rid)!, n]),
				texts: total ? 0 : textsDatedBy(reference.id).length
			};
		})
	};
}

export function sourcePage(id: string): SourcePage | null {
	const source = getReferenceRow(id);
	if (!source) return null;
	const [spoken, placed] = [languagesByRid(), languagesWithPlace()];
	const { words, unlinked, articles, ...has } = recorded().get(id) ?? NOTHING;
	const languages = has.languages.map(([rid, words]) => ({ id: spoken.get(rid)!.id, name: spoken.get(rid)!.name, words }));
	return {
		path: `/references/${id}`,
		of: id,
		total: words,
		languages,
		placeless: !languages.some((language) => placed.has(language.id)),
		sources: [],
		sourceCount: 0,
		source,
		name: referenceLabel(source),
		unlinked,
		articles,
		texts: textsDatedBy(id)
	};
}
