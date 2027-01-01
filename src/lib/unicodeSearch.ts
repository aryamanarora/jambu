/**
 * Compatibility fold used by the optional relaxed search mode.
 *
 * NFKD expands compatibility characters (for example ʰ → h and full-width letters → ASCII),
 * while removing combining marks makes a query such as `amsa` match `áṁśa`. The two explicit
 * mappings cover Unicode glyph variants that normalization deliberately leaves distinct.
 */
export function unicodeSearchFold(value: string): string {
	return (value ?? '')
		.normalize('NFKD')
		.toLowerCase()
		.replace(/\p{M}/gu, '')
		.replaceAll('ɡ', 'g')
		.replaceAll('ı', 'i');
}

/** The words of a text, folded, each once. `gloss_lex` and `note_lex` list them for all meanings and notes:
 *  scripts/site_db.py finds them in the same way, and scripts/verify_site_db.mjs compares the two. */
export const foldedWords = (text: string): string[] => [...new Set(unicodeSearchFold(text).split(/[^\p{L}\p{N}]+/u))].filter(Boolean);

export function unicodeSearchIncludes(value: string, query: string, relaxed = false): boolean {
	return relaxed
		? unicodeSearchFold(value).includes(unicodeSearchFold(query))
		: value.toLocaleLowerCase().includes(query.toLocaleLowerCase());
}
