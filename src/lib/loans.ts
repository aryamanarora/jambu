/** Whether a word list must say that a word is a loan: it is linked as borrowed, and its own tags do
 *  not say so already. (`loan-source` marks the opposite, a word that others borrowed.) */
export function isUntaggedLoan(word: { relation?: string | null; tags?: string | null }): boolean {
	return (
		word.relation === 'borrowed' &&
		!/(^|\s)(loanword|borrowing|loan:|borrowed:)/.test(word.tags ?? '')
	);
}
