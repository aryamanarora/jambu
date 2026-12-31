const LOAN_TAG = /^(loanword$|borrowing$|loan:|borrowed:)/;
/** Does a tag say that a word is a loan? */
export const isLoanTag = (tag: string): boolean => LOAN_TAG.test(tag);

/** Whether a word list must say that a word is a loan: it is linked as borrowed, and its own tags do
 *  not say so already. (`loan-source` marks the opposite, a word that others borrowed.) */
export function isUntaggedLoan(word: { relation?: string | null; tags?: string | null }): boolean {
	return word.relation === 'borrowed' && !(word.tags ?? '').split(/\s+/).some(isLoanTag);
}
