// Which words of the dictionary the laws are tested on, and how they are written for the laws. The
// build (scripts/build_laws.mjs) asks this for whole languages, a word's page for one old word.

import type { LanguageInfo } from './labState.svelte.ts';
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
export type OldSpelling = (word: string, read?: Record<string, string>) => (Pick<Head, 'form' | 'root' | 'next' | 'star'> & { stem?: boolean }) | null;

const same = (a: string, b: string) => a.normalize('NFD') === b.normalize('NFD');
const tagged = (e: Entry, tag: string) => e.tags.split(' ').includes(tag);

/**
 * An old word, or null where the dictionary has an entry without one that the laws can read. An entry
 * that is `not-reconstructed` only has the word of one of its languages at its head.
 */
export function headOf(e: Entry, spell: OldSpelling, read?: Record<string, string>): Head | null {
	const old = /^[*?\s]*$/.test(e.word) || tagged(e, 'not-reconstructed') ? null : spell(e.word, read);
	return old && { id: e.id, stem: false, star: e.word.startsWith('*'), ...old, source: same(e.word, old.form) ? '' : e.word, gloss: e.gloss.replace(/^[;,\s]+/, '') };
}

/** Whether an old word can show that the laws of its family hold. */
export const independent = (e: Entry, { omit }: { omit?: string }) => !omit || !tagged(e, omit);

const [byNumber, byLetter] = [{ numeric: true }, { ignorePunctuation: true }].map((how) => new Intl.Collator('en', how));
const numbered = (h: Head) => !h.id.startsWith('f_');
/** Old words as their dictionary numbers them, Turner's or the DEDR, and by the alphabet where they have no number. */
export const inOrder = (a: Head, b: Head) =>
	+numbered(b) - +numbered(a) || (numbered(a) ? byNumber.compare(a.id, b.id) : byLetter.compare(a.form, b.form));

/** The language under which the dictionary has the words. */
export const languageOf = (l: Pick<LanguageInfo, 'id' | 'code' | 'dialect'>) => l.dialect?.of ?? l.code ?? l.id;
/** What stands for a language of the dictionary of which several dialects are tested: the words that belong to none of them. */
export const mainOf = <T extends Pick<LanguageInfo, 'dialect'>>(tested: T[]): T | undefined => tested.find(({ dialect }) => dialect?.others) ?? tested[0];

/**
 * A test word, or null: loans do not have to follow the laws, and a part of a word cannot show
 * whether it does. `skip` names sources whose words are really those of another language, `only` the
 * sources that a family is tested on.
 */
export function wordOf(e: Entry, head: Head, lang: Language, { skip = [], only, dialect }: Pick<LanguageInfo, 'skip' | 'only' | 'dialect'> = {}): Word | null {
	if (tagged(e, 'loanword') || e.sources.some((s) => skip.includes(s.id)) || (only && !e.sources.some((s) => only.includes(s.id)))) return null;
	// the tag of a dialect: dialect:Bur:Berger-HZ:Hunza
	if (dialect && e.tags.split(' ').some((t) => t.startsWith(`dialect:${dialect.of}:`) && dialect.codes.includes(t.split(':')[2])) === !!dialect.others) return null;
	const form = lang.spell(e.word, e.sources[0]?.id);
	if (!form) return null;
	const whole = lang.whole(e.word);
	return {
		id: e.id, head, form, ...(whole ? { whole } : {}), source: whole || same(e.word, form) ? '' : e.word, gloss: e.gloss, note: e.notes.replace(/\s+/g, ' ').trim().slice(0, 220),
		ref: e.sources.map((s) => s.name).join(', '), crossed: tagged(e, 'contaminated'), flat: !!e.sources.length && e.sources.every((s) => lang.flat(s.id))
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
			was.flat &&= w.flat;
			was.given ??= w.given;
			was.old ??= w.old;
		}
	}
	return [...first.values()];
}
