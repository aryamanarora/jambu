/** pageFiles.ts — reads the files that stand beside the pages: lists that a page needs as a whole. */
import { inflateSync, strFromU8 } from 'fflate';
import { base } from '$app/paths';
import { once } from './once';

async function fetched(path: string): Promise<Response> {
	const response = await fetch(`${base}/${path}`);
	if (!response.ok) throw new Error(`${path} could not be fetched (${response.status}).`);
	return response;
}

/** A file with text. */
export const textFile = async (path: string): Promise<string> => (await fetched(path)).text();

/** A file with packed JSON. */
export async function packedFile<T>(path: string): Promise<T> {
	const file = new Uint8Array(await (await fetched(path)).arrayBuffer());
	return JSON.parse(strFromU8(inflateSync(file)));
}

const files = new Map<string, () => Promise<unknown>>();
/** A file with JSON that several pages ask for. */
export function pageFile<T>(path: string): Promise<T> {
	if (!files.has(path)) files.set(path, once(async () => (await fetched(path)).json()));
	return files.get(path)!() as Promise<T>;
}
