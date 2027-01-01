/**
 * server/headwords.ts — BUILD-TIME packing of all headwords, for the page that lists them.
 * src/lib/headwords.ts describes the parts and unpacks them.
 */
import { deflateRawSync } from 'node:zlib';
import { readDeltas } from '$lib/dbCodec';
import { EARLIEST, NO_OLD_FORM, ordered, unpackHeadwords, type HeadwordLanguage, type HeadwordsPage, type PackedHeadwords } from '$lib/headwords';
import { letterOf, sortKey } from '$lib/language';
import { commonMeaning } from './commonMeaning';
import { getDb, idOf, once, words } from './db';
import { ancestry, earliestText, languages, languagesBelow, oneLine, timeOf } from './languages';

interface Row {
	rid: number;
	word: string | null;
	gloss: string | null;
	lang_rid: number;
	parents: number;
	compared: number;
}
const RECONSTRUCTED = NO_OLD_FORM - 1;
const UNDATED = RECONSTRUCTED - 1;
/** the lines of the list that the finished page has in it */
export const FIRST = 60;

/** Those with the most first. */
const ranked = <T>(count: Map<T, number>): T[] => [...count].sort((a, b) => b[1] - a[1]).map(([one]) => one);
function counted<T>(list: Iterable<T>): Map<T, number> {
	const count = new Map<T, number>();
	for (const one of list) count.set(one, (count.get(one) ?? 0) + 1);
	return count;
}
const placesIn = <T>(list: T[]) => new Map(list.map((one, i) => [one, i]));

/** What these headwords mean by the words that come from them. */
function meaningsBelow(rids: number[]): Map<number, string> {
	const below = new Map(rids.map((rid) => [rid, [] as { language: number; gloss: string }[]]));
	const { language } = words();
	const { above } = ancestry();
	const glossOf = getDb().prepare('SELECT gloss FROM lem WHERE rid = ?').pluck();
	language.forEach((lang, rid) => {
		if (!lang) return;
		let gloss: string | undefined;
		for (let word = above(rid); word; word = above(word)) below.get(word)?.push({ language: lang, gloss: (gloss ??= oneLine(glossOf.get(rid) as string | null)) });
	});
	return new Map([...below].map(([rid, words]) => [rid, commonMeaning(words)]));
}

const collect = () =>
	once('headwords', () => {
		const listed = (getDb().prepare('SELECT data FROM entry_lex ORDER BY part').pluck().all() as Buffer[]).flatMap((part) => readDeltas(part));
		const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
		const rows = (
			getDb()
				.prepare(
					`SELECT rid, word, gloss, lang_rid, parents, compared FROM heads
					  WHERE rid IN (SELECT value FROM json_each(?)) ORDER BY rid`
				)
				.all(JSON.stringify(listed)) as Row[]
		)
			.map((row) => {
				const word = oneLine(row.word);
				const key = sortKey(word) || '\uffff';
				return { ...row, word, gloss: oneLine(row.gloss), key, letter: letterOf(key) };
			})
			.sort((a, b) => compare(a.letter, b.letter) || compare(a.key, b.key));
		const meanings = meaningsBelow(rows.filter(({ gloss }) => !gloss).map(({ rid }) => rid));

		const own = counted(rows.map(({ lang_rid }) => lang_rid));
		const [spoken, inLanguage] = [ranked(own), placesIn(ranked(own))];
		const heirs = rows.map(({ rid }) => [...(languagesBelow().get(rid) ?? [])]);
		const below = ranked(counted(heirs.flat()));
		const placeBelow = placesIn(below);
		const nameOf = (rid: number) => languages().get(rid)!;
		const list: HeadwordLanguage[] = spoken.map((rid) => ({ id: nameOf(rid).id, name: nameOf(rid).name, words: own.get(rid)! }));
		const reconstructed = list.map(({ id }) => timeOf(id) === 2);

		const packed: PackedHeadwords = {
			words: rows.map(({ word }) => word).join('\n'),
			glosses: rows.map(({ rid, gloss }) => gloss || meanings.get(rid)).join('\n'),
			ids: rows.map(({ rid }) => idOf(rid)).join('\n'),
			language: rows.map(({ lang_rid }) => inLanguage.get(lang_rid)!),
			earliest: rows.map(({ rid, word, lang_rid }) => {
				const text = earliestText(rid);
				if (text >= 0) return text;
				if (ancestry().older(rid).modern) return NO_OLD_FORM;
				return word.startsWith('*') || reconstructed[inLanguage.get(lang_rid)!] ? RECONSTRUCTED : UNDATED;
			}),
			marks: rows.map(({ parents, compared, gloss }) => (parents ? 0 : 1) + (compared ? 2 : 0) + (gloss ? 0 : 4)),
			below: below.map((rid) => nameOf(rid).id),
			heirs: heirs.map((languages) => {
				const places = languages.map((rid) => placeBelow.get(rid)!).sort((a, b) => a - b);
				return places.map((place, i) => place - (places[i - 1] ?? -1));
			}),
			letters: [...counted(rows.map(({ letter }) => letter))]
		};
		return { languages: list, packed, rids: rows.map(({ rid }) => rid) };
	});

const file = (name: string, content: unknown): Buffer => once(name, () => deflateRawSync(JSON.stringify(content), { level: 9 }));
/** All headwords, for /entries/words.bin. */
export const headwordFile = (): Buffer => file('headword file', collect().packed);
/** Their rows in the database, for /entries/rows.bin: a search for later words finds these. */
export const headwordRows = (): Buffer => file('headword rows', collect().rids);

/** What each headword means, by its id: as its dictionary has it, or as the words that come from it do. */
export const headwordMeanings = () =>
	once('headword meanings', () => {
		const glosses = collect().packed.glosses.split('\n');
		return new Map(collect().packed.ids.split('\n').map((id, i) => [id, glosses[i]]));
	});

export function headwordsPage(): HeadwordsPage {
	const { languages, packed } = collect();
	const { words } = unpackHeadwords(packed);
	const earliest = counted(packed.earliest);
	return {
		total: words.length,
		languages,
		earliest: EARLIEST.map((_, i) => earliest.get(i) ?? 0),
		letters: packed.letters.map(([letter]) => letter),
		first: ordered(words, 'languages')
			.slice(0, FIRST)
			.map((word) => ({ ...word, heirs: [] }))
	};
}
