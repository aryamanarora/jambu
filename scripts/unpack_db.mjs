#!/usr/bin/env node
/**
 * Unpack a published database: node scripts/unpack_db.mjs [jambu.db.zst] [jambu.db]
 */
import { createReadStream, createWriteStream, mkdirSync, openSync, readSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { constants, createZstdDecompress } from 'node:zlib';

const input = process.argv[2] ?? '.dbwork/jambu.db.zst';
const output = process.argv[3] ?? '.dbwork/jambu.db';
mkdirSync(dirname(output), { recursive: true });
await pipeline(
	createReadStream(input),
	createZstdDecompress({ params: { [constants.ZSTD_d_windowLogMax]: 27 } }),
	createWriteStream(output)
);
const header = Buffer.alloc(16);
readSync(openSync(output, 'r'), header);
if (header.toString() !== 'SQLite format 3\0') throw new Error(`${input} did not unpack to a SQLite database`);
const mb = (file) => `${(statSync(file).size / 1e6).toFixed(2)} MB`;
console.log(`Unpacked ${input} (${mb(input)}) -> ${output} (${mb(output)})`);
