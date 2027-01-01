/**
 * server/languages.ts — BUILD-TIME collecting of what the page of one language shows: what its words
 * come from, which languages are closest to it, who recorded it, and its words as one packed file.
 * src/lib/language.ts describes both parts and unpacks the second.
 */
import { deflateRawSync } from 'node:zlib';
import { FAMILIES, familyOf } from '$lib/branches';
import {
	COUNT_STEP,
	FLAG_BUILT,
	FLAG_ENTRY,
	LIST_PART,
	readDeltas,
	readVarints,
	REL_BORROWED,
	RELATION
} from '$lib/dbCodec';
import { oldLanguageOf } from '$lib/isoglosses';
import {
	BUILT,
	ENOUGH_SOUNDS,
	soundsOf,
	UNLINKED,
	unpackLexicon,
	type Kind,
	type LanguageDialect,
	type LanguagePage,
	type LanguageSource,
	type LanguageText,
	type Lexicon,
	type PackedLexicon
} from '$lib/language';
import { closeness } from '$lib/pair';
import { plainText, referenceLabel, referenceTitle } from '$lib/render';
import { apartFrom } from '$lib/sourceNames';
import type { Reference } from '$lib/types';
import { getDb, getLanguageRow, idOf, languageList, once, references, words } from './db';
import { everyday } from './meanings';

/** The headwords of Turner's dictionary: Sanskrit words, and with a star those that must have existed. */
const SANSKRIT = 'Indo-Aryan';
const CLOSEST = 8;

interface LanguageInfo {
	rid: number;
	id: string;
	name: string;
	clade: string;
}
export const languages = () =>
	once('languages by rid', () => {
		const rows = getDb().prepare('SELECT rowid AS rid, id, name, clade FROM languages').all() as LanguageInfo[];
		return new Map(rows.map((row) => [row.rid, row]));
	});
const everyLanguage = () => once('language list', languageList);
/** 0 spoken today, 1 old and known from texts, 2 reconstructed */
export const timeOf = (id: string): LanguagePage['time'] => everyLanguage().find(([other]) => other === id)?.[6] ?? 0;
const ridOf = (id: string): number =>
	once('language rids', () => new Map([...languages().values()].map((row) => [row.id, row.rid]))).get(id) ?? 0;

const tags = () => once('tag names', () => getDb().prepare('SELECT txt FROM tags ORDER BY rowid').pluck().all() as string[]);
/** Reads what the tags of a word say to one question. An answer of -1 is none; each tag is asked once. */
function tagsWith<T extends string | number>(answer: (tag: string) => T | -1): (blob: Uint8Array | null) => T[] {
	const known: (T | -1)[] = [];
	const names = tags();
	return (blob) => readVarints(blob).map((rid) => (known[rid] ??= answer(names[rid - 1]))).filter((said) => said !== -1) as T[];
}

// ---- what a word comes from -------------------------------------------------

/** Where a Sanskrit word is first found: by the tag that the dictionaries give it, or else by the
 *  earliest text that they cite, whose middle year is before the one named here. */
const TEXTS: [name: string, before: number, ...tags: string[]][] = [
	['Sanskrit, in the Rigveda', -1200, 'RV'],
	['Sanskrit, later Vedic texts', -300, 'AV', 'Early-Vedic', 'Late-Vedic'],
	['Sanskrit, epic and classical', 800, 'Epic', 'Classical'],
	['Sanskrit, medieval texts', Infinity, 'Medieval']
];
const IN_LEXICA = 'Sanskrit, only in lexica';
const UNDATED = 'Sanskrit, undated';
const RECONSTRUCTED = 'Reconstructed Indo-Aryan';
const LOANS = [
	'Loans from Indo-Aryan',
	'Loans from Iranian, Arabic',
	'Loans from Dravidian',
	'Loans from elsewhere',
	'Loans, source not linked'
];
const [FROM_INDO_ARYAN, FROM_IRANIAN, FROM_DRAVIDIAN, FROM_ELSEWHERE, FROM_UNKNOWN] = LOANS;

