/**
 * The page of a meaning carries every word for it, 2,900 of them for “go”, and each word names its
 * language, family, colour and places. Written out like that, the pages of the meanings were half
 * of the whole site. Packed, a page has a list of the different values of each field, and the words
 * say which one is theirs.
 */
import type { AttestationPlace, ConceptAttestation, ConceptBarSeg, ConceptDetail, ConceptRow } from './types';

type Column<T> = { values: T[]; at: string };

function column<T>(all: T[]): Column<T> {
	const index = new Map<string, number>();
	const values: T[] = [];
	const at = all.map((value) => {
		const key = JSON.stringify(value) ?? '';
		if (!index.has(key)) index.set(key, values.push(value) - 1);
		return index.get(key)!.toString(36);
	});
	return { values, at: at.join(' ') };
}

const read = <T>({ values, at }: Column<T>): T[] => (at ? at.split(' ').map((i) => values[parseInt(i, 36)]) : []);

/** Where a word without a dialect is plotted: at its language. */
const languagePlace = ({ language, lat, long }: Pick<ConceptAttestation, 'language' | 'lat' | 'long'>): AttestationPlace[] =>
	language && lat != null && long != null ? [{ key: `language:${language}`, name: language, lat, long }] : [];

export type PackedConcept = ReturnType<typeof packConcept>;

export function packConcept({ concept, etyma, unetym }: ConceptDetail) {
	const forms = [...etyma.flatMap((etymon) => etymon.forms), ...unetym];
	return {
		concept,
		etyma: etyma.map((e) => [e.etymon, e.word, e.gloss, e.source, e.language, e.clade, e.ocr, e.forms.length] as const),
		ids: forms.map((f) => f.form_id).join(' '),
		word: column(forms.map((f) => f.word)),
		gloss: column(forms.map((f) => f.gloss)),
		language: column(forms.map((f) => [f.language_id, f.language, f.clade, f.color, f.lat, f.long, f.historical] as const)),
		// null: the place of the language
		places: column(
			forms.map((f) =>
				JSON.stringify(f.places) === JSON.stringify(languagePlace(f))
					? null
					: f.places.map((p) => [p.key, p.name, p.lat, p.long] as const)
			)
		),
		ocr: column(forms.map((f) => f.ocr)),
		guess: column(forms.map((f) => f.best_guess?.etymon ?? null)),
		similarity: column(forms.map((f) => f.best_guess?.similarity ?? null)),
		matched: column(forms.map((f) => f.best_guess?.matched_word ?? null))
	};
}

export function unpackConcept(packed: PackedConcept): ConceptDetail {
	const [word, gloss] = [read(packed.word), read(packed.gloss)];
	const [languages, places, ocr] = [read(packed.language), read(packed.places), read(packed.ocr)];
	const [guess, similarity, matched] = [read(packed.guess), read(packed.similarity), read(packed.matched)];
	const forms = (packed.ids ? packed.ids.split(' ') : []).map((form_id, i) => {
		const [language_id, language, clade, color, lat, long, historical] = languages[i];
		const form: ConceptAttestation = {
			form_id, word: word[i], gloss: gloss[i], language_id, language, clade, color, lat, long,
			places: places[i]?.map(([key, name, lat, long]) => ({ key, name, lat, long })) ?? languagePlace({ language, lat, long }),
			ocr: ocr[i], historical
		};
		if (guess[i] != null) form.best_guess = { etymon: guess[i]!, similarity: similarity[i]!, matched_word: matched[i]! };
		return form;
	});
	let next = 0;
	const etyma = packed.etyma.map(([etymon, word, gloss, source, language, clade, ocr, count]) => {
		const own = forms.slice(next, (next += count));
		const languages = [...new Set(own.map((f) => f.language).filter((name): name is string => !!name))];
		return { etymon, word, gloss, source, language, clade, languages, forms: own, ocr };
	});
	return { concept: packed.concept, etyma, unetym: forms.slice(next) };
}

// The list of all meanings: a bar is written as “10452 134 d2781 47”, each entry with its number of words.
const packBar = (bars: ConceptBarSeg[] = []) => bars.map((bar) => `${bar.etymon} ${bar.n}`).join(' ');
const unpackBar = (text: string): ConceptBarSeg[] =>
	[...text.matchAll(/(\S+) (\d+)/g)].map(([, etymon, n]) => ({ etymon, n: Number(n) }));

export const packConceptRow = ({ bars, reflex_family_bars = [], ...row }: ConceptRow) => ({
	...row,
	bars: packBar(bars),
	families: reflex_family_bars.map((group) => [group.family, packBar(group.bars), group.rest, group.unetym_count] as const)
});

export const unpackConceptRow = ({ bars, families, ...row }: ReturnType<typeof packConceptRow>): ConceptRow => ({
	...row,
	bars: unpackBar(bars),
	reflex_family_bars: families.map(([family, bars, rest, unetym_count]) => ({ family, bars: unpackBar(bars), rest, unetym_count }))
});
