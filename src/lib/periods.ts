/**
 * periods.ts — when the old languages were written down, for words whose own texts are not dated.
 * The years are rough, and negative before our era. Those of Ashoka's inscriptions, the documents of
 * Niya, the Sigiri graffiti and the early modern texts are the dates of the texts that Jambu has
 * their words from. The Iranian ones follow the Encyclopaedia Iranica (“Iran vi. Iranian languages
 * and scripts”, “Central Asia xiii. Iranian languages”), and the rest what handbooks usually say.
 */
import type { TextDates } from './types';

type Years = [from: number, to: number];

const PERIODS: Record<string, Years> = {
	Av: [-1200, -500],
	OPers: [-520, -330],
	Parth: [-100, 800],
	MPrs: [200, 900],
	Pahl: [200, 900],
	Bactr: [100, 800],
	Sogd: [300, 1000],
	Khot: [400, 1000],
	Tumsh: [600, 1000],
	Chvar: [1100, 1300], // nearly all its words are glosses in Arabic books

	Pa: [-400, 500], // the canon and its commentaries
	As: [-254, -237],
	Dhp: [-100, 400],
	KharI: [-100, 300],
	NiDoc: [201, 300],
	Pk: [1, 1200],
	jmag: [-300, 500],
	jmh: [300, 900],
	BHSk: [1, 700],
	Ap: [500, 1300],

	OSi: [701, 1000],
	OB: [950, 1300],
	OM: [1100, 1450],
	OG: [1150, 1500],
	OMarw: [1200, 1600],
	OH: [1270, 1700],
	OMth: [1300, 1500],
	OA: [1300, 1600],
	OP: [1469, 1700],
	OAw: [1540, 1574],
	MB: [1400, 1800],
	OK: [1100, 1500],
	OOr: [1050, 1300],
	OMd: [1190, 1500],

	pampa: [900, 1000],
	OTelugu: [600, 1100],
	OMal: [800, 1300]
};

/** The years of an old language, if they are known; Sanskrit has no such limits. */
export const periodOf = (language: string): Years | undefined => PERIODS[language];
/** Those of the texts that dictionaries cite Sanskrit words from. */
export const SANSKRIT: Years = [-1500, 1700];

/** Sanskrit has a tag for the texts in which a word is first found. */
const STAGES: [tag: string, name: string, years: Years][] = [
	['RV', 'Rigveda', [-1500, -1000]],
	['AV', 'Atharvaveda', [-1200, -800]],
	['Early-Vedic', 'Vedic', [-1200, -500]],
	['Late-Vedic', 'Late Vedic', [-600, -200]],
	['Epic', 'Epics', [-400, 400]],
	['Classical', 'Classical Sanskrit', [100, 800]],
	['Medieval', 'Medieval Sanskrit', [800, 1700]]
];

/** The time of a word, and the name of its language or texts; null if nothing says when it was. The
 *  earliest text that a dictionary cites it from says it best. */
export function dated(
	word: { language_id: string; tags?: string | null },
	language: string,
	cited?: TextDates
): { name: string; from: number; to: number; text?: true } | null {
	const text = cited?.texts[0];
	if (text && text.to !== null) return { name: text.title, from: text.from!, to: text.to, text: true };
	const known = PERIODS[word.language_id];
	if (known) return { name: language, from: known[0], to: known[1] };
	if (word.language_id !== 'Sk' && word.language_id !== 'Indo-Aryan') return null;
	const tags = (word.tags ?? '').split(/\s+/);
	const stage = STAGES.find(([tag]) => tags.includes(tag));
	return stage ? { name: stage[1], from: stage[2][0], to: stage[2][1] } : null;
}
