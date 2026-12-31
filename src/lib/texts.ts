/**
 * texts.ts — how the texts that dictionaries cite are named, dated and found.
 */
import { looseSpelling } from './spelling.ts';
import type { TextYears } from './types';
import { unicodeSearchFold } from './unicodeSearch.ts';

// ── dates ───────────────────────────────────────────────────────────────────

const ordinal = (n: number): string => {
	const last = n % 100 > 10 && n % 100 < 14 ? 0 : n % 10;
	return `${n}${['th', 'st', 'nd', 'rd'][last] ?? 'th'}`;
};
/** The century of a year. The 8th century BCE, -8, is the years -800 to -701. */
const centuryOf = (year: number): number => (year > 0 ? Math.ceil(year / 100) : Math.floor(year / 100));
const opensCentury = (year: number): boolean => (year > 0 ? year % 100 === 1 : year % 100 === 0);
const closesCentury = (year: number): boolean => (year > 0 ? year % 100 === 0 : year % 100 === -1);

/** ‘1540–1541’, ‘c. 1330’, ‘16th century’, ‘4th century BCE – 3rd century CE’; nothing if undated.
 *  Lists write ‘c.’ for the century: ‘4th c. BCE – 3rd c. CE’. */
export function yearsText({ from, to, circa }: TextYears, century = 'century'): string {
	if (from === null || to === null) return '';
	const era = (year: number, isLast: boolean) => (year < 0 ? ' BCE' : from < 0 || (isLast && to < 1000) ? ' CE' : '');
	const about = circa ? 'c. ' : '';
	if (from === to) return about + Math.abs(from) + era(from, true);
	if (from < 0 && to > 0)
		return opensCentury(from) && closesCentury(to)
			? `${ordinal(-centuryOf(from))} ${century} BCE – ${ordinal(centuryOf(to))} ${century} CE`
			: `${about}${-from} BCE – ${to} CE`;
	const [first, last] = [from, to].map((year) => Math.abs(centuryOf(year)));
	if (opensCentury(from) && closesCentury(to))
		return `${first === last ? '' : `${ordinal(first)}–`}${ordinal(last)} ${century}${era(to, true)}`;
	return `${about}${Math.abs(from)}–${Math.abs(to)}${era(to, true)}`;
}

/** A year on an axis: ‘500 BCE’, ‘1 CE’, ‘1200’. */
export const yearLabel = (year: number): string => (year < 0 ? `${-year} BCE` : year < 1000 ? `${year} CE` : String(year));

/** Whether a text dates a word before another one does: by the year by which it surely was written,
 *  and by the first possible one. Every date is earlier than none. */
export const isEarlier = (a: TextYears, b: TextYears): boolean =>
	a.to !== null && (b.to === null || a.to < b.to || (a.to === b.to && a.from! < b.from!));

/** Round years to mark on an axis, at least `gap` pixels from each other. */
export function yearMarks(from: number, to: number, width: number, gap = 64): number[] {
	const step = [10, 20, 50, 100, 200, 500, 1000].find((years) => (years / (to - from)) * width >= gap) ?? 1000;
	const marks: number[] = [];
	for (let year = Math.ceil(from / step) * step; year <= to; year += step) marks.push(year || 1); // there is no year 0
	return marks;
}

// ── kinds ───────────────────────────────────────────────────────────────────

/** What a text is, and the group in which a search has it. */
const KINDS: Record<string, { name: string; group: string }> = {
	text: { name: '', group: 'Works' },
	commentary: { name: 'commentary', group: 'Commentaries' },
	inscription: { name: 'inscription', group: 'Inscriptions' },
	corpus: { name: 'collection', group: 'Collections and genres' },
	genre: { name: 'genre', group: 'Collections and genres' },
	lexicon: { name: 'dictionary', group: 'Dictionaries and grammars' },
	grammar: { name: 'grammar', group: 'Dictionaries and grammars' },
	poetics: { name: 'poetics', group: 'Dictionaries and grammars' }
};
/** The kind of a text, unless its title says it: ‘inscription’, but nothing for a work. */
export function kindOf({ kind, title }: { kind: string; title: string }): string {
	const name = KINDS[kind]?.name ?? kind;
	return title.toLowerCase().includes(name.slice(0, 7)) ? '' : name;
}
export const kindGroup = (kind: string): string => KINDS[kind]?.group ?? 'Works';
export const KIND_GROUPS = [...new Set(Object.values(KINDS).map(({ group }) => group))];

// ── names ───────────────────────────────────────────────────────────────────

/** The ways in which people type a name: rigveda and rgveda for R̥gveda, shakuntala for Śakuntalā. The
 *  vowel r̥ is also written ṛ, which after another vowel is the consonant of Hindi and Bengali. */
export const spellings = (name: string): string[] => {
	const vocalic = name.normalize('NFD').replace(/([rl])\u0325|(?<![aeiou]\p{M}*)(r)\u0323/giu, '$1$2i');
	return [unicodeSearchFold(name), unicodeSearchFold(vocalic), looseSpelling(name), looseSpelling(vocalic)];
};

/**
 * Finds a name by its beginning, by that of one of its words, or by any three letters in it, since
 * many titles are compounds: ‘sakuntala’ is in Abhijñānaśākuntala.
 */
export function namesLike(typed: string): (name: string) => boolean {
	const wanted = [...new Set([unicodeSearchFold(typed.trim()), looseSpelling(typed)])].filter(Boolean);
	const known = new Map<string, string[]>();
	return (name) => {
		let forms = known.get(name);
		if (!forms) known.set(name, (forms = spellings(name)));
		return wanted.some((part) =>
			part.length > 2 ? forms.some((form) => form.includes(part)) : forms.slice(0, 2).some((form) => ` ${form}`.includes(` ${part}`))
		);
	};
}
