// wordLaws.ts — what the sound laws say about a word, for its page. The laws are a program of their
// own, which loads only when somebody asks for it.

import { LAW_INDEX } from './laws/folder';

/** Do sound laws lead from the words of one language to those of any of the others? */
export const lawsLead = (from: string, others: string[]): boolean =>
	!LAW_INDEX || Object.values(LAW_INDEX).some((laws) => laws.from.includes(from) && laws.to.some((id) => others.includes(id)));

/** The laws of a word (null if none lead to or from it, and then its language if that has none yet) with the parts of a page that show them. */
export async function lawsOf(word: string) {
	const [{ wordLab, lawless, lawlessOf }, WordLaws, LawCard, WordSteps] = await Promise.all([
		import('./laws/site'),
		import('./components/laws/WordLaws.svelte'),
		import('./components/laws/LawCard.svelte'),
		import('./components/laws/WordSteps.svelte')
	]);
	const lab = await wordLab(word);
	return { lab, lawless, without: lab ? undefined : await lawlessOf(word), WordLaws: WordLaws.default, LawCard: LawCard.default, WordSteps: WordSteps.default };
}
export type Laws = Awaited<ReturnType<typeof lawsOf>>;
