// wordLaws.ts — what the sound laws say about a word, for its page. The laws are a program of their
// own, which loads only when somebody asks for it.

/** The part of the page that shows them, and how many words they explain; null if no laws lead to or from the word. */
export async function lawsOf(word: string) {
	const [{ derivationsOf }, { default: WordLaws }] = await Promise.all([import('./laws/site'), import('./components/laws/WordLaws.svelte')]);
	const words = (await derivationsOf(word)).flatMap(({ cols }) => cols.flatMap(({ words }) => words));
	return words.length ? { WordLaws, note: `${words.filter(({ r }) => r.ok).length} of ${words.length} words regular` } : null;
}