/** Languages that tags and entries name as the source of a loan, by what a tag may call them. All other
 *  names mean Indo-Aryan languages, many of them by a code for a dialect. */
const GIVERS: Record<string, string> = {
	Sanskrit: FROM_INDO_ARYAN, Prakrit: FROM_INDO_ARYAN, Hindi: FROM_INDO_ARYAN, Urdu: FROM_INDO_ARYAN,
	Nepali: FROM_INDO_ARYAN, Bihari: FROM_INDO_ARYAN, Bengali: FROM_INDO_ARYAN, Punjabi: FROM_INDO_ARYAN,
	Shina: FROM_INDO_ARYAN, Khowar: FROM_INDO_ARYAN,
	Arabic: FROM_IRANIAN, Persian: FROM_IRANIAN, Pashto: FROM_IRANIAN, Turkish: FROM_IRANIAN, Turkic: FROM_IRANIAN,
	Kurdish: FROM_IRANIAN, Pehlavi: FROM_IRANIAN,
	English: FROM_ELSEWHERE, Portuguese: FROM_ELSEWHERE, French: FROM_ELSEWHERE, Greek: FROM_ELSEWHERE,
	Hebrew: FROM_ELSEWHERE, Syriac: FROM_ELSEWHERE, Tibetan: FROM_ELSEWHERE, Newari: FROM_ELSEWHERE,
	Chinese: FROM_ELSEWHERE, Kati: FROM_ELSEWHERE
}; // prettier-ignore
const SHORT: Record<string, string> = { ar: 'Arabic', eng: 'English', hin: 'Hindi', Panjabi: 'Punjabi', Sinitic: 'Chinese' };
const kindOfGiver = (name: string): string => GIVERS[name] ?? FROM_INDO_ARYAN;

function kindOfLanguage({ name, clade }: LanguageInfo): string {
	const family = FAMILIES[familyOf(clade)].name;
	if (family === 'Indo-Aryan') return FROM_INDO_ARYAN;
	if (family === 'Iranian' || kindOfGiver(name) === FROM_IRANIAN) return FROM_IRANIAN;
	return family === 'Dravidian' ? FROM_DRAVIDIAN : FROM_ELSEWHERE;
}

/** What the lists say about an older word. */
interface Older {
	/** without a spelling, what it means */
	word: string;
	blank: boolean;
	/** it is the name of a language, which stands for some word of it */
	isLanguage: boolean;
	/** the oldest texts that have it, if it is a Sanskrit word */
	text: string | null;
}
export interface Source {
	kind: string;
	loan: boolean;
	/** the older word, by its rid */
	from: number;
	/** or the name of the language that gave it */
	giver: string;
}

export const oneLine = (html: string | null) => plainText(html ?? '').replace(/\s+/g, ' ').trim();

