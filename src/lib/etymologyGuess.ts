/** Minimum phonological similarity used by the Etymology Lab to count a form as supported. */
export const ETYMOLOGY_GUESS_THRESHOLD = 0.28;

export type GuessForm = {
	word: string;
	phonemic?: string | null;
	language_id?: string | null;
};

export type GuessEtymon<T> = {
	value: T;
	headword: string;
	reflexes: GuessForm[];
};

export type EtymologyGuess<T> = {
	value: T;
	similarity: number;
	matchedWord: string;
	matchedLanguageId: string | null;
};

const keys = new Map<string, number[]>();

/** The letters of a word, without accents, spaces, or punctuation. */
function soundKey(value: string): number[] {
	let key = keys.get(value);
	if (!key) {
		const letters = (value ?? '')
			.normalize('NFD')
			.toLocaleLowerCase()
			.replace(/[\p{M}\s*\-‐‑‒–—―'’ʔˀ.\xb7|()[\]{}\/\\]/gu, '');
		key = Array.from(letters, (letter) => letter.codePointAt(0)!);
		if (keys.size > 500_000) keys.clear();
		keys.set(value, key);
	}
	return key;
}

let row = new Uint16Array(256);

/** The edit distance of two words, or `cut` as soon as it cannot be less than that. */
function editDistance(a: number[], b: number[], cut: number): number {
	if (Math.abs(a.length - b.length) >= cut) return cut;
	if (row.length <= b.length) row = new Uint16Array(b.length * 2);
	for (let j = 0; j <= b.length; j++) row[j] = j;
	for (let i = 1; i <= a.length; i++) {
		const letter = a[i - 1];
		let diagonal = i - 1;
		let left = i;
		let least = i;
		row[0] = i;
		for (let j = 1; j <= b.length; j++) {
			const above = row[j];
			let cost = letter === b[j - 1] ? diagonal : diagonal + 1;
			if (left + 1 < cost) cost = left + 1;
			if (above + 1 < cost) cost = above + 1;
			diagonal = above;
			row[j] = left = cost;
			if (cost < least) least = cost;
		}
		if (least >= cut) return cut;
	}
	return Math.min(row[b.length], cut);
}

/**
 * Normalized edit similarity shared by the Lab and concept-page best guesses, times a weight.
 * Pairs that cannot be more similar than `floor` are given up early and score `floor` or less.
 */
export function soundSimilarity(left: string, right: string, weight = 1, floor = -1): number {
	const a = soundKey(left);
	const b = soundKey(right);
	if (!a.length || !b.length) return 0;
	const longest = Math.max(a.length, b.length);
	const score = (distance: number) => Math.max(0, 1 - distance / longest) * weight;
	let cut = longest + 1;
	if (floor >= 0) {
		cut = Math.max(0, Math.min(longest, Math.floor((1 - floor / weight) * longest)));
		while (cut <= longest && score(cut) > floor) cut++;
	}
	return score(editDistance(a, b, cut));
}

/**
 * Pick the closest etymon using the Lab's sound strategy: compare the form with the headword and
 * every attested reflex, discounting cross-language reflex matches to 82%. The caller controls
 * the candidate set; concept pages pass only etyma already attested for that concept.
 */
export function bestEtymologyGuess<T>(
	form: GuessForm,
	candidates: GuessEtymon<T>[],
	threshold = ETYMOLOGY_GUESS_THRESHOLD
): EtymologyGuess<T> | null {
	const formSound = form.phonemic || form.word;
	let best: EtymologyGuess<T> | null = null;
	const consider = (value: T, word: string, language: string | null, sound: string, weight: number) => {
		const similarity = soundSimilarity(formSound, sound, weight, best?.similarity);
		if (!best || similarity > best.similarity)
			best = { value, similarity, matchedWord: word, matchedLanguageId: language };
	};
	for (const { value, headword, reflexes } of candidates) {
		consider(value, headword, null, headword, 1);
		for (const { word, phonemic, language_id } of reflexes)
			consider(value, word, language_id ?? null, phonemic || word, language_id === form.language_id ? 1 : 0.82);
	}
	return best && (best as EtymologyGuess<T>).similarity >= threshold ? best : null;
}
