/** grammar.ts — the tags of a word in a dense list. */
import { tagCategory, tagLabel } from './tags';

const ofKind = (tags: string | null, ...kinds: string[]) =>
	(tags ?? '').split(/\s+/).filter((tag) => tag && kinds.includes(tagCategory(tag)));

/** Says something about how the data was put together. */
const NOT_GRAMMAR = 'etymology-group';

/** The grammar of a word as dictionaries print it: ‘f.’, ‘adj.’, ‘tr.’, with the full names. */
export function grammarOf(tags: string | null): { short: string; full: string }[] {
	const own = ofKind(tags, 'gender', 'grammatical');
	const gender = ofKind(tags, 'gender').length > 0;
	return own
		.filter((tag) => tag !== NOT_GRAMMAR && !(tag === 'noun' && gender) && !(tag === 'verb' && (own.includes('tr') || own.includes('intr'))))
		.map((tag) => {
			const full = tagLabel(tag);
			return { short: full !== tag && /^[a-z]{1,6}$/.test(tag) ? `${tag}.` : full, full };
		});
}

/** The dialects that have a word, which for an inscription are its places. */
export const dialectsOf = (tags: string | null): string[] => ofKind(tags, 'dialect').map(tagLabel);
