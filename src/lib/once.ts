/** Ask at most once and keep the answer, unless it fails. */
export function once<T>(ask: () => Promise<T>): () => Promise<T> {
	let answer: Promise<T> | null = null;
	return () => {
		if (!answer) {
			answer = ask();
			answer.catch(() => (answer = null));
		}
		return answer;
	};
}
