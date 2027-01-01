/** server/firstWords.ts — the files with the first words of a list (firstWords.ts says what for). */
import { deflateRawSync } from 'node:zlib';
import { LISTED, listFile } from '$lib/firstWords';
import { fetchLemmaList, findWords } from '$lib/query';
import type { Lemma } from '$lib/types';
import { NO_SEARCH } from '$lib/wordSearch';
import { answerHere } from './answers';

answerHere();

const packed = (words: Lemma[]) => deflateRawSync(JSON.stringify(listFile(words)), { level: 9 });

/** Those of all words, or of the words from one source. */
export const listBegins = async ({ of, start }: { of?: string; start?: number }): Promise<Buffer> =>
	packed((await findWords(NO_SEARCH, { of, start, order: 'origin', offset: 0, limit: LISTED })).rows);

/** Those that are cited from a text. */
export const textBegins = async (textId: string): Promise<Buffer> =>
	packed((await fetchLemmaList({ mode: 'reflexes', textId, params: {}, withOrigin: true })).rows);
