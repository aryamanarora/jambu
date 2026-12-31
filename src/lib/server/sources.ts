/** server/sources.ts — BUILD-TIME reading of the works that the words come from. */
import { citationParts } from '$lib/citation';
import { readVarints } from '$lib/dbCodec';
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
/** How many words each source has in each language, the largest number first. */
const wordsBySource = () =>
	once('words of sources', () => {
		type Row = { id: string; langs: Buffer };
		const rows = getDb().prepare('SELECT r.id, s.langs FROM ref_stats s JOIN "references" r ON r.rowid = s.ref_rid').all() as Row[];
		return new Map(
			rows.map(({ id, langs }) => {
				const numbers = readVarints(langs);
				const pairs = Array.from({ length: numbers.length / 2 }, (_, i): [rid: number, words: number] => [numbers[2 * i], numbers[2 * i + 1]]);
				return [id, pairs.sort((a, b) => b[1] - a[1])];
			})
		);
	});

export function sourcesPage(): SourcesPage {
	const [spoken, words] = [languagesByRid(), wordsBySource()];
	const places = new Map([...new Set([...words.values()].flat().map(([rid]) => rid))].map((rid, place) => [rid, place]));
	return {
		languages: [...places.keys()].map((rid) => {
			const { id, name, clade } = spoken.get(rid)!;
			return { id, name, clade: clade ?? '' };
		}),
		sources: allReferences().map((reference) => {
			const name = referenceLabel(reference);
			const total = reference.lemma_count ?? 0;
			return {
				id: reference.id,
				name,
				...citationParts(reference.source),
				year: Number(/ (\d{4})$/.exec(name)?.[1]) || null,
				entered: total ? { ok: 0, warn: 1, bad: 2 }[referenceProgress(reference.progress)] : 3,
				words: total,
				languages: (words.get(reference.id) ?? []).map(([rid, n]) => [places.get(rid)!, n]),
				texts: total ? 0 : textsDatedBy(reference.id).length
			};
		})
	};
}

export function sourcePage(id: string): SourcePage | null {
	const source = getReferenceRow(id);
	if (!source) return null;
	const [spoken, placed] = [languagesByRid(), languagesWithPlace()];
	const languages = (wordsBySource().get(id) ?? []).map(([rid, words]) => ({ id: spoken.get(rid)!.id, name: spoken.get(rid)!.name, words }));
	return {
		path: `/references/${id}`,
		of: id,
		total: source.lemma_count ?? 0,
		languages,
		placeless: !languages.some((language) => placed.has(language.id)),
		sources: [],
		sourceCount: 0,
		source,
		name: referenceLabel(source),
		texts: textsDatedBy(id)
	};
}
