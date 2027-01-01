/**
 * server/wordPages.ts — the pages of words as they are finished with the site, and the files with the
 * words that they show. wordPage.ts says what is in them and reads them.
 */
import { deflateRawSync } from 'node:zlib';
import { askAbout, askDates, askEntry, askFamily, toFile, wordFileOf, type FiledPage, type WordPage } from '$lib/wordPage';
import { answerHere } from './answers';
import { allEntryIds, once } from './db';

answerHere();

/** The word itself, and all that is known about it. */
export async function wordPageHead(id: string): Promise<WordPage | null> {
	const entry = await askEntry(id);
	return entry && { entry, about: await askAbout(entry.id) };
}

const pagesByFile = () =>
	once('pages by word file', () => {
		const files = new Map<number, string[]>();
		for (const { entry } of allEntryIds()) {
			const n = wordFileOf(entry);
			files.set(n, [...(files.get(n) ?? []), entry]);
		}
		return files;
	});

export const wordFiles = (): number[] => [...pagesByFile().keys()];

export async function wordFile(n: number): Promise<Buffer | null> {
	const ids = pagesByFile().get(n);
	if (!ids) return null;
	const pages: FiledPage[] = [];
	for (const id of ids) {
		const entry = await askEntry(id);
		if (!entry) continue;
		const family = await askFamily(id);
		pages.push({ entry, about: await askAbout(id), family, dates: await askDates(family) });
	}
	return deflateRawSync(JSON.stringify(toFile(pages)), { level: 9 });
}