/** Answers questions about the older words above a word. */
export const ancestry = () =>
	once('ancestry', () => {
		const { language, origin, flags, main, counts } = words();
		const byRid = languages();
		const sanskrit = ridOf(SANSKRIT);
		const row = getDb().prepare('SELECT word, gloss, tags FROM lem WHERE rid = ?').raw();
		const textTag = tagsWith((tag) => TEXTS.findIndex(([, , ...names]) => names.includes(tag)));
		type Text = { kind: string; year_from: number | null; year_to: number | null };
		const texts = new Map((getDb().prepare('SELECT rowid AS rid, kind, year_from, year_to FROM cited_texts').all() as (Text & { rid: number })[]).map((text) => [text.rid, text]));
		const citedFrom = getDb().prepare('SELECT texts FROM attestations WHERE rid = ?').pluck();
		/** the period of a Sanskrit word */
		function textOf(rid: number, tags: Uint8Array | null): string | null {
			const tagged = textTag(tags);
			if (tagged.length) return TEXTS[Math.min(...tagged)][0];
			const text = texts.get(readVarints(citedFrom.get(rid) as Uint8Array | undefined)[0]);
			if (text?.kind === 'lexicon') return IN_LEXICA;
			if (!text || text.year_from === null || text.year_to === null) return null;
			const middle = (text.year_from + text.year_to) / 2;
			return TEXTS.find(([, before]) => middle < before)![0];
		}
		const givingTag = tagsWith((tag) => (tag === 'loan-source' ? 1 : -1));
		const loanTag = tagsWith((tag) => {
			if (tag === 'loanword' || tag === 'borrowing') return '';
			const name = /^(?:loan|borrowed):(.+)/.exec(tag)?.[1];
			return name ? (SHORT[name] ?? name) : -1;
		});

		/** The word above a word. What hangs on a mere reference to another entry belongs to that entry. */
		const above = (rid: number): number => main[origin[rid]] || origin[rid];

		const known = new Map<number, Older>();
		function older(rid: number): Older {
			const before = known.get(rid);
			if (before) return before;
			const [html, gloss, tags] = row.get(rid) as [string | null, string | null, Uint8Array | null];
			const word = oneLine(html);
			const found = {
				word: word || (gloss ? `‘${oneLine(gloss)}’` : ''),
				blank: !word,
				isLanguage: givingTag(tags).length > 0,
				text: language[rid] === sanskrit ? textOf(rid, tags) : null
			};
			known.set(rid, found);
			return found;
		}
		/** An entry without a headword, all of whose words are of one language, says nothing about origins. */
		const saysNothing = (rid: number) => counts[rid] > 0 && counts[rid] % COUNT_STEP < 2 && older(rid).blank;
		const isBorrowed = (rid: number) => (flags[rid] & RELATION) === REL_BORROWED;
		/** The word of another language that a word comes from, by whatever steps, or 0. */
		function olderThan(rid: number): number {
			let word = above(rid);
			while (word && (language[word] === language[rid] || saysNothing(word))) word = above(word);
			return word;
		}

		/**
		 * A word is a loan if its own language borrowed it: a link or a tag inside that language says so.
		 * One that is inherited from an older loan is not.
		 */
		function sourceOf(rid: number, tagsOf: (rid: number) => Uint8Array | null): Source {
			const own = language[rid];
			const given: string[] = [];
			let first = rid; // of the words of this language that it goes back to
			let built = false;
			for (;;) {
				given.push(...loanTag(tagsOf(first)));
				built ||= (flags[first] & FLAG_BUILT) > 0;
				const next = above(first);
				if (!next || language[next] !== own) break;
				first = next;
			}
			const giver = above(first);
			if (giver && isBorrowed(first)) {
				const { isLanguage, word } = older(giver);
				if (isLanguage) return { kind: kindOfGiver(word), loan: true, from: 0, giver: word };
				return { kind: kindOfLanguage(byRid.get(language[giver])!), loan: true, from: giver, giver: '' };
			}

			// climb as far as it is inherited: what lies above an older loan is the history of another language
			let [from, headword, top] = [0, 0, 0];
			for (let word = rid; above(word) && !isBorrowed(word); ) {
				word = above(word);
				if (language[word] === own || saysNothing(word)) continue;
				from ||= word;
				if (language[word] === sanskrit) headword ||= word;
				top = word;
			}
			if (given.length) {
				const names = given.filter(Boolean);
				const kinds = names.map(kindOfGiver);
				const known = [FROM_IRANIAN, FROM_ELSEWHERE].find((kind) => kinds.includes(kind));
				const kind = known ?? (names.length ? FROM_INDO_ARYAN : FROM_UNKNOWN);
				return { kind, loan: true, from, giver: from ? '' : (names.find((name) => GIVERS[name]) ?? '') };
			}
			if (!top) return { kind: built ? BUILT : UNLINKED, loan: false, from: 0, giver: '' };
			if (!headword) return { kind: byRid.get(language[top])!.name, loan: false, from, giver: '' };
			const { text, word } = older(headword);
			return { kind: text ?? (word.startsWith('*') ? RECONSTRUCTED : UNDATED), loan: false, from, giver: '' };
		}
		return { above, older, olderThan, sourceOf };
	});

