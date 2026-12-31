/** server/commonMeaning.ts — what a headword means whose dictionary gives no meaning: that of the words from it. */

/** Notes of the sources, which stand among the meanings. */
const REFERENCE = /[.,;]?\s*\bDEDS?\b.*$/;
const NO_MEANING = /^(id|etc|do|same|esp|cf|prob|perh|see|curated dialect correspondence)\b/i;
const LONGEST = 30;

/** The meanings of a gloss, without what is in brackets. */
function meaningsOf(gloss: string): string[] {
	const bare = gloss.replace(REFERENCE, '').replace(/\([^()]*\)|\[[^[\]]*\]/g, ' ');
	return bare
		.split(/[,;]/)
		.map((part) => part.replace(/\s+/g, ' ').trim().replace(/[.?!]+$/, ''))
		.filter((part) => /\p{L}/u.test(part) && part.length <= LONGEST && !NO_MEANING.test(part));
}
const bareForm = (meaning: string) => meaning.toLowerCase().replace(/^(to be|to|an?|the) /, '');

/** The meaning that most languages have, and a second one if it is almost as common. What a gloss names
 *  first counts a little more. */
export function commonMeaning(words: { language: number; gloss: string }[]): string {
	const votes = new Map<string, { languages: Map<number, number>; forms: Map<string, number> }>();
	for (const { language, gloss } of words)
		meaningsOf(gloss).forEach((meaning, i) => {
			const key = bareForm(meaning);
			const { languages, forms } = votes.get(key) ?? votes.set(key, { languages: new Map(), forms: new Map() }).get(key)!;
			languages.set(language, Math.max(languages.get(language) ?? 0, 1 / (1 + 0.15 * i)));
			forms.set(meaning, (forms.get(meaning) ?? 0) + 1);
		});
	const [first, second] = [...votes.values()]
		.map(({ languages, forms }) => ({
			votes: [...languages.values()].reduce((sum, vote) => sum + vote, 0),
			languages: languages.size,
			form: [...forms].reduce((best, form) => (form[1] > best[1] ? form : best))[0]
		}))
		.sort((a, b) => b.votes - a.votes);
	if (!first) return '';
	return second && second.languages > 1 && second.votes >= first.votes * 0.6 ? `${first.form}, ${second.form}` : first.form;
}
