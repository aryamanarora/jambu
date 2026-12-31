#!/usr/bin/env node
/**
 * Compress the compact database into the file that a release publishes:
 *
 *     node scripts/pack_db.mjs [jambu.db] [jambu.db.zst]
 *
 * The site build starts from this file (.github/workflows/deploy.yml). Visitors never download it,
 * so it has no size limit of its own; GitHub takes release files of up to 2 GB.
 */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, statSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { constants, createZstdCompress, createZstdDecompress } from 'node:zlib';

const input = process.argv[2] ?? '.dbwork/jambu.db';
const output = process.argv[3] ?? '.dbwork/jambu.db.zst';
// The strongest settings take a few minutes and about 1.5 GB of memory; ZSTD_LEVEL=9 is enough to try things out.
const level = Number(process.env.ZSTD_LEVEL ?? 22);

const digest = async (...streams) => {
	const hash = createHash('sha256');
	await pipeline(...streams, hash);
	return hash.digest('hex');
};
await pipeline(
	createReadStream(input),
	createZstdCompress({
		params: {
			[constants.ZSTD_c_compressionLevel]: level,
			[constants.ZSTD_c_windowLog]: 27,
			[constants.ZSTD_c_enableLongDistanceMatching]: 1
		}
	}),
	createWriteStream(output)
);
const sha256 = await digest(createReadStream(input));
const unpack = createZstdDecompress({ params: { [constants.ZSTD_d_windowLogMax]: 27 } });
if ((await digest(createReadStream(output), unpack)) !== sha256) throw new Error(`${output} does not unpack to ${input}`);

console.log(`Packed ${input} into ${output}. For scripts/db-release.json:`);
console.log(
	JSON.stringify(
		{
			'.dbwork/jambu.db': { bytes: statSync(input).size, sha256 },
			'.dbwork/jambu.db.zst': { bytes: statSync(output).size, sha256: await digest(createReadStream(output)) }
		},
		null,
		2
	)
);
