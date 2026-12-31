// Why does a word not come out as the laws say?
//
// The laws have no exceptions, so a word that differs has to be accounted for. This looks for the
// smallest account: one or two laws that did not apply, or one or two changes from the list of
// recurring exceptions (r for ṛ as in Braj, a vowel that became nasal by itself …). Whatever still
// differs after that is a change that nothing in the lab explains.

import { applyAt, applyLaw, sites } from './laws.ts';
import type { Family, Law } from './laws.ts';
import { ID } from './segments.ts';

export type Dev = { law: Law; how: 'skip' | 'odd'; at: number; site?: number }; // site: at this place of the word only
/** One place where two words differ, with the sounds on either side (0 at the edge of the word). */
export type Diff = { from: number[]; to: number[]; l: number; r: number };
export type Why = {
	devs: Dev[];
	rest: Diff[];
	out: number[]; // the form that these deviations give
};

export type Slots = { laws: Law[]; before: Law[][]; after: Law[][]; instead: Law[][] };

/** Puts every recurring exception at its place among the laws. */
export function slots(laws: Law[], odd: Law[]): Slots {
	const list = () => laws.map((): Law[] => []);
	const s: Slots = { laws, before: list(), after: list(), instead: list() };
	for (const o of odd) {
		if (o.off || !o.lines.length) continue;
		const m = (o.place ?? '').match(/^(before|after|instead of)\s+(\S+)/);
		const k = m ? laws.findIndex((l) => l.id === m[2]) : laws.length - 1;
		if (k < 0) continue;
		(m?.[1] === 'before' ? s.before : m?.[1] === 'instead of' ? s.instead : s.after)[k].push(o);
	}
	return s;
}

export function distance(a: ArrayLike<number>, b: ArrayLike<number>): number {
	const n = a.length, m = b.length;
	let p: number[] = [];
	for (let j = 0; j <= m; j++) p[j] = j;
	for (let i = 1; i <= n; i++) {
		const c = [i];
		for (let j = 1; j <= m; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + ((a[i - 1] & ID) === (b[j - 1] & ID) ? 0 : 1));
		p = c;
	}
	return p[m];
}

/** Two words side by side: pairs of sounds, 0 where one of them has nothing. */
export function align(a: ArrayLike<number>, b: ArrayLike<number>): [number, number][] {
	const n = a.length, m = b.length;
	const cost = (i: number, j: number) => ((a[i] & ID) === (b[j] & ID) ? 0 : 1.01);
	const d: number[][] = [];
	for (let i = 0; i <= n; i++) {
		d.push([]);
		for (let j = 0; j <= m; j++) d[i][j] = !i ? j : !j ? i : Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost(i - 1, j - 1));
	}
	const out: [number, number][] = [];
	let i = n, j = m;
	while (i || j) {
		if (i && j && Math.abs(d[i][j] - d[i - 1][j - 1] - cost(i - 1, j - 1)) < 1e-6) out.push([a[--i] & ID, b[--j] & ID]);
		else if (i && Math.abs(d[i][j] - d[i - 1][j] - 1) < 1e-6) out.push([a[--i] & ID, 0]);
		else out.push([0, b[--j] & ID]);
	}
	return out.reverse();
}

export function diffs(a: ArrayLike<number>, b: ArrayLike<number>): Diff[] {
	const al = align(a, b);
	const out: Diff[] = [];
	for (let k = 0; k < al.length; ) {
		if (al[k][0] === al[k][1]) { k++; continue; }
		let e = k;
		while (e < al.length && al[e][0] !== al[e][1]) e++;
		const part = al.slice(k, e);
		out.push({ from: part.map((x) => x[0]).filter(Boolean), to: part.map((x) => x[1]).filter(Boolean), l: k ? al[k - 1][1] : 0, r: e < al.length ? al[e][1] : 0 });
		k = e;
	}
	return out;
}

const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** A recurring exception, everywhere in the word or at one place. */
const odd = (dev: Dev, cur: number[], fam: Family) => (dev.site === undefined ? applyLaw(dev.law, cur, fam) : applyAt(dev.law, cur, fam, (n) => n === dev.site));
/** A law that is not followed at all, or not at one place. */
const skipped = (dev: Dev, cur: number[], fam: Family) => (dev.site === undefined ? cur : applyAt(dev.law, cur, fam, (n) => n !== dev.site));

/** What can go another way at law k, given the word as it stands there. */
function choices(s: Slots, k: number, cur: number[], next: number[], fam: Family): Dev[] {
	const out: Dev[] = [];
	const add = (law: Law, how: Dev['how'], w: number[]) => {
		out.push({ law, how, at: k });
		if (law.lines.some((l) => l.repeat)) return;
		const n = sites(law, w, fam);
		if (n > 1 && n < 6) for (let site = 0; site < n; site++) out.push({ law, how, at: k, site });
	};
	for (const law of s.before[k]) if (applyLaw(law, cur, fam) !== cur) add(law, 'odd', cur);
	if (next !== cur) add(s.laws[k], 'skip', cur);
	for (const law of s.instead[k]) {
		const x = applyLaw(law, cur, fam);
		if (x !== cur && !same(x, next)) out.push({ law, how: 'odd', at: k });
	}
	for (const law of s.after[k]) if (applyLaw(law, next, fam) !== next) add(law, 'odd', next);
	return out;
}

