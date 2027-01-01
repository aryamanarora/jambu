// Where the files of the sound laws are. scripts/build_laws.mjs puts each version of a family into a folder of its own.

import { base } from '$app/paths';

/** For each family that has laws its current folder, its languages that have some, and the languages of the dictionary that the laws lead from and to. */
type Index = Record<string, { folder: string; languages: string[]; from: string[]; to: string[] }>;
/** static/laws/index.json by way of vite.config.ts; null while developing */
declare const __JAMBU_LAWS__: Index | null;
export const LAW_INDEX = __JAMBU_LAWS__;

let index: Promise<Index> | undefined;
export const lawFolder = async (family: string): Promise<string> => {
	index ??= LAW_INDEX ? Promise.resolve(LAW_INDEX) : fetch(`${base}/laws/index.json`, { cache: 'no-cache' }).then((r) => r.json());
	return `laws/${(await index)[family].folder}`;
};
