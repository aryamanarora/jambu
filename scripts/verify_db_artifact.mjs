#!/usr/bin/env node
/** Check that the downloaded database and what it unpacked to are the ones scripts/db-release.json names. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';

const release = JSON.parse(readFileSync(new URL('./db-release.json', import.meta.url), 'utf8'));
const meta = readFileSync(new URL('../src/lib/dbMeta.ts', import.meta.url), 'utf8');
assert.equal(meta.match(/DB_VERSION = '([^']+)'/)[1], release.version, 'DB_VERSION in src/lib/dbMeta.ts');
for (const [path, expected] of Object.entries(release.assets)) {
	assert.equal(statSync(path).size, expected.bytes, `${path} size`);
	const hash = createHash('sha256');
	await pipeline(createReadStream(path), hash);
	assert.equal(hash.digest('hex'), expected.sha256, `${path} digest`);
}
console.log(`Verified database v${release.version}: sizes and SHA-256.`);
