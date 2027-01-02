// Why does a word not come out as the laws say?
//
// The laws have no exceptions, so a word that differs has to be accounted for. This looks for the
// smallest account: one or two laws that did not apply, or one or two changes from the list of
// recurring exceptions (r for ṛ as in Braj, a vowel that became nasal by itself …). Whatever still
// differs after that is a change that nothing in the lab explains.

import { applyAt, applyLaw, sites } from './laws.ts';
import type { Family, Law } from './laws.ts';
import { ID } from './segments.ts';

export type Dev = {
	law: Law;
	how: 'skip' | 'odd';
	at: number;
	site?: number; // at this place of the word only
	named?: Law; // the recurring exception that stands for not following the law
};
/** One place where two words differ, with the sounds on either side (0 at the edge of the word). */
export type Diff = { from: number[]; to: number[]; l: number; r: number };
export type Why = {
	devs: Dev[];
	rest: Diff[];
	out: number[]; // the form that these deviations give
};

/** The laws of a language, and at each of them the recurring exceptions that come in there. `kept`: the one that is nothing but not following the law. */
export type Slots = { laws: Law[]; before: Law[][]; after: Law[][]; instead: Law[][]; kept: (Law | undefined)[] };

/**
 * Where a recurring exception comes in among the laws of a language: "after x", or "after x, y" where some
 * languages have the law y instead of x. If the language has neither, its place in `all`, the laws of all
 * languages in their order, says where that is. at: -1 if there is no such place.
 */
export function placeOf(odd: Law, laws: Law[], all: Law[] = laws): { how: 'before' | 'after' | 'instead'; at: number } {
	const last = laws.length - 1;
	const m = (odd.place ?? '').match(/^(before|after|instead of)\s+(.+)$/);
	if (!m) return { how: 'after', at: last };
	const how = m[1] === 'instead of' ? 'instead' : (m[1] as 'before' | 'after');
	const ids = m[2].split(/[\s,]+/);
	for (const id of ids) {
		const at = laws.findIndex((l) => l.id === id);
		if (at >= 0) return { how, at };
	}
	const k = all.findIndex((l) => l.id === ids[0]);
	if (how === 'instead' || k < 0 || last < 0) return { how, at: -1 };
	const mine = new Set(laws.map((l) => l.id));
	const earlier = all.slice(0, k).filter((l) => mine.has(l.id)).length; // so many of its laws come before that place
	return how === 'before' ? (earlier <= last ? { how, at: earlier } : { how: 'after', at: last }) : earlier ? { how, at: earlier - 1 } : { how: 'before', at: 0 };
}

/** Puts every recurring exception at its place among the laws. */
export function slots(laws: Law[], odd: Law[], all: Law[] = laws): Slots {
	const list = () => laws.map((): Law[] => []);
	const s: Slots = { laws, before: list(), after: list(), instead: list(), kept: [] };
	for (const o of odd) {
		if (o.off) continue;
		const { how, at } = placeOf(o, laws, all);
		if (at < 0) continue;
		if (o.lines.length) s[how][at].push(o);
		else if (how === 'instead' && !o.errors.length) s.kept[at] ??= o; // "instead of x" without a change of its own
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
		const named = how === 'skip' && s.kept[k] ? { named: s.kept[k] } : {};
		out.push({ law, how, at: k, ...named });
		if (law.lines.some((l) => l.repeat)) return;
		const n = sites(law, w, fam);
		if (n > 1 && n < 6) for (let site = 0; site < n; site++) out.push({ law, how, at: k, site, ...named });
	};
	for (const law of s.before[k]) if (applyLaw(law, cur, fam) !== cur) add(law, 'odd', cur);
	if (next !== cur && s.laws[k].fails?.kind !== 'never') add(s.laws[k], 'skip', cur);
	for (const law of s.instead[k]) {
		const x = applyLaw(law, cur, fam);
		if (x !== cur && !same(x, next)) out.push({ law, how: 'odd', at: k });
	}
	for (const law of s.after[k]) if (applyLaw(law, next, fam) !== next) add(law, 'odd', next);
	return out;
}

/** The order of two deviations at one law: those before it, the one that takes its place, those after it, each as the file has them. */
function rank(s: Slots, { law, how, at }: Dev): number {
	if (how === 'skip' || s.instead[at].includes(law)) return 0;
	const k = s.before[at].indexOf(law);
	return k >= 0 ? k - s.before[at].length : s.after[at].indexOf(law) + 1;
}
export const inOrder = (s: Slots, devs: Dev[]) => [...devs].sort((a, b) => a.at - b.at || rank(s, a) - rank(s, b));