/** The period of a Sanskrit headword by its place in TEXTS, one more for the old lexica, and -1 if no
 *  text is known to have it. */
export const earliestText = (rid: number): number => [...TEXTS.map(([name]) => name), IN_LEXICA].indexOf(ancestry().older(rid).text ?? '');

// ---- the words of a language --------------------------------------------------

interface Collected {
	kinds: Kind[];
	sources: LanguageSource[];
	dialects: LanguageDialect[];
	texts: LanguageText[];
	example: LanguagePage['example'];
	/** the language whose sounds are compared with those of its words, if enough is known of them */
	old: Lexicon['old'];
	/** the words as the page fetches them */
	file: Buffer;
}
interface WordOfLanguage {
	rid: number;
	word: string | null;
	gloss: string | null;
	native: string | null;
	tags: Uint8Array | null;
	refs: Uint8Array | null;
}

const pairs = () =>
	once(
		'sound pairs',
		() => new Map((getDb().prepare('SELECT id, etymon, reflex FROM align_pair').raw().all() as [number, string, string][]).map(([id, ...pair]) => [id, pair]))
	);

/** The page and the file with the words are written at different times, and ask for the same. */
const collect = (id: string): Collected => once(`language ${id}`, () => collectAnew(id));

function collectAnew(id: string): Collected {
	const lang = ridOf(id);
	const { language, flags, etymon, main, counts } = words();
	const { older, olderThan, sourceOf } = ancestry();
	const rows = (
		getDb()
			.prepare(
				`SELECT rid, word, gloss, native, tags, refs FROM lem
				 WHERE rid IN (SELECT value FROM json_each(?)) ORDER BY rid`
			)
			.all(JSON.stringify(listed(lang).filter((rid) => !main[rid]))) as WordOfLanguage[]
	).map((row) => ({ ...row, refs: [...new Set(readVarints(row.refs))] }));

	// what the page lists, the most frequent first
	const count = new Map<number, number>();
	for (const { refs } of rows) for (const ref of refs) count.set(ref, (count.get(ref) ?? 0) + 1);
	const cited = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
	const placeOfSource = new Map(cited.map(([ref], i) => [ref, i]));
	const dialects = dialectsOf(id);
	const placeOfDialect = new Map(dialects.map(({ token }, i) => [token, i + 1]));
	const dialectTag = tagsWith((tag) => placeOfDialect.get(tag) ?? -1);

	const tagsByRid = new Map(rows.map(({ rid, tags }) => [rid, tags]));
	const from = rows.map(({ rid }) => sourceOf(rid, (word) => tagsByRid.get(word) ?? null));
	const byKind = new Map<string, Kind>();
	for (const { kind: name, loan } of from) {
		const kind = byKind.get(name);
		if (kind) kind.words++;
		else byKind.set(name, { name, loan, words: 1 });
	}
	const first = [...TEXTS.map(([name]) => name), IN_LEXICA, UNDATED, RECONSTRUCTED];
	const final = [...LOANS, BUILT, UNLINKED];
	const placed = ({ name }: Kind) => (first.includes(name) ? first.indexOf(name) : final.includes(name) ? 200 + final.indexOf(name) : 100);
	const kinds = [...byKind.values()].sort((a, b) => placed(a) - placed(b) || b.words - a.words);
	const placeOfKind = new Map(kinds.map(({ name }, i) => [name, i]));

	// the older words
	const names: string[] = [];
	const nameOf = (name: string) => (names.includes(name) ? names.indexOf(name) : names.push(name) - 1);
	const list = { rids: [] as number[], ids: [] as string[], words: [] as string[], languages: [] as number[], heirs: [] as number[] };
	const known = new Map<number | string, number>();
	const place = (key: number | string): number => {
		const before = known.get(key);
		if (before !== undefined) return before;
		known.set(key, list.ids.length);
		const rid = typeof key === 'number' ? key : 0;
		list.rids.push(rid);
		list.ids.push(rid ? idOf(rid) : '');
		list.words.push(rid ? older(rid).word : '');
		list.languages.push(nameOf(rid ? oldName(languages().get(language[rid])!) : String(key)));
		list.heirs.push(rid ? counts[rid] % COUNT_STEP : 0);
		return list.ids.length - 1;
	};
	const olderPlaces = from.map(({ from, giver }) => (from || giver ? place(from || giver) + 1 : 0));

	// the sounds, next to those of an old language
	const segments = new Map(
		getDb()
			.prepare('SELECT rid, segs FROM alignment WHERE rid IN (SELECT value FROM json_each(?))')
			.raw()
			.all(JSON.stringify(rows.map(({ rid }) => rid))) as [number, Uint8Array][]
	);
	const inherited = rows.flatMap(({ rid }, i) => (segments.has(rid) && !from[i].loan && etymon[rid] ? [{ rid, i }] : []));
	const wordsFrom = new Map<string, number>();
	for (const { rid } of inherited) {
		const { id } = languages().get(language[etymon[rid]])!;
		wordsFrom.set(id, (wordsFrom.get(id) ?? 0) + 1);
	}
	const old = ridOf(oldLanguageOf(FAMILIES[familyOf(languages().get(lang)!.clade)].name, wordsFrom) ?? '');
	const pairPlace = new Map<number, number>();
	const compared = inherited.filter(({ rid }) => language[etymon[rid]] === old && old !== lang);
	const comparedPairs = compared.map(({ rid }) =>
		readVarints(segments.get(rid)).map((pair) => pairPlace.get(pair) ?? pairPlace.set(pair, pairPlace.size).get(pair)!)
	);
	const comparedWith = compared.map(({ rid }) => place(etymon[rid]));
	// and what lies above them, by which the words of two languages find each other
	const olderOlder: number[] = [];
	for (let i = 0; i < list.rids.length; i++) {
		const next = list.rids[i] ? olderThan(list.rids[i]) : 0;
		olderOlder.push(next ? place(next) + 1 : 0);
	}

	// one that everybody knows: its own old word or itself has descendants in most languages
	const [best = -1] = rows
		.map(({ rid, word, gloss }, i) => {
			const simple = !!word && /^\*?\p{L}{2,8}-?$/u.test(word.normalize('NFC')) && /^[a-z]{3,9}$/.test(gloss ?? '') && !from[i].loan;
			return { i, heirs: simple ? 1 + (from[i].from ? counts[from[i].from] : counts[rid]) % COUNT_STEP : 0 };
		})
		.filter(({ heirs }) => heirs)
		.sort((a, b) => b.heirs - a.heirs)
		.map(({ i }) => i);
	const widespread = from.reduce((best, { from }) => (from && (!best || counts[from] > counts[best]) ? from : best), 0);
	const example = {
		word: oneLine(rows[best]?.word ?? ''),
		gloss: oneLine(rows[best]?.gloss ?? ''),
		older: from[best]?.from || widespread ? older(from[best]?.from || widespread).word : ''
	};

	const handedOn = rows.map(({ rid }) => (languagesBelow().has(rid) ? idOf(rid) : ''));
	const natives = rows.map(({ native }) => oneLine(native));
	const inDialects = rows.map(({ tags }) => dialectTag(tags));
	const heirs = rows.map(({ rid }) => (flags[rid] & FLAG_ENTRY ? counts[rid] % COUNT_STEP : 0));
	const oneOrMore = (places: number[]) => (places.length === 1 ? places[0] : places);
	const packed: PackedLexicon = {
		words: rows.map(({ word }) => oneLine(word)).join('\n'),
		glosses: rows.map(({ gloss }) => oneLine(gloss)).join('\n'),
		natives: natives.some(Boolean) ? natives.join('\n') : '',
		rids: steps(rows.map(({ rid }) => rid)),
		ids: handedOn.some(Boolean) ? handedOn.join('\n') : '',
		kinds: from.map(({ kind }) => placeOfKind.get(kind)!),
		loans: kinds.flatMap(({ loan }, i) => (loan ? [i] : [])),
		older: olderPlaces,
		heirs: heirs.some((n) => n > 1) ? heirs : [],
		sources: rows.map(({ refs }) => oneOrMore(refs.map((ref) => placeOfSource.get(ref)!))),
		dialects: inDialects.some((places) => places.length) ? inDialects.map((places) => (places.length ? oneOrMore(places) : 0)) : [],
		olderIds: list.ids.join('\n'),
		olderWords: list.words.join('\n'),
		olderLanguages: list.languages,
		olderHeirs: list.heirs,
		olderOlder,
		languages: names,
		old: compared.length ? { id: languages().get(old)!.id, name: oldName(languages().get(old)!) } : null,
		pairs: [...pairPlace.keys()].flatMap((pair) => pairs().get(pair)!).join('\n'),
		compared: steps(compared.map(({ i }) => i)),
		comparedWith,
		comparedPairs
	};
	return {
		kinds,
		sources: toldApart(cited.map(([ref, words]) => citation(references().get(ref)!, words))),
		dialects,
		texts: textsOf(rows.map(({ rid }) => rid)),
		example,
		old: packed.old && soundsOf(unpackLexicon(packed).words, !timeOf(id)).length >= ENOUGH_SOUNDS ? packed.old : null,
		file: deflateRawSync(JSON.stringify(packed), { level: 9 })
	};
}

