/** pageFiles.ts — reads the files that stand beside the pages: lists that a page needs as a whole. */
import { inflateSync, strFromU8 } from 'fflate';
import { base } from '$app/paths';
import { once } from './once';

/** Fetches a file. Where the line fails it tries twice more, because a page without its file shows nothing. */
async function fetched<T>(path: string, read: (response: Response) => Promise<T>, pauses = [500, 2000]): Promise<T> {
	try {
		const response = await fetch(`${base}/${path}`);
		const { ok, status } = response;
		if (!ok) throw Object.assign(new Error(`${path} could not be fetched (${status}).`), { status });
		return await read(response);
	} catch (problem) {
		const [pause, ...later] = pauses;
		if (!pause || (problem as { status?: number }).status === 404) throw problem;
		await new Promise((done) => setTimeout(done, pause));
		return fetched(path, read, later);
	}
}

/** A file with text. */
export const textFile = (path: string): Promise<string> => fetched(path, (response) => response.text());

/** A file with packed JSON. */
export async function packedFile<T>(path: string): Promise<T> {
	const file = await fetched(path, (response) => response.arrayBuffer());
	return JSON.parse(strFromU8(inflateSync(new Uint8Array(file))));
}

const files = new Map<string, () => Promise<unknown>>();
/** A file with JSON that several pages ask for. */
export function pageFile<T>(path: string): Promise<T> {
	if (!files.has(path)) files.set(path, once(() => fetched(path, (response) => response.json())));
	return files.get(path)!() as Promise<T>;
}
