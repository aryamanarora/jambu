/**
 * server/meanings.ts — BUILD-TIME reading of what scripts/meaning_words.py, meaning_changes.py and
 * meaning_times.py wrote about each meaning, together with the languages of the site database.
 */
import Database from 'better-sqlite3';
import { existsSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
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
	type TimeRow,
	type WordRow
} from '$lib/meaning';
import { ENOUGH, EVERYDAY, type Everyday, type PackedMeanings } from '$lib/pair';
import { looseSpelling } from '$lib/spelling';
import { getDb, limit, once } from './db';

const PATH = process.env.JAMBU_MEANINGS ?? '.dbwork/meanings.db';
const packed = (content: unknown): Buffer => deflateRawSync(JSON.stringify(content), { level: 9 });

type Stored = { id: number; topic: string; definition: string; data: string; changes: string | null; times: string | null };
interface Chosen {
	topic: string;
	definition: string;
	origins: OriginRow[];
	words: WordRow[];
	before: ChangeRow[];
	after: ChangeRow[];
	times: TimeRow[];
}

const chosen = () =>
	once('meanings', () => {
		if (!existsSync(PATH)) throw new Error(`${PATH} is missing. \`npm run db:meanings\` makes it.`);
		const db = new Database(PATH, { readonly: true });
		const rows = db
			.prepare(
				`SELECT m.id, m.topic, m.definition, m.data, c.data AS changes, t.data AS times
				 FROM meanings m LEFT JOIN changes c ON c.id = m.id LEFT JOIN times t ON t.id = m.id`
			)
			.all() as Stored[];
		db.close();
		return new Map(
			rows.map(({ id, topic, definition, data, changes, times }): [number, Chosen] => [
				id,
				{ topic, definition, before: [], after: [], ...JSON.parse(data), ...JSON.parse(changes ?? '{}'), times: JSON.parse(times ?? '[]') }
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
	const { topic, definition, origins, words, before, after, times } = chosen().get(id)!;
	const others = new Set([...before, ...after].flatMap(([, , , old]) => old.flatMap(([, , , now]) => now.map(([language]) => language))));
	for (const [, , , , dated] of times) for (const [language] of dated) others.add(language);
	for (const [language] of words) others.delete(language);
	return {
		id,
		name: concept.name,
		topic,
		definition,
		forms: concept.forms,
		origins,
		words,
		languages: words.map(([language]) => languages().get(language)!),
		before: before.map(named),
		after: after.map(named),
		times,
		others: [...others].map((language) => [language, languages().get(language)![1]])
	};
}
/** For /concepts/…/words.bin. */
export function meaningFile(id: number): Buffer | null {
	const found = meaning(id);
	return found && packed(found);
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

/** The meanings that most languages of today have a word for. */
const widespread = () =>
	once('widespread meanings', () => {
		const isLiving = ([language]: WordRow) => !languages().get(language)![5];
		return [...chosen()]
			.map(([id, { words, origins }]) => ({ id, words, origins, languages: words.filter(isLiving).length }))
			.sort((a, b) => b.languages - a.languages || a.id - b.id)
			.slice(0, EVERYDAY);
	});
/** For each of them, which old word the word of each language comes from. */
export const everyday = (): Everyday =>
	once('everyday words', () => {
		const origins: Everyday = {};
		widespread().forEach(({ words }, i) => {
			for (const [language, , origin] of words) if (origin >= 0) (origins[language] ??= Array(EVERYDAY).fill(0))[i] = origin + 1;
		});
		return origins;
	});
/** The same without the languages that cannot be compared. */
export const comparedByWords = (): Everyday =>
	Object.fromEntries(Object.entries(everyday()).filter(([, origins]) => origins.filter(Boolean).length >= ENOUGH));
/** For /languages/everyday.bin. */
export const everydayFile = (): Buffer => packed(comparedByWords());
/** The meanings themselves, with the old words that the numbers stand for. */
export const everydayMeanings = () =>
	widespread().map(({ id, origins }) => ({ id: String(id), name: names().get(id)!, origins: origins.map(([id, word]) => ({ id, word })) }));

type MeantRow = { id: number; word: string; loan: boolean; guessed: boolean; old?: OriginRow };
const byLanguage = () =>
	once('meanings by language', () => {
		const found = new Map<string, MeantRow[]>();
		for (const [id, { origins, words }] of [...chosen()].sort((a, b) => a[0] - b[0]))
			for (const [language, word, origin, known, loan] of words)
				(found.get(language) ?? found.set(language, []).get(language)!).push({ id, word, loan: !!loan, guessed: known === 2, old: origins[origin] });
		return found;
	});
/** The word of a language for each meaning, for /languages/…/meanings.bin. */
export function languageMeanings(language: string): Buffer | null {
	if (!languages().has(language)) return null;
	const rows = byLanguage().get(language) ?? [];
	const olds = new Map<string, number>();
	const place = (old: OriginRow | undefined): number => {
		if (!old) return 0;
		const key = `${old[0]}\n${old[1]}`;
		return olds.get(key) ?? olds.set(key, olds.size + 1).get(key)!;
	};
	const meanings: PackedMeanings = {
		ids: rows.map(({ id }, i) => id - (rows[i - 1]?.id ?? 0)),
		words: rows.map(({ word }) => word).join('\n'),
		loans: rows.flatMap(({ loan }, i) => (loan ? [i] : [])),
		guessed: rows.flatMap(({ guessed }, i) => (guessed ? [i] : [])),
		olds: rows.map(({ old }) => place(old)),
		oldIds: [...olds.keys()].map((key) => key.split('\n')[0]).join('\n'),
		oldWords: [...olds.keys()].map((key) => key.split('\n')[1]).join('\n')
	};
	return packed(meanings);
}

/** The word of each language for its meanings, those that the most languages have a word for first. */
export const usualWords = () =>
	once('usual words', () => {
		const found = new Map<string, { word: string; meaning: string }[]>();
		for (const [id, { words }] of [...chosen()].sort((a, b) => b[1].words.length - a[1].words.length))
			for (const [language, word] of words) (found.get(language) ?? found.set(language, []).get(language)!).push({ word, meaning: names().get(id)! });
		return found;
	});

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
