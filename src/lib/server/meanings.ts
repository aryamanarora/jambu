/**
 * server/meanings.ts — BUILD-TIME reading of what scripts/meaning_words.py and meaning_changes.py
 * wrote about each meaning, together with the languages of the site database.
 */
import Database from 'better-sqlite3';
import { existsSync } from 'node:fs';
import {
	changeKey,
	meaningName,
	spellingStart,
	type ChangeList,
	type ChangeListRow,
	type ChangeRow,
	type LanguageRow,
	type MeaningList,
	type MeaningRow,
	type MeaningsBySpelling,
	type OriginRow,
	type PackedMeaning,
	type PackedWords,
	type WordRow
} from '$lib/meaning';
import { looseSpelling } from '$lib/spelling';
import { getDb, limit, once } from './db';

const PATH = process.env.JAMBU_MEANINGS ?? '.dbwork/meanings.db';

type Stored = { id: number; topic: string; definition: string; data: string; changes: string | null };
interface Chosen {
	topic: string;
	definition: string;
	origins: OriginRow[];
	words: WordRow[];
	before: ChangeRow[];
	after: ChangeRow[];
}

const chosen = () =>
	once('meanings', () => {
		if (!existsSync(PATH)) throw new Error(`${PATH} is missing. \`npm run db:meanings\` makes it.`);
		const db = new Database(PATH, { readonly: true });
		const rows = db
			.prepare(
				`SELECT m.id, m.topic, m.definition, m.data, c.data AS changes
				 FROM meanings m LEFT JOIN changes c ON c.id = m.id`
			)
			.all() as Stored[];
		db.close();
		return new Map(
			rows.map(({ id, topic, definition, data, changes }): [number, Chosen] => [
				id,
				{ topic, definition, before: [], after: [], ...JSON.parse(data), ...JSON.parse(changes ?? '{}') }
			])
		);
	});

interface Concept {
	id: number;
	name: string;
	category: string;
	forms: number;
}
/** Every meaning that some word has, the best attested first. */
const concepts = () =>
	once('concepts', () =>
		getDb()
			.prepare('SELECT id, name, category, form_count AS forms FROM concepts WHERE form_count > 0 ORDER BY form_count DESC, name')
			.all()
	) as Concept[];

export const meaningIds = (): string[] => limit(concepts()).map(({ id }) => String(id));

const topics = () => once('topics', () => [...new Set([...chosen().values()].map(({ topic }) => topic))].sort());

/** What the list of meanings shows, those that the most languages have a word for first. */
export function meaningList(): MeaningList {
	const meanings = concepts().map(({ id, name, category, forms }): MeaningRow => {
		const { topic, words } = chosen().get(id)!;
		return [id, name, topics().indexOf(topic), category ?? '', words.length, forms];
	});
	return { topics: topics(), meanings: meanings.sort((a, b) => b[4] - a[4] || b[5] - a[5]) };
}

const languages = () =>
	once('languages of meanings', () => {
		type Row = { id: string; name: string; clade: string; long: number | null; lat: number | null; words: number; marker: string };
		const rows = getDb()
			.prepare('SELECT id, name, clade, long, lat, lemma_count AS words, map_marker AS marker FROM languages')
			.all() as Row[];
		const near = (degrees: number | null) => degrees && Math.round(degrees * 1000) / 1000;
		return new Map(
			rows.map(({ id, name, clade, long, lat, words, marker }): [string, LanguageRow] => [
				id,
				[id, name, clade, near(long), near(lat), (marker ?? '').includes('polygon') ? 1 : 0, words]
			])
		);
	});

const names = () => once('names of meanings', () => new Map(concepts().map(({ id, name }) => [id, meaningName(name)])));
/** A change with a name for its other meaning, which is not stored where it is that of the list. */
const named = ([id, name, languages, words]: ChangeRow): ChangeRow => [id, name || names().get(id)!, languages, words];

export function meaning(id: number): PackedMeaning | null {
	const concept = concepts().find((c) => c.id === id);
	if (!concept) return null;
	const { topic, definition, origins, words, before, after } = chosen().get(id)!;
	const others = new Set([...before, ...after].flatMap(([, , , old]) => old.flatMap(([, , , now]) => now.map(([language]) => language))));
	for (const [language] of words) others.delete(language);
	const packed: PackedWords = {
		origins,
		words,
		languages: words.map(([language]) => languages().get(language)!),
		before: before.map(named),
		after: after.map(named),
		others: [...others].map((language) => [language, languages().get(language)![1]])
	};
	return { id, name: concept.name, topic, definition, forms: concept.forms, packed: JSON.stringify(packed) };
}

/** Every change of meaning, those that the most languages went through first. */
export function changeList(): ChangeList {
	const changes = concepts().flatMap(({ id }): ChangeListRow[] => {
		const { topic, before } = chosen().get(id)!;
		const olds = before.map(([, , , words]) => ({ words: words.map(([id]) => ({ id })) }));
		return before.map(named).map(([, old, languages], i) => {
			return [old, id, names().get(id)!, topics().indexOf(topic), languages, changeKey(olds, olds[i])];
		});
	});
	return { topics: topics(), changes: changes.sort((a, b) => b[4] - a[4] || a[0].localeCompare(b[0])) };
}

/** For the meanings that most languages of today have a word for: which old word the word of each
 *  language comes from, by its place in the list of the meaning. Language → meaning → origin. */
export function everydayWords(count: number): Map<string, Map<number, number>> {
	const isLiving = ([language]: WordRow) => !languages().get(language)![5];
	const widespread = [...chosen()]
		.map(([id, { words }]) => ({ id, words, languages: words.filter(isLiving).length }))
		.sort((a, b) => b.languages - a.languages || a.id - b.id)
		.slice(0, count);
	const origins = new Map<string, Map<number, number>>();
	for (const { id, words } of widespread)
		for (const [language, , origin] of words)
			if (origin >= 0) (origins.get(language) ?? origins.set(language, new Map()).get(language)!).set(id, origin);
	return origins;
}

/** The meanings of every word on their pages, by its loose spelling, in one part for each beginning. */
const spelled = () =>
	once('meanings by spelling', () => {
		const parts = new Map<string, Map<string, Map<number, number>>>();
		for (const [id, { words }] of chosen())
			for (const [, word, , , , , ...others] of words)
				for (const spelling of new Set([word, ...others.map(([other]) => other)].map(looseSpelling))) {
					if (!spelling) continue;
					const start = spellingStart(spelling);
					const part = parts.get(start) ?? parts.set(start, new Map()).get(start)!;
					const meanings = part.get(spelling) ?? part.set(spelling, new Map()).get(spelling)!;
					meanings.set(id, (meanings.get(id) ?? 0) + 1);
				}
		return parts;
	});

export const spellingStarts = (): string[] => [...spelled().keys()].sort();

export function meaningsBySpelling(start: string): MeaningsBySpelling | null {
	const part = spelled().get(start);
	if (!part) return null;
	return Object.fromEntries(
		[...part].sort(([a], [b]) => (a < b ? -1 : 1)).map(([spelling, meanings]) => [
			spelling,
			[...meanings].sort((a, b) => b[1] - a[1] || a[0] - b[0]).flat()
		])
	);
}