/** What happens at place k, with the deviations that the word has there, in their order. */
function* events(s: Slots, k: number, cur: number[], devs: Dev[], fam: Family): Generator<{ law: Law; how: Step['how']; form: number[] }> {
	const law = s.laws[k];
	let done = false;
	const own = () => {
		done = true;
		return { law, how: '' as const, form: (cur = law.off ? cur : applyLaw(law, cur, fam)) };
	};
	for (const dev of devs) {
		const r = rank(s, dev);
		if (r > 0 && !done) yield own();
		done ||= !r;
		yield { law: dev.law, how: dev.how, form: (cur = dev.how === 'skip' ? skipped(dev, cur, fam) : odd(dev, cur, fam)) };
	}
	if (!done) yield own();
}

/** The word after place k. */
function step(s: Slots, k: number, cur: number[], dev: Dev | null, fam: Family, more?: Dev): number[] {
	const law = s.laws[k];
	if (!dev) return law.off ? cur : applyLaw(law, cur, fam);
	for (const { form } of events(s, k, cur, more ? [dev, more] : [dev], fam)) cur = form;
	return cur;
}

const PRICE = { odd: 0.5, skip: 0.55 };

/** `deep`: also tries two deviations at once, which takes longer. `off`: how much an outcome differs from the word. */
export function explain(s: Slots, form: number[], target: number[], fam: Family, fold: (o: number[]) => number[], deep = true, off: (out: number[], word: number[]) => number = distance): Why {
	const K = s.laws.length;
	const states: number[][] = [form];
	const devs: Dev[] = [];
	for (let k = 0; k < K; k++) {
		const next = step(s, k, states[k], null, fam);
		devs.push(...choices(s, k, states[k], next, fam));
		states.push(next);
	}
	const plain = fold(states[K]);
	const d0 = off(plain, target);
	let best: Why = { devs: [], rest: [], out: plain };
	let bestCost = d0;
	const consider = (set: Dev[], end: number[]) => {
		const out = fold(end);
		const d = off(out, target);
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
			const finish = (cur: number[], dev: Dev, more?: Dev) => {
				cur = step(s, dev.at, cur, dev, fam, more);
				for (let k = dev.at + 1; k < K; k++) cur = step(s, k, cur, null, fam);
				return cur;
			};
			for (const a of lead) {
				for (const b of single) {
					const [x, y] = inOrder(s, [a.dev, b.dev]), first = x === a.dev ? a : b;
					if (x.at < y.at) consider([x, y], finish(first.path[y.at], y));
					else if (x.law !== y.law && (rank(s, x) || rank(s, y))) consider([x, y], finish(states[x.at], x, y));
				}
				// what only becomes possible once the first deviation has happened, at the same law and at later ones
				for (const law of [...s.before[a.dev.at], ...s.after[a.dev.at]]) {
					const dev: Dev = { law, how: 'odd', at: a.dev.at };
					if (rank(s, dev) > rank(s, a.dev) && !single.some((x) => x.dev.law === law)) consider([a.dev, dev], finish(states[a.dev.at], a.dev, dev));
				}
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

/** The word as one of an older time has it: none of the laws marked `? older` has reached it yet. Null if none of them has a part in it. */
export function early(s: Slots, form: number[], target: number[], fam: Family, fold: (o: number[]) => number[]): Why | null {
	const late = (at: number) => (s.kept[at]?.kind ?? s.laws[at].fails?.kind) === 'older', devs: Dev[] = [];
	if (!s.laws.some((_, at) => late(at))) return null;
	let cur = form;
	s.laws.forEach((law, at) => {
		const next = law.off ? cur : applyLaw(law, cur, fam), named = s.kept[at];
		if (next !== cur && late(at)) devs.push({ law, how: 'skip', at, ...(named ? { named } : {}) });
		else cur = next;
	});
	const out = fold(cur);
	return devs.length ? { devs, rest: diffs(out, target), out } : null;
}

export type Step = { law: Law | null; how: '' | 'skip' | 'odd'; form: number[] };
/** The word after every law that changes it. Where a deviation is given, it takes that way instead. */
export function path(s: Slots, form: number[], devs: Dev[], fam: Family): Step[] {
	const out: Step[] = [{ law: null, how: '', form }];
	let cur = form;
	s.laws.forEach((_, k) => {
		for (const x of events(s, k, cur, devs.filter((d) => d.at === k), fam)) {
			if (x.how === 'skip' || x.form !== cur) out.push(x);
			cur = x.form;
		}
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
		devs.push({ law: m[2] === '-' ? s.laws[at] : all(at).find((l) => l.id === m[1])!, how: m[2] === '-' ? 'skip' : 'odd', at, ...(m[3] ? { site: +m[3] } : {}), ...(m[2] === '-' && s.kept[at] ? { named: s.kept[at] } : {}) });
	}
	const steps = path(s, form, devs, fam);
	const out = fold(steps[steps.length - 1].form);
	return { devs, rest: diffs(out, target), out };
}
