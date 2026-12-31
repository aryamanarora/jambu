/**
 * tags.ts — what pages call each of the structured `tags` tokens, and the group they show it in: the
 * colour of its pill, and its place in the tag filter. Both come from the data, from the hand-edited
 * list cldf/tags.csv there. A new tag needs a row in that list and nothing here.
 */
export type TagCategory = 'gender' | 'grammatical' | 'source' | 'era' | 'dialect';

declare const __JAMBU_TAGS__: Record<string, [TagCategory, string]>;
/** The tags in use that the data names, from the database by way of vite.config.ts. */
const LISTED = new Map(Object.entries(typeof __JAMBU_TAGS__ === 'undefined' ? {} : __JAMBU_TAGS__));

/** A tag's group. What the data does not list is an attestation source, or belongs to a family of tags. */
export function tagCategory(tag: string): TagCategory {
	if (tag.startsWith('dialect:')) return 'dialect';
	// CDIAL derived-form markers: extension morphemes (ext:kk), the shared morpheme entries
	// (morpheme:extension) — all morphological
	if (tag.startsWith('ext:') || tag.startsWith('morpheme:')) return 'grammatical';
	return LISTED.get(tag)?.[0] ?? 'source';
}

/** Human-readable pill text. Dialect tokens carry their label after the final colon. */
export function tagLabel(tag: string): string {
	if (tag.startsWith('dialect:')) {
		const encoded = tag.slice(tag.lastIndexOf(':') + 1);
		try {
			return decodeURIComponent(encoded);
		} catch {
			return encoded;
		}
	}
	return LISTED.get(tag)?.[1] ?? tag;
}
