/**
 * pack_site_db.mjs — cut the site database into the files the browser reads.
 *
 *     node scripts/pack_site_db.mjs SITE.db OUTPUT_DIR
 *
 * The output is a `boot` file, which every visit loads, and a few numbered volumes that are only
 * read in small ranges. A block is a run of pages of one table, regrouped by column (see
 * src/lib/pageCodec.ts) and deflated. `boot` starts with a directory: where each block is, and
 * the keys from the inner pages of every table. Behind it come the blocks that nearly every page
 * needs. Public ids are hashes, which do not compress, so each row of `ids` becomes a small block
 * of its own that the browser reads directly instead of through SQL. The directory name is a hash
 * of the contents, so its files never change.
 *
 * `pack.json` in the output directory names the current files; vite.config.ts bakes it into the
 * site at build time.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { volumeFile } from '../src/lib/pack.ts';
import { decodePages, encodePages } from '../src/lib/pageCodec.ts';

/** Loaded with every visit: small, and needed by nearly every page. */
const BOOT_TABLES = /^(sqlite_schema|meta|languages|mask_clades|text_kinds|text_formats|corr_seg)$/;
/** Tables numbered by use: the first pages, which most words need, come with every visit too. */
const BOOT_PAGES = { tags: 3, references: 5, cogsets: 2 };
/** Not needed by most visits, so even their keys are only fetched when a query needs them. */
const COLD_TABLES = /^(aliases(_misc)?|spellings|(word|gloss|note)_lex)$/;
/** All but the first page of these keys, a few bytes that spare every first search one request after another. */
const SEARCHED_TABLES = /^(spellings|(word|gloss)_lex)$/;
/** Read directly, one block per row, instead of as pages. */
const FLAT_TABLE = 'ids';
/** Compressed size to aim for. Tables that lists read from end to end get larger blocks. */
const goalFor = (table) => (/^(lem_core|heads)$/.test(table) ? 16_000 : 9_000);
const MAX_PAGES = 64;
const VOLUME = 2_500_000;
/** Same as PACK_FORMAT in src/lib/pack.ts. */
const FORMAT = 1;
/** Pages per job: enough that the shorter last block of each job does not matter. */
const JOB = 512;
const [INNER, LEAF, SPILL, FLAT] = [0, 1, 2, 3];

if (isMainThread) await main();
else work();

// ── compressing blocks, on every core ──────────────────────────────────────

function work() {
	const { shared, pageSize } = workerData;
	const file = Buffer.from(shared);
	const page = (n) => file.subarray((n - 1) * pageSize, n * pageSize);
	const measure = (b) => deflateRawSync(b, { level: 5 }).length;
	const deflate = (b) =>
		[9, 8]
			.map((memLevel) => deflateRawSync(b, { level: 9, memLevel }))
			.reduce((a, c) => (c.length < a.length ? c : a));
	parentPort.on('message', ({ pages, goal }) => {
		const blocks = [];
		let raw = 0;
		let perBlock = 4;
		for (let i = 0; i < pages.length; ) {
			let count = Math.min(perBlock, pages.length - i);
			let packed;
			let encoded;
			for (let attempt = 0; ; attempt++) {
				encoded = encodePages(Buffer.concat(pages.slice(i, i + count).map(page)), pageSize, measure);
				packed = deflate(encoded);
				const better = Math.max(1, Math.min(MAX_PAGES, pages.length - i, Math.round((count * goal) / packed.length)));
				perBlock = better;
				if (attempt === 1 || Math.abs(better - count) / count < 0.25) break;
				count = better;
			}
			const check = decodePages(new Uint8Array(inflateRawSync(packed)), pageSize);
			if (check.length !== count * pageSize) throw new Error('a block does not unpack to its pages');
			// the browser makes no more room than that
			if (encoded.length > count * pageSize + 1) throw new Error('a block is larger than its pages');
			if (encoded[0] === 0) raw++;
			blocks.push({ count, bytes: packed });
			i += count;
		}
		parentPort.postMessage({ blocks, raw });
	});
}

async function compress(jobs, workerOptions) {
	const results = new Array(jobs.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(jobs.length, availableParallelism()) }, () => {
			const worker = new Worker(fileURLToPath(import.meta.url), workerOptions);
			return new Promise((resolve, reject) => {
				let current;
				const step = () => {
					if (next === jobs.length) {
						resolve(worker.terminate());
						return;
					}
					current = next++;
					worker.postMessage(jobs[current]);
				};
				worker.on('error', reject);
				worker.on('message', (result) => {
					results[current] = result;
					step();
				});
				step();
			});
		})
	);
	return results;
}

// ── the file ───────────────────────────────────────────────────────────────

