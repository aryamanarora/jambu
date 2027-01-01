// wordLaws.ts — what the sound laws say about a word, for its page. The laws are a program of their
// own, which loads only when somebody asks for it.

/** The languages of each family that have laws, by way of vite.config.ts; null while developing. */
declare const __JAMBU_LAWS__: Record<string, { languages: string[] }> | null;
/** Do sound laws lead to this language? */
export const hasLaws = (language: string): boolean => Object.values(__JAMBU_LAWS__ ?? {}).some(({ languages }) => languages.includes(language));

/** The part of the page that shows them, and how many words they explain; null if no laws lead to or from the word. */
export async function lawsOf(word: string) {
	const [{ derivationsOf }, { default: WordLaws }] = await Promise.all([import('./laws/site'), import('./components/laws/WordLaws.svelte')]);
	const words = (await derivationsOf(word)).flatMap(({ cols }) => cols.flatMap(({ words }) => words));
	return words.length ? { WordLaws, note: `${words.filter(({ r }) => r.ok).length} of ${words.length} words regular` } : null;
}