/** The headwords of Turner's dictionary count as Sanskrit where they are named as the source. */
const oldName = ({ id, name }: LanguageInfo) => (id === SANSKRIT ? 'Sanskrit' : name);
const steps = (sorted: number[]) => sorted.map((n, i) => n - (sorted[i - 1] ?? 0));
const citation = ({ id, short, source, editor, ocr, lemma_count }: Reference, words: number): LanguageSource => ({
	id,
	short,
	source,
	editor,
	ocr,
	lemma_count,
	words
});
/** With what tells those apart that have the same name, if that is short. */
function toldApart(sources: LanguageSource[]): LanguageSource[] {
	const names = sources.map(referenceLabel);
	const about = (source: LanguageSource) => ({ title: referenceTitle(source), language: '' });
	return sources.map((source, i) => {
		const others = sources.filter((_, j) => j !== i && names[j] === names[i]);
		const apart = others.length ? apartFrom(others.map(about), about(source)) : '';
		return apart && apart.length < 40 ? { ...source, apart } : source;
	});
}

const listed = (lang: number): number[] =>
	(getDb().prepare('SELECT data FROM lang_lex WHERE part BETWEEN ? AND ? ORDER BY part').pluck().all(lang * LIST_PART, (lang + 1) * LIST_PART - 1) as Uint8Array[]).flatMap(readDeltas);

