/**
 * server/answers.ts — answers the questions of src/lib/query.ts while the site is built.
 *
 * In the browser they go to a thread that reads the packed database (src/lib/engine.ts). Here the
 * same tables lie on disk in one file, and SQLite answers ten times as fast. That covers everything
 * about single words; the searches of whole lists (`select`, `tally`, `pluck`) are for the browser.
 */
import { answerWith } from '$lib/db.svelte';
import { readVarints } from '$lib/dbCodec';
import type { Alignments, Cells } from '$lib/engine';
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

function alignments(rids: number[]): Alignments {
	const found = rows<{ rid: number; segs: Uint8Array }>(`SELECT rid, segs FROM alignment WHERE rid IN ${IN_JSON}`, [JSON.stringify(rids)]);
	const lists = new Map(found.map(({ rid, segs }) => [rid, readVarints(segs)]));
	const starts = new Uint32Array(rids.length + 1);
	rids.forEach((rid, i) => (starts[i + 1] = starts[i] + (lists.get(rid)?.length ?? 0)));
	const values = rids.flatMap((rid) => lists.get(rid) ?? []);
	const ids = [...new Set(values)].sort((a, b) => a - b);
	const place = new Map(ids.map((id, i) => [id, i]));
	const pairs = rows<Alignments['pairs'][number]>(`SELECT id, etymon, reflex, change FROM align_pair WHERE id IN ${IN_JSON} ORDER BY id`, [JSON.stringify(ids)]);
	return { starts, members: Uint32Array.from(values, (id) => place.get(id)!), pairs };
}

/** From now on, the questions of src/lib/query.ts are answered here. */
export const answerHere = (): void =>
	answerWith({ query: rows, cells, alignments, ids: (rids: number[]) => rids.map(idOf), find: currentRid, expect: () => null });
