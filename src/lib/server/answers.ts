/**
 * server/answers.ts — answers the questions of src/lib/query.ts while the site is built.
 *
 * In the browser they go to a thread that reads the packed database (src/lib/engine.ts). Here the
 * same tables lie on disk in one file, and SQLite answers ten times as fast. That covers everything
 * about single words; the searches of whole lists (`select`, `tally`, `pluck`) are for the browser.
 */
import { answerWith } from '$lib/db.svelte';
import type { Cells } from '$lib/engine';
import { currentRid, getDb, idOf, once } from './db';

const statement = (sql: string) => once(`statement ${sql}`, () => getDb().prepare(sql));
const rows = <T>(sql: string, params: unknown[] = []): T[] => statement(sql).all(...params) as T[];
const IN_JSON = '(SELECT value FROM json_each(?))';

/** The columns of a table with packed lists in them. */
const packed = (table: string) =>
	once(`packed columns of ${table}`, () => new Set(rows<{ name: string }>("SELECT name FROM pragma_table_info(?) WHERE type = 'BLOB'", [table]).map(({ name }) => name)));

function cells(table: string, rids: number[], columns: string[]): Cells {
	const found = rows<Record<string, never>>(`SELECT ${columns.join(', ')} FROM ${table} WHERE rid IN ${IN_JSON} ORDER BY rid`, [JSON.stringify(rids)]);
	return Object.fromEntries(
		columns.map((name) => {
			const column = found.map((row) => row[name]);
			if (!packed(table).has(name)) return [name, column];
			const blobs = column as (Uint8Array | null)[];
			const starts = new Uint32Array(blobs.length + 1);
			blobs.forEach((blob, i) => (starts[i + 1] = starts[i] + (blob?.length ?? 0)));
			const bytes = new Uint8Array(starts[blobs.length]);
			blobs.forEach((blob, i) => blob && bytes.set(blob, starts[i]));
			return [name, { starts, bytes }];
		})
	);
}

/** From now on, the questions of src/lib/query.ts are answered here. */
export const answerHere = (): void =>
	answerWith({ query: rows, cells, ids: (rids: number[]) => rids.map(idOf), find: currentRid, expect: () => null });