function dialectsOf(id: string): LanguageDialect[] {
	type Row = { [key in keyof LanguageDialect]: LanguageDialect[key] | null };
	const rows = getDb()
		.prepare(
			`SELECT token, id, COALESCE(dialect, name) AS name, location, long, lat, glottocode, quality, lemma_count AS words
			 FROM dialects WHERE language_id = ? AND lemma_count > 0 ORDER BY lemma_count DESC, name`
		)
		.all(id) as Row[];
	return rows.map((row) => ({
		...(row as LanguageDialect),
		name: row.name ?? row.location ?? row.id ?? '',
		location: row.location ?? '',
		glottocode: row.glottocode ?? '',
		quality: row.quality ?? ''
	}));
}

/** The texts that these words are cited from. The table of texts has them by date. */
function textsOf(rids: number[]): LanguageText[] {
	const count = new Map<number, number>();
	const cited = getDb().prepare('SELECT texts FROM attestations WHERE rid IN (SELECT value FROM json_each(?))').pluck();
	for (const texts of cited.all(JSON.stringify(rids)) as Uint8Array[])
		for (const text of new Set(readVarints(texts))) count.set(text, (count.get(text) ?? 0) + 1);
	// a few words of a living language that somebody found in inscriptions say nothing about it
	if ([...count.values()].reduce((sum, n) => sum + n, 0) < rids.length / 50) return [];
	const rows = getDb()
		.prepare('SELECT rowid AS rid, id, title, year_from AS "from", year_to AS "to", circa FROM cited_texts ORDER BY rowid')
		.all() as (LanguageText & { rid: number })[];
	return rows.filter(({ rid }) => count.has(rid)).map(({ rid, ...text }) => ({ ...text, words: count.get(rid)! }));
}