async function main() {
	const { default: Database } = await import('better-sqlite3');
	const [source, target] = process.argv.slice(2);
	if (!source || !target) throw new Error('usage: pack_site_db.mjs SITE.db OUTPUT_DIR');

	const bytes = readFileSync(source);
	const shared = new SharedArrayBuffer(bytes.length);
	const file = Buffer.from(shared);
	bytes.copy(file);
	const pageSize = file.readUInt16BE(16) === 1 ? 65536 : file.readUInt16BE(16);
	const pageCount = file.length / pageSize;
	if (file[20]) throw new Error('reserved bytes per page are not supported');
	const page = (n) => file.subarray((n - 1) * pageSize, n * pageSize);

	const varint = (b, at) => {
		let v = 0;
		for (let i = 0; i < 8; i++) {
			const x = b[at++];
			v = v * 128 + (x & 127);
			if (x < 128) return [v, at];
		}
		return [v * 256 + b[at++], at];
	};

	/** SQLite leaves old bytes in the unused middle of a page; blank them so they cost nothing. */
	const blankGap = (n) => {
		const b = page(n);
		const h = n === 1 ? 100 : 0;
		const cells = h + (b[h] === 5 || b[h] === 2 ? 12 : 8) + 2 * b.readUInt16BE(h + 3);
		b.fill(0, cells, b.readUInt16BE(h + 5) || 65536);
	};

	/** Every page of one b-tree: inner pages, leaves in key order, and spilled content. */
	const walk = (root) => {
		const inner = [];
		const leaves = [];
		const overflow = [];
		const spill = (b, at, payload, isTable) => {
			const max = isTable ? pageSize - 35 : Math.floor(((pageSize - 12) * 64) / 255) - 23;
			if (payload <= max) return;
			const min = Math.floor(((pageSize - 12) * 32) / 255) - 23;
			const surplus = min + ((payload - min) % (pageSize - 4));
			const local = surplus <= max ? surplus : min;
			for (let next = b.readUInt32BE(at + local); next; next = page(next).readUInt32BE(0)) overflow.push(next);
		};
		const visit = (n) => {
			const b = page(n);
			const h = n === 1 ? 100 : 0;
			const type = b[h];
			const isInner = type === 5 || type === 2;
			if (!isInner && type !== 13 && type !== 10) throw new Error(`page ${n} is not a b-tree page`);
			(isInner ? inner : leaves).push(n);
			for (let i = 0; i < b.readUInt16BE(h + 3); i++) {
				let at = b.readUInt16BE(h + (isInner ? 12 : 8) + 2 * i);
				if (isInner) {
					visit(b.readUInt32BE(at));
					at += 4;
				}
				if (type === 5) continue;
				let payload;
				[payload, at] = varint(b, at);
				if (type === 13) at = varint(b, at)[1];
				spill(b, at, payload, type === 13);
			}
			if (isInner) visit(b.readUInt32BE(h + 8));
		};
		visit(root);
		return { inner, leaves, overflow };
	};

	/** An inner page of a table: its child pages, and the last key in each but the last of them. */
	const keysOf = (n) => {
		const b = page(n);
		const children = [];
		const keys = [];
		for (let i = 0; i < b.readUInt16BE(3); i++) {
			const at = b.readUInt16BE(12 + 2 * i);
			children.push(b.readUInt32BE(at));
			keys.push(varint(b, at + 4)[0]);
		}
		children.push(b.readUInt32BE(8));
		return { page: n, children, keys };
	};

	const db = new Database(source, { readonly: true });
	const trees = [
		{ name: 'sqlite_schema', table: 'sqlite_schema', root: 1 },
		...db.prepare('SELECT name, tbl_name AS "table", rootpage AS root FROM sqlite_schema WHERE rootpage > 0 ORDER BY rootpage').all()
	];
	const flatRows = db.prepare(`SELECT data FROM ${FLAT_TABLE} ORDER BY rowid`).pluck().all();
	db.close();

	const seen = new Set();
	const rebuilt = []; // {page, children, keys}
	const jobs = []; // {tree, kind, pages, goal, boot}
	for (const [t, tree] of trees.entries()) {
		const { inner, leaves, overflow } = walk(tree.root);
		for (const n of [...inner, ...leaves, ...overflow]) {
			if (seen.has(n)) throw new Error(`page ${n} belongs to two trees`);
			seen.add(n);
		}
		for (const n of [...inner, ...leaves]) blankGap(n);
		tree.leaf = page(leaves[0])[leaves[0] === 1 ? 100 : 0];
		if (tree.name === FLAT_TABLE) {
			tree.root = 0;
			jobs.push({ tree: t, kind: FLAT });
			continue;
		}
		const small = BOOT_TABLES.test(tree.table);
		const cold = COLD_TABLES.test(tree.table);
		const described = tree.leaf === 13 && !cold && tree.root !== 1;
		if (described) rebuilt.push(...inner.map(keysOf));
		const cut = (kind, list, boot) => {
			for (let i = 0; i < list.length; i += JOB)
				jobs.push({ tree: t, kind, pages: list.slice(i, i + JOB), goal: goalFor(tree.table), boot });
		};
		const early = !cold ? inner.length : SEARCHED_TABLES.test(tree.table) ? 1 : 0;
		if (!described) cut(INNER, inner.slice(0, early), true);
		if (!described) cut(INNER, inner.slice(early), false);
		cut(LEAF, leaves.splice(0, small ? Infinity : (BOOT_PAGES[tree.name] ?? 0)), true);
		cut(LEAF, leaves, false);
		cut(SPILL, overflow, small);
	}
	if (seen.size !== pageCount) throw new Error(`${pageCount - seen.size} pages belong to no table`);

	const paged = jobs.filter((job) => job.kind !== FLAT);
	const results = await compress(
		paged.map(({ pages, goal }) => ({ pages, goal })),
		{ workerData: { shared, pageSize } }
	);
	const blocks = []; // {tree, kind, pages, count, bytes}
	const report = new Map(trees.map((tree) => [tree.name, { blocks: 0, bytes: 0, raw: 0 }]));
	for (const job of jobs) {
		const line = report.get(trees[job.tree].name);
		const add = (block) => {
			blocks.push({ tree: job.tree, kind: job.kind, boot: !!job.boot, ...block });
			line.blocks++;
			line.bytes += block.bytes.length;
		};
		if (job.kind === FLAT) {
			for (const row of flatRows) add({ pages: [], count: 1, bytes: row });
			continue;
		}
		const result = results[paged.indexOf(job)];
		line.raw += result.raw;
		let i = 0;
		for (const { count, bytes } of result.blocks) add({ pages: job.pages.slice(i, (i += count)), count, bytes });
	}

	// ── volumes; the first is the boot file ───────────────────────────────────
	blocks.sort((a, b) => b.boot - a.boot); // stable, so tables stay in order
	const volumes = [[], []];
	let filled = 0;
	for (const block of blocks) {
		if (block.boot) {
			block.volume = 0;
			volumes[0].push(block.bytes);
			continue;
		}
		if (filled + block.bytes.length > VOLUME && filled) {
			volumes.push([]);
			filled = 0;
		}
		block.volume = volumes.length - 1;
		volumes.at(-1).push(block.bytes);
		filled += block.bytes.length;
	}

	// ── the directory; src/lib/pack.ts reads it ───────────────────────────────
	const head = [];
	const put = (v) => {
		while (v >= 128) {
			head.push((v % 128) | 128);
			v = Math.floor(v / 128);
		}
		head.push(v);
	};
	const signed = (v) => put(v >= 0 ? v * 2 : -v * 2 - 1);
	put(pageSize);
	put(pageCount);
	put(trees.length);
	for (const tree of trees) {
		const name = Buffer.from(tree.name);
		put(name.length);
		head.push(...name);
		put(tree.root);
		put(tree.leaf);
	}
	put(blocks.length);
	let previous = { tree: 0, volume: 0 };
	for (const b of blocks) {
		signed(b.tree - previous.tree);
		put(b.volume - previous.volume);
		put(b.kind);
		put(b.count);
		put(b.bytes.length);
		previous = b;
	}
	const putPages = (pages, from) => {
		for (const n of pages) {
			signed(n - from - 1);
			from = n;
		}
		return from;
	};
	let last = 0;
	for (const b of blocks) last = putPages(b.pages, last);
	put(rebuilt.length);
	last = 0;
	for (const inner of rebuilt) {
		last = putPages([inner.page], last);
		put(inner.children.length);
		putPages(inner.children, 0);
		inner.keys.forEach((key, i) => put(key - (inner.keys[i - 1] ?? 0)));
	}
	const directory = deflateRawSync(Buffer.from(head), { level: 9 });
	const length = Buffer.alloc(4);
	length.writeUInt32BE(directory.length);
	volumes[0].unshift(length, directory);
	const boot = Buffer.concat(volumes[0]);

	const hash = createHash('sha256').update(boot);
	for (const b of blocks) if (!b.boot) hash.update(b.bytes);
	const id = hash.digest('hex').slice(0, 12);
	mkdirSync(target, { recursive: true });
	for (const name of readdirSync(target))
		if (/^[0-9a-f]{12}$/.test(name)) rmSync(join(target, name), { recursive: true });
	mkdirSync(join(target, id));
	volumes.forEach((v, i) => writeFileSync(join(target, id, volumeFile(i)), Buffer.concat(v)));
	const total = volumes.flat().reduce((sum, b) => sum + b.length, 0);
	writeFileSync(join(target, 'pack.json'), JSON.stringify({ format: FORMAT, id, bootBytes: boot.length, bytes: total }) + '\n');

	const mb = (n) => `${(n / 1e6).toFixed(2)} MB`;
	for (const [name, r] of [...report].sort((a, b) => b[1].bytes - a[1].bytes))
		if (r.bytes > 100_000)
			console.log(`${name.padEnd(22)} ${mb(r.bytes).padStart(9)}  ${r.blocks} blocks${r.raw ? `, ${r.raw} of them plain` : ''}`);
	console.log(`boot: ${(directory.length / 1e3).toFixed(1)} KB of directory, ${blocks.filter((b) => b.boot).map((b) => `${trees[b.tree].name} ${(b.bytes.length / 1e3).toFixed(1)}`).join(', ')}`);
	console.log(`${id}: ${mb(total)} in ${blocks.length} blocks and ${volumes.length} volumes, ${(boot.length / 1e3).toFixed(0)} KB of it read on every visit (database ${mb(file.length)})`);
}
