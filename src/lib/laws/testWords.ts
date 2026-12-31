// Which words of the dictionary the laws are tested on, and how they are written for the laws. The
// build (scripts/build_laws.mjs) asks this for whole languages, a word's page for one old word.

import { newWord, type Head, type Language, type Word } from './language.ts';

/** What the lab has to know about a word of the dictionary. */
export type Entry = {
	id: string;
	word: string;
	/** this and the notes without markup */
	gloss: string;
	notes: string;
	tags: string;
	sources: { id: string; name: string }[];
};
/**
 * How an old word is written for the laws, or null if they cannot be tried on it. `read` is its row in the
 * file that says how the old words of a family are read, if the family has one.
 */
export type OldSpelling = (word: string, read?: Record<string, string>) => (Pick<Head, 'form' | 'root' | 'next'> & { stem?: boolean }) | null;

const same = (a: string, b: string) => a.normalize('NFD') === b.normalize('NFD');
const tagged = (e: Entry, tag: string) => e.tags.split(' ').includes(tag);

/** An old word, or null where the dictionary has an entry without one that the laws can read. */
export function headOf(e: Entry, spell: OldSpelling, read?: Record<string, string>): Head | null {
	const old = /^[*?\s]*$/.test(e.word) ? null : spell(e.word, read);
	return old && { id: e.id, stem: false, ...old, source: same(e.word, old.form) ? '' : e.word, gloss: e.gloss.replace(/^[;,\s]+/, ''), star: e.word.startsWith('*') };
}

/**
 * A test word, or null: loans do not have to follow the laws, and a part of a word cannot show
 * whether it does. `skip` names sources whose words are really those of another language, `only` the
 * sources that a family is tested on.
 */
export function wordOf(e: Entry, head: Head, lang: Language, { skip = [], only }: { skip?: string[]; only?: string[] } = {}): Word | null {
	if (tagged(e, 'loanword') || e.sources.some((s) => skip.includes(s.id)) || (only && !e.sources.some((s) => only.includes(s.id)))) return null;
	const form = lang.spell(e.word, e.sources[0]?.id);
	if (!form) return null;
	const whole = lang.whole(e.word);
	return {
		id: e.id, head, form, ...(whole ? { whole } : {}), source: whole || same(e.word, form) ? '' : e.word, gloss: e.gloss, note: e.notes.replace(/\s+/g, ' ').trim().slice(0, 220),
		ref: e.sources.map((s) => s.name).join(', '), crossed: tagged(e, 'contaminated')
	};
}

/** The same word of the same old word from several sources is one test word. */
export function merge(words: Word[]): Word[] {
	const first = new Map<string, Word>();
	for (const w of words) {
		const key = w.head.id + ' ' + newWord(w), was = first.get(key);
		if (!was) first.set(key, w);
		else {
			was.ref = [...new Set([...was.ref.split(', '), ...w.ref.split(', ')])].filter(Boolean).join(', ');
			was.given ??= w.given;
		}
	}
	return [...first.values()];
}