/** The word after place k, if it deviates there. */
function step(s: Slots, k: number, cur: number[], dev: Dev | null, fam: Family): number[] {
	const law = s.laws[k];
	const run = (w: number[]) => (law.off ? w : applyLaw(law, w, fam));
	if (!dev) return run(cur);
	if (dev.how === 'skip') return skipped(dev, cur, fam);
	if (s.before[k].includes(dev.law)) return run(odd(dev, cur, fam));
	if (s.instead[k].includes(dev.law)) return odd(dev, cur, fam);
	return odd(dev, run(cur), fam);
}

const PRICE = { odd: 0.5, skip: 0.55 };

/** `deep`: also tries two deviations at once, which takes longer. */
export function explain(s: Slots, form: number[], target: number[], fam: Family, fold: (o: number[]) => number[], deep = true): Why {
	const K = s.laws.length;
	const states: number[][] = [form];
	const devs: Dev[] = [];
	for (let k = 0; k < K; k++) {
		const next = step(s, k, states[k], null, fam);
		devs.push(...choices(s, k, states[k], next, fam));
		states.push(next);
	}
	const plain = fold(states[K]);
	const d0 = distance(plain, target);
	let best: Why = { devs: [], rest: [], out: plain };
	let bestCost = d0;
	const consider = (set: Dev[], end: number[]) => {
		const out = fold(end);
		const d = distance(out, target);
		const cost = d + set.reduce((x, v) => x + PRICE[v.how] + (v.site === undefined ? 0 : 0.02), 0);
		if (cost < bestCost - 1e-9) { bestCost = cost; best = { devs: set, rest: [], out }; }
		return d;
	};
	if (d0) {
		// one deviation; the word is kept as it stands before every later law
		const single = devs.map((dev) => {
			const path: number[][] = [];
			let cur = step(s, dev.at, states[dev.at], dev, fam);
			for (let k = dev.at + 1; k < K; k++) { path[k] = cur; cur = step(s, k, cur, null, fam); }
			return { dev, path, d: consider([dev], cur) };
		});
		if (deep && bestCost > PRICE.skip + 0.03) {
			const lead = single.filter((x) => x.d < d0 + 1).sort((a, b) => a.d - b.d).slice(0, 7);
			const finish = (cur: number[], dev: Dev) => {
				cur = step(s, dev.at, cur, dev, fam);
				for (let k = dev.at + 1; k < K; k++) cur = step(s, k, cur, null, fam);
				return cur;
			};
			for (const a of lead) {
				for (const b of single) {
					if (a.dev.at === b.dev.at) continue;
					const [x, y] = a.dev.at < b.dev.at ? [a, b] : [b, a];
					consider([x.dev, y.dev], finish(x.path[y.dev.at], y.dev));
				}
				// what only becomes possible once the first deviation has happened
				for (let k = a.dev.at + 1; k < K; k++) {
					const cur = a.path[k];
					if (same(cur, states[k])) break;
					for (const dev of choices(s, k, cur, step(s, k, cur, null, fam), fam)) {
						if (single.some((x) => x.dev.law === dev.law && x.dev.at === k && x.dev.site === dev.site)) continue;
						consider([a.dev, dev], finish(cur, dev));
					}
				}
				if (bestCost < 1.2) break;
			}
		}
		best.rest = diffs(best.out, target);
	}
	return best;
}

export type Step = { law: Law | null; how: '' | 'skip' | 'odd'; form: number[] };
/** The word after every law that changes it. Where a deviation is given, it takes that way instead. */
export function path(s: Slots, form: number[], devs: Dev[], fam: Family): Step[] {
	const out: Step[] = [{ law: null, how: '', form }];
	let cur = form;
	const go = (law: Law, how: Step['how'], next: number[]) => {
		if (next !== cur) out.push({ law, how, form: next });
		cur = next;
	};
	s.laws.forEach((law, k) => {
		const dev = devs.find((d) => d.at === k);
		if (dev?.how === 'skip') {
			cur = skipped(dev, cur, fam);
			out.push({ law, how: 'skip', form: cur });
			return;
		}
		if (dev && !s.after[k].includes(dev.law)) go(dev.law, 'odd', odd(dev, cur, fam));
		if (!law.off && !(dev && s.instead[k].includes(dev.law))) go(law, '', applyLaw(law, cur, fam));
		if (dev && s.after[k].includes(dev.law)) go(dev.law, 'odd', odd(dev, cur, fam));
	});
	return out;
}

/** An account that was worked out before: only the names of its deviations are kept, r-l+ or final-loss-, and the place. */
export const pack = (why: Why) => why.devs.map((d) => d.law.id + (d.how === 'odd' ? '+' : '-') + (d.site ?? '')).join(' ');
export function unpack(text: string, s: Slots, form: number[], target: number[], fam: Family, fold: (o: number[]) => number[]): Why | null {
	const devs: Dev[] = [];
	for (const one of text.split(' ').filter(Boolean)) {
		const m = one.match(/^(.*)([+-])(\d*)$/)!;
		const all = (k: number) => [...s.before[k], ...s.after[k], ...s.instead[k]];
		const at = s.laws.findIndex((l, k) => (m[2] === '-' ? l.id === m[1] : all(k).some((x) => x.id === m[1])));
		if (at < 0) return null;
		devs.push({ law: m[2] === '-' ? s.laws[at] : all(at).find((l) => l.id === m[1])!, how: m[2] === '-' ? 'skip' : 'odd', at, ...(m[3] ? { site: +m[3] } : {}) });
	}
	const steps = path(s, form, devs, fam);
	const out = fold(steps[steps.length - 1].form);
	return { devs, rest: diffs(out, target), out };
}
