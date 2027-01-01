/**
 * outcomeMarks.ts — what stands on a map that shows what became of an old sound in each language. What a
 * whole region has stands once in the middle of it, in large letters; beside the name of a language stands
 * only what else is usual there.
 */
import type { MapMark, RegionWord } from './components/AreaMap.svelte';
import { regionsFor } from './mapPaint';
import type { LanguageListRow } from './types';

export interface Outcome {
	id: string;
	long: number;
	lat: number;
	language: LanguageListRow;
	/** what is usual in it, the most frequent first */
	has: string[];
	/** neighbours with the same number are one region */
	group: number;
	fill: string;
	ink: string;
}

const LONGEST = 21;
const cut = (name: string) => (name.length > LONGEST ? `${name.slice(0, LONGEST - 1).trimEnd()}…` : name);

/** `inkOf` is the colour of what is most frequent in a language, for the letters of its whole region. */
export function outcomeMarks<Language extends Outcome>(
	languages: Language[],
	inkOf: (language: Language) => string
): { marks: (Language & MapMark)[]; regions: RegionWord[] } {
	const regions = regionsFor(languages, ({ group }) => group);
	/** those with no neighbour that has the same */
	const alone = new Set(regions.flatMap(({ areas: [first, ...others] }) => (others.length ? [] : [languages[first].id])));
	return {
		marks: languages.map((one) => {
			const [, name, , , , words] = one.language;
			const more = one.has.length > 1 || alone.has(one.id) ? one.has.slice(0, 2).join(' ~ ') : '';
			const parts = more ? ([`${cut(name)} `, more, ''] as MapMark['parts']) : null;
			const text = more ? `${cut(name)} ${more}` : cut(name);
			return { ...one, text, parts, words, size: 13, ink: '--muted', accent: one.ink, quiet: !more };
		}),
		regions: regions
			.filter(({ areas }) => areas.length > 1)
			.map(({ areas, middle }) => {
				const language = languages[areas[0]];
				return { at: middle, text: language.has[0], size: Math.min(34, 13 + 4 * Math.sqrt(areas.length)), ink: inkOf(language) };
			})
	};
}