/** All words of a language, for /languages/…/words.bin. */
export const languageWords = (id: string): Buffer | null => (ridOf(id) ? collect(id).file : null);
/** The languages that show what became of enough sounds of this old one. */
export const heirsWithSounds = (old: string): string[] => everyLanguage().flatMap(([id]) => (collect(id).old?.id === old ? [id] : []));

// ---- other languages --------------------------------------------------------------

/** How close a language is to each other one, by the old words that its everyday words come from. */
function closest(id: string): Map<string, number> {
	const own = everyday()[id];
	return new Map(
		Object.entries(everyday()).flatMap(([other, origins]): [string, number][] => {
			const close = other === id ? null : closeness(own, origins);
			return close ? [[other, close.percent]] : [];
		})
	);
}

/** For each word that lives on in other languages, which ones have words from it. */
export const languagesBelow = () =>
	once('languages below', () => {
		const { language } = words();
		const { above } = ancestry();
		const seen = new Map<number, Set<number>>();
		language.forEach((lang, rid) => {
			if (!lang) return;
			for (let word = above(rid); word; word = above(word)) {
				if (language[word] === lang) continue;
				const inLanguages = seen.get(word) ?? seen.set(word, new Set()).get(word)!;
				inLanguages.add(lang);
			}
		});
		return seen;
	});

/** For each language with words that live on in others, how many of them each of these has. */
const heirs = () =>
	once('heirs', () => {
		const { language } = words();
		const byLanguage = new Map<number, { widespread: number; words: Map<number, number> }>();
		for (const [word, inLanguages] of languagesBelow()) {
			const of = byLanguage.get(language[word]) ?? { widespread: 0, words: new Map() };
			byLanguage.set(language[word], of);
			if (inLanguages.size >= 5) of.widespread++;
			for (const lang of inLanguages) of.words.set(lang, (of.words.get(lang) ?? 0) + 1);
		}
		return byLanguage;
	});

export function languagePage(id: string): LanguagePage | null {
	const language = getLanguageRow(id);
	if (!language) return null;
	const { kinds, sources, dialects, texts, example } = collect(id);
	const list = everyLanguage();
	const compared = closest(id);
	const handedOn = heirs().get(ridOf(id));
	const [compares, values]: [LanguagePage['compares'], Map<string, number>] =
		handedOn && handedOn.widespread >= 100
			? ['heirs', new Map([...handedOn.words].map(([lang, words]) => [languages().get(lang)!.id, words]))]
			: compared.size
				? ['origins', compared]
				: ['nothing', compared];
	const names = new Map(list.map(([id, name]) => [id, name]));
	const ranked = [...values].filter(([other]) => names.has(other)).sort((a, b) => b[1] - a[1] || names.get(a[0])!.localeCompare(names.get(b[0])!));
	return {
		language,
		time: timeOf(id),
		kinds,
		sources,
		dialects,
		texts,
		example,
		compares,
		values: ranked,
		closest: ranked.slice(0, CLOSEST).map(([id, value]) => ({ id, name: names.get(id)!, value }))
	};
}
