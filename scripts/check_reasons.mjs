#!/usr/bin/env node
/**
 * check_reasons.mjs — whether the reasons for exceptions say anything. Enough recurring exceptions would
 * explain any word from any other. So this takes irregular words, pairs each also with an old word that has
 * nothing to do with it and from which the laws come just as close to it, and counts how many have a reason
 * other than that they belong to another old word:
 *
 *     node scripts/check_reasons.mjs static/laws indo-aryan H B
 *
 * Run it after a change of the recurring exceptions or of `account` in src/lib/laws/verdict.ts. Each language
 * takes about half a minute.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { family } from '../src/lib/laws/classes.ts';
import { distance, slots } from '../src/lib/laws/explain.ts';
import { fromFiles } from '../src/lib/laws/files.ts';
import { Lab } from '../src/lib/laws/lab.ts';
import { lawsOf, oddOf, parseFile } from '../src/lib/laws/laws.ts';
import { Inventory } from '../src/lib/laws/segments.ts';
import { FAMILIES } from '../src/lib/laws/source.ts';
import { account } from '../src/lib/laws/verdict.ts';

/** So many words are taken from each language. */
const WORDS = 400;
/** The words that are further off than this stand together. */
const FAR = 4;

const [out, id, ...asked] = process.argv.slice(2);
const info = FAMILIES.find((f) => f.id === id);
if (!info) {
	console.error('usage: check_reasons.mjs static/laws FAMILY [LANGUAGE…]');
	process.exit(2);
}
const { folder, languages } = JSON.parse(readFileSync(join(out, 'index.json'), 'utf8'))[id];
const file = (name) => readFileSync(join(out, folder, name));
const source = fromFiles(info, { laws: async () => file('laws.txt').toString(), rows: async (name) => JSON.parse(inflateRawSync(file(name + '.bin')).toString()) }, {}, String);
const fam = family(new Inventory(source));
const laws = parseFile(await source.laws(), fam, source.languages);
// a reason that the data gives for all words of an entry would fit any word
const heads = (await source.heads()).filter((head) => !head.given && head.form.length > 2 && !head.source.startsWith('√'));

// the same words each time
let seed = 7;
const any = (list) => list[Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * list.length)];

for (const { id, name, make } of source.languages.filter((l) => languages.includes(l.id) && (!asked.length || asked.includes(l.id)))) {
	const lab = new Lab(make(id, name, fam), lawsOf(laws, id));
	const places = slots(lab.laws, oddOf(laws, id), laws.laws);
	const off = (r) => distance(r.out, r.reading.target);
	const known = (word, r) => +!/^(etymology)?$/.test(account(lab, places, word, r).kind);
	const irregular = (await source.words(id)).filter((word) => !word.given && !word.old && !word.head.given && !lab.test(word).ok);
	const counts = new Map();
	for (let n = 0; n < Math.min(WORDS, irregular.length); n++) {
		const word = any(irregular), r = lab.test(word), far = off(r);
		for (let tries = 0; tries < 400; tries++) {
			const other = { ...word, head: any(heads) }, found = lab.test(other);
			if (other.head === word.head || found.ok || off(found) !== far) continue;
			const key = Math.min(far, FAR), count = counts.get(key) ?? [0, 0, 0];
			counts.set(key, [count[0] + 1, count[1] + known(word, r), count[2] + known(other, found)]);
			break;
		}
	}
	for (const [far, [all, own, others]] of [...counts].sort(([a], [b]) => a - b)) {
		const percent = (n) => `${Math.round((100 * n) / all)}%`;
		console.log(`${name}, ${far}${far === FAR ? ' or more' : ''} ${far === 1 ? 'sound' : 'sounds'} off: ${all} words, ${percent(own)} with a reason from their own old word, ${percent(others)} from another one`);
	}
}
