// Sound laws: reading them, and running them on words.
//
// A law is a name, a place in time and one or more lines like
//     {k g c j t d} > ∅ / V _ V
// The lines of one law are tried in order at every position of the word, all of them reading the word
// as it stood before the law. A law has no exceptions: whatever it needs to know has to be a sound.

import { ACC, CHANGE, ID, Inventory, test } from './segments.ts';

export type Tok = {
	t: 'seg' | 'set' | 'edge' | 'copy' | 'group';
	src: string;
	id?: number;
	acc?: boolean;
	mask?: Int8Array; // 0 unknown, 1 yes, 2 no
	is?: (id: number) => boolean;
	needAcc?: boolean | null;
	list?: number[]; // members in order, for {t d} > {ṭ ḍ}
	from?: number; // {…}@2 takes its choice from position 2
	label?: string; // C1
	n?: number; // $1
	mods?: string[];
	opt?: boolean;
	star?: boolean;
	neg?: boolean;
	group?: Tok[];
};
type Env = { l: Tok[]; r: Tok[] };
export type Line = {
	src: string;
	target: Tok[];
	out: Tok[];
	envs: Env[];
	not: Env[];
	repeat: boolean;
	rtl: boolean;
	first: Int8Array | null;
	simple: boolean;
};
export type Law = {
	id: string;
	name: string;
	stage: string;
	sel: string; // which languages
	date: string;
	ref: string;
	note: string;
	text: string; // the lines as typed
	lines: Line[];
	errors: LawError[];
	off?: boolean;
	/** What it usually means when a word does not follow the law. `never`: no word can fail to follow it, because it only changes the notation. */
	fails?: { kind: string; note: string };
	kind?: string; // only for recurring exceptions: dialect, sporadic, analogy …
	place?: string; // where a recurring exception comes in: "after x", "before x", "instead of x"
};
export type LawError = { line: number; at: number; len: number; msg: string };
export type Stage = { id: string; name: string; date: string };
export type ClassDef = { name: string; about: string; def: string };
/** A book that the laws cite: the address of its scan has {} where the page goes, and `pages` says on which one a paragraph begins. */
export type Book = { title: string; scan: string; pages: Record<string, string> };

export class Family {
	inv: Inventory;
	classes = new Map<string, Tok>();
	about: ClassDef[] = [];
	constructor(inv: Inventory) {
		this.inv = inv;
	}
	define(name: string, def: string, about = '') {
		const tok = parseSet(def.trim().replace(/^\{([^{}]*)\}$/, '$1'), this, name);
		tok.src = name;
		this.classes.set(name, tok);
		const i = this.about.findIndex((c) => c.name === name);
		if (i >= 0) this.about[i] = { name, about, def };
		else this.about.push({ name, about, def });
	}
}

const has = (tok: Tok, id: number): boolean => {
	const m = tok.mask!;
	let v = m[id];
	if (v === 0 || v === undefined) {
		v = tok.is!(id) ? 1 : 2;
		m[id] = v;
	}
	return v === 1;
};

class LawSyntax extends Error {
	at: number;
	len: number;
	constructor(msg: string, at: number, len = 1) {
		super(msg);
		this.at = at;
		this.len = len;
	}
}

const newMask = () => new Int8Array(4096);

/** The members of a set or class: letters, class names, "- x" to take something out. */
function parseSet(body: string, fam: Family, name = '', at = 0): Tok {
	const plus: Tok[] = [];
	const minus: Tok[] = [];
	let list: number[] | null = [];
	let sub = false;
	for (const m of body.matchAll(/\S+/g)) {
		const w = m[0];
		if (w === '-') { sub = true; continue; }
		if (w === '=') continue;
		const toks = lex(w, fam, at + m.index!, true);
		if (toks.length !== 1) throw new LawSyntax(`In a set, leave a space between sounds: ${toks.map((t) => t.src).join(' ')}`, at + m.index!, w.length);
		if (toks[0].t !== 'seg' && toks[0].t !== 'set') throw new LawSyntax(`${w} cannot stand in a set`, at + m.index!, w.length);
		if (sub) minus.push(toks[0]);
		else {
			plus.push(toks[0]);
			if (toks[0].t === 'seg') list?.push(toks[0].id!);
			else if (toks[0].list) list?.push(...toks[0].list);
			else list = null;
		}
	}
	const inTok = (t: Tok, id: number) => (t.t === 'seg' ? t.id === id : has(t, id) !== !!t.neg);
	return {
		t: 'set',
		src: name || `{${body.trim()}}`,
		mask: newMask(),
		is: (id) => plus.some((t) => inTok(t, id)) && !minus.some((t) => inTok(t, id)),
		list: list && list.length ? list.filter((id) => !minus.some((t) => inTok(t, id))) : undefined
	};
}

const SUBS = '₀₁₂₃₄₅₆₇₈₉';
const digits = (s: string) => s.replace(/[₀-₉]/g, (c) => String(SUBS.indexOf(c)));

/** What people type for the letters of the house transcription. */
export function typed(s: string): string {
	return s
		.replace(/ṅ/g, 'ŋ')
		.replace(/r̥/g, 'r̩').replace(/l̥/g, 'l̩')
		.replace(/ḹ|l̩̄/g, 'l̩')
		.replace(/([kgcjṭḍtdpbʈɖ])h(?![a-z]*\s*=)/g, '$1ʰ')
		.replace(/ḫ|ẖ/g, 'ḣ');
}

function lex(src: string, fam: Family, at0 = 0, inSet = false): Tok[] {
	const out: Tok[] = [];
	let i = 0;
	const names = [...fam.classes.keys()].sort((a, b) => b.length - a.length);
	const suffix = (tok: Tok & { from0: number }) => {
		// what may follow a class, set or copy: a number, brackets, a star
		for (;;) {
			const rest = src.slice(i);
			let m: RegExpMatchArray | null;
			if ((m = rest.match(/^[0-9₀-₉]+/)) && tok.t !== 'seg') {
				const n = digits(m[0]);
				if (n === '0') tok.star = true;
				else tok.label = n;
				i += m[0].length;
			} else if ((m = rest.match(/^\[([^\]]*)\]/))) {
				tok.mods = [...(tok.mods ?? []), ...m[1].split(/[\s,;]+/).filter(Boolean)];
				for (const x of tok.mods) if (!CHANGE[x] && test(fam.inv.feats[0], x) === null && !/^[+-]?(acc|unacc|stress)$/.test(x))
					throw new LawSyntax(`I don't know the property [${x}]. You can use long, short, nasal, voiced, voiceless, asp, plain, retroflex, dental, acc`, at0 + i, m[0].length);
				i += m[0].length;
			} else if (rest.startsWith('*')) { tok.star = true; i++; }
			else if ((m = rest.match(/^@(\d+)/))) { tok.from = +m[1] - 1; i += m[0].length; }
			else if (tok.t === 'copy' && (m = rest.match(/^([+-](?:asp|long|nas|nasal|acc|stress|voiced))/))) { tok.mods = [...(tok.mods ?? []), m[1]]; i += m[0].length; }
			else break;
		}
		tok.src = src.slice(tok.from0, i);
		return tok;
	};
	while (i < src.length) {
		const c = src[i];
		if (/\s/.test(c)) { i++; continue; }
		const start = i;
		if (c === '#') { out.push({ t: 'edge', src: '#' }); i++; continue; }
		if (c === '!' || c === '¬') {
			i++;
			while (/\s/.test(src[i] ?? '')) i++;
			const rest = src.slice(i);
			const one = lexOne(rest, fam, at0 + i, names);
			if (!one) throw new LawSyntax('Something must follow !', at0 + start);
			one.tok.neg = true;
			i += one.len;
			out.push(one.tok);
			continue;
		}
		if (c === '(') {
			let end = i, depth = 0;
			for (; end < src.length; end++) {
				if (src[end] === '(') depth++;
				else if (src[end] === ')' && --depth === 0) break;
			}
			if (end >= src.length) throw new LawSyntax('This bracket ( is not closed', at0 + i);
			const inner = lex(src.slice(i + 1, end), fam, at0 + i + 1);
			i = end + 1;
			let star = false;
			if (src[i] === '*') { star = true; i++; }
			if (inner.length === 1 && !star) out.push({ ...inner[0], opt: true });
			else out.push({ t: 'group', src: src.slice(start, i), group: inner, opt: !star, star });
			continue;
		}
		if (c === '$') {
			const m = src.slice(i).match(/^\$(\d+)/);
			if (!m) throw new LawSyntax('$ needs a number, such as $1 for the first sound', at0 + i);
			i += m[0].length;
			const tok = { t: 'copy', src: m[0], n: +m[1] - 1, from0: start } as Tok & { from0: number };
			out.push(suffix(tok));
			continue;
		}
		const one = lexOne(src.slice(i), fam, at0 + i, names, inSet);
		if (!one) throw new LawSyntax(`I can't read “${src.slice(i, i + 8).trim()}” here`, at0 + i);
		i += one.len;
		out.push(...(one.more ? [one.tok, ...one.more] : [one.tok]));
	}
	return out;

	function lexOne(rest: string, fam: Family, at: number, names: string[], inSet = false): { tok: Tok; len: number; more?: Tok[] } | null {
		const base = i;
		if (rest[0] === '{') {
			const end = rest.indexOf('}');
			if (end < 0) throw new LawSyntax('This bracket { is not closed', at);
			const tok = parseSet(rest.slice(1, end), fam, '', at + 1) as Tok & { from0: number };
			i = base + end + 1;
			tok.from0 = base;
			suffix(tok);
			const len = i - base;
			i = base;
			return { tok, len };
		}
		if (/[A-Z]/.test(rest[0])) {
			const name = names.find((n) => rest.startsWith(n));
			if (name) {
				const cls = fam.classes.get(name)!;
				const tok = { ...cls, src: name, from0: base } as Tok & { from0: number };
				i = base + name.length;
				suffix(tok);
				const len = i - base;
				i = base;
				return { tok, len };
			}
			// a capital that is a sound: *H, the laryngeal
			const sound = fam.inv.id(rest[0]);
			if (fam.inv.feats[sound].kind !== 'other') return { tok: { t: 'seg', src: rest[0], id: sound }, len: 1 };
			const w = rest.match(/^[A-Za-z]+/)![0];
			throw new LawSyntax(`I don't know the class ${w}. Classes are ${[...fam.classes.keys()].slice(0, 12).join(', ')} …`, at, w.length);
		}
		const run = rest.match(/^[^\s#_{}()[\]$!*@|/>→;,A-Z0-9]+/u)?.[0];
		if (!run) return null;
		const segs = fam.inv.cut(run);
		const toks = segs.map((s) => ({ t: 'seg', src: fam.inv.spell([s]), id: s & ID, acc: !!(s & ACC) }) as Tok);
		for (const t of toks) {
			const f = fam.inv.feats[t.id!];
			// the hyphen is no sound, but a law may ask for it: the end of a root, before an ending
			if (f.kind === 'other' && t.src !== '-') throw new LawSyntax(`I don't know the sound “${t.src}”`, at, run.length);
		}
		if (inSet && toks.length > 1) return { tok: toks[0], more: toks.slice(1), len: run.length };
		// a[long], a*, k[asp]: brackets after a letter
		i = base + run.length;
		const last = toks[toks.length - 1] as Tok & { from0: number };
		last.from0 = i - last.src.length;
		const src0 = last.src;
		suffix(last);
		if (!last.star && !last.mods) last.src = src0;
		const len = i - base;
		i = base;
		return { tok: toks[0], more: toks.slice(1), len };
	}
}

function parseEnv(s: string, fam: Family, at: number): Env {
	const parts = s.split(/_+|—/);
	if (parts.length !== 2) throw new LawSyntax(parts.length < 2 ? 'The surroundings need a _ where the sound itself stands, as in V _ V' : 'There can be only one _ in the surroundings', at, Math.max(1, s.trim().length));
	const l = lex(parts[0], fam, at);
	const r = lex(parts[1], fam, at + parts[0].length + 1);
	return { l: l.reverse(), r };
}

export function parseLine(raw: string, fam: Family): Line {
	let s = typed(raw.replace(/\s;.*$|^;.*$/, ''));
	let repeat = false, rtl = false;
	let off = 0;
	const pre = s.match(/^\s*((?:repeat|rtl)\s*:\s*)+/);
	if (pre) {
		repeat = /repeat/.test(pre[0]);
		rtl = /rtl/.test(pre[0]);
		off = pre[0].length;
		s = s.slice(off);
	}
	s = s.replace(/\b(except|unless|but not)\b/, (m) => '//'.padEnd(m.length));
	const arrow = s.match(/→|=>|->|>/);
	if (!arrow) throw new LawSyntax('A law needs an arrow: p > v / V _ V', off, Math.max(1, s.length));
	const a = arrow.index!;
	const left = s.slice(0, a);
	let rest = s.slice(a + arrow[0].length);
	let at = off + a + arrow[0].length;
	let not = '', notAt = 0;
	const ni = rest.indexOf('//');
	if (ni >= 0) { not = rest.slice(ni + 2); notAt = at + ni + 2; rest = rest.slice(0, ni); }
	let env = '', envAt = 0;
	const ei = rest.indexOf('/');
	if (ei >= 0) { env = rest.slice(ei + 1); envAt = at + ei + 1; rest = rest.slice(0, ei); }
	const zero = /^\s*(∅|Ø|0|ø)\s*$/;
	if (!left.trim()) throw new LawSyntax('Which sound changes? Write it before the arrow, or ∅ to insert one', off, 1);
	if (!rest.trim()) throw new LawSyntax('Into what? Write the new sound after the arrow, or ∅ if it is lost', at, 1);
	const target = zero.test(left) ? [] : lex(left.replace(/∅|Ø/g, ' '), fam, off);
	const out = zero.test(rest) ? [] : lex(rest.replace(/∅|Ø/g, ' '), fam, at);
	for (const t of target) if (t.t === 'edge') throw new LawSyntax('Write the edge of the word # in the surroundings: / _ #', off, left.length);
	const many = (x: string, x0: number): Env[] => {
		const res: Env[] = [];
		let p = 0;
		for (const part of x.split('|')) {
			if (part.trim()) res.push(parseEnv(part, fam, x0 + p));
			p += part.length + 1;
		}
		return res;
	};
	const envs = env.trim() ? many(env, envAt) : [];
	const nots = not.trim() ? many(not, notAt) : [];
	// {t d} > {ṭ ḍ} pairs the members in order
	out.forEach((t, k) => {
		if (t.t === 'group' || t.star) throw new LawSyntax('Brackets and stars only work before the arrow and in the surroundings', at, rest.length);
		if (t.t === 'edge') throw new LawSyntax('# cannot stand after the arrow', at, rest.length);
		if (t.t === 'set' && !t.label) {
			const src = target[t.from ?? k];
			if (!src) throw new LawSyntax(`${t.src} has nothing before the arrow to take its choice from`, at, rest.length);
			if (!t.list) throw new LawSyntax(`Say which ${t.src} it becomes, for example ${t.src}1 to copy the one before the arrow`, at, rest.length);
			if (!src.list) throw new LawSyntax(`${src.src} is an open class, so ${t.src} can't be matched to it one by one. Write both as lists: {t d} > {ṭ ḍ}`, at, rest.length);
			if (src.list.length !== t.list.length) throw new LawSyntax(`${src.src} has ${src.list.length} sounds and ${t.src} has ${t.list.length}. They must have the same number`, at, rest.length);
		}
		if (t.t === 'copy' && !target[t.n!]) throw new LawSyntax(`There is no sound number ${t.n! + 1} before the arrow`, at, rest.length);
		if (t.t === 'set' && t.label && !target.some((x) => x.label === t.label && x.src.replace(/[\d₀-₉].*$/, '') === t.src.replace(/[\d₀-₉].*$/, '')))
			throw new LawSyntax(`${t.src} does not occur before the arrow`, at, rest.length);
	});
	const f0 = target[0];
	const first = target.length && !f0.opt && !f0.star && f0.t !== 'group' && f0.t !== 'copy' && !f0.neg ? newMask() : null;
	const line: Line = { src: raw, target, out, envs, not: nots, repeat, rtl, first, simple: !target.some((t) => t.opt || t.star || t.t === 'group') };
	return line;
}

// ---- matching ------------------------------------------------------------------------------------

let W: ArrayLike<number> = [];
let LEN = 0;
let FAM: Family;
const bound = new Map<string, number>();
let hits: number[][] = []; // per target token: the sounds it matched

const same = (a: number, b: number) => FAM.inv.plain[a & ID] === FAM.inv.plain[b & ID];

function modsOk(tok: Tok, seg: number): boolean {
	for (const m of tok.mods!) {
		if (m === 'acc' || m === '+acc') { if (!(seg & ACC)) return false; continue; }
		if (m === '-acc' || m === 'unacc') { if (seg & ACC) return false; continue; }
		if (test(FAM.inv.feats[seg & ID], m) === false) return false;
	}
	return true;
}

function matchOne(tok: Tok, seg: number): boolean {
	let ok: boolean;
	if (tok.t === 'seg') ok = tok.id === (seg & ID) && (!tok.acc || !!(seg & ACC)) && (!tok.mods || modsOk(tok, seg));
	else if (tok.t === 'copy') {
		const h = hits[tok.n!];
		ok = !!h && h.length > 0 && same(h[h.length - 1], seg);
	} else {
		ok = has(tok, seg & ID) && (!tok.mods || modsOk(tok, seg));
		if (ok && tok.label && !tok.neg) {
			const key = tok.src.replace(/\[.*$/, '');
			const b = bound.get(key);
			if (b === undefined) bound.set(key, seg);
			else ok = same(b, seg);
		}
	}
	return tok.neg ? !ok : ok;
}

/** Match a row of tokens from pos in direction dir. Returns the end position or -2. */
function matchRow(toks: Tok[], k: number, pos: number, dir: 1 | -1, record: boolean, done: ((end: number) => boolean) | null): number {
	if (k === toks.length) return !done || done(pos) ? pos : -2;
	const tok = toks[k];
	const edge = pos < 0 || pos >= LEN;
	if (tok.t === 'edge') {
		if (tok.neg) return -2;
		if (edge) return matchRow(toks, k + 1, pos, dir, record, done);
		return tok.opt ? matchRow(toks, k + 1, pos, dir, record, done) : -2;
	}
	if (tok.star) {
		let n = 0;
		let p = pos;
		const ends = [pos];
		for (;;) {
			if (p < 0 || p >= LEN) break;
			if (tok.t === 'group') {
				const e = matchRow(dir === 1 ? tok.group! : [...tok.group!].reverse(), 0, p, dir, false, null);
				if (e === -2 || e === p) break;
				p = e;
			} else {
				if (!matchOne({ ...tok, star: false }, W[p])) break;
				p += dir;
			}
			ends.push(p);
			if (++n > 40) break;
		}
		for (let e = ends.length - 1; e >= 0; e--) {
			const r = matchRow(toks, k + 1, ends[e], dir, record, done);
			if (r !== -2) return r;
		}
		return -2;
	}
	if (tok.t === 'group') {
		const e = matchRow(dir === 1 ? tok.group! : [...tok.group!].reverse(), 0, pos, dir, false, null);
		if (e !== -2) {
			if (record) hits[k] = [];
			const r = matchRow(toks, k + 1, e, dir, record, done);
			if (r !== -2) return r;
		}
		return matchRow(toks, k + 1, pos, dir, record, done);
	}
	if (!edge) {
		const key = tok.label ? tok.src.replace(/\[.*$/, '') : '';
		const before = key ? bound.get(key) : undefined;
		if (matchOne(tok, W[pos])) {
			if (record) hits[k] = [W[pos]];
			const r = matchRow(toks, k + 1, pos + dir, dir, record, done);
			if (r !== -2) return r;
		}
		if (key && before === undefined) bound.delete(key);
	}
	if (tok.opt) {
		if (record) hits[k] = [];
		return matchRow(toks, k + 1, pos, dir, record, done);
	}
	return -2;
}

function envOk(line: Line, from: number, to: number): boolean {
	const snap = bound.size ? new Map(bound) : null;
	const reset = () => { bound.clear(); if (snap) for (const [k, v] of snap) bound.set(k, v); };
	const one = (e: Env) => {
		const ok = matchRow(e.l, 0, from - 1, -1, false, null) !== -2 && matchRow(e.r, 0, to, 1, false, null) !== -2;
		if (bound.size) reset();
		return ok;
	};
	if (line.envs.length && !line.envs.some(one)) return false;
	return !(line.not.length && line.not.some(one));
}

function build(line: Line, out: number[]) {
	let acc = false;
	for (const h of hits) if (h) for (const s of h) if (s & ACC) acc = true;
	const start = out.length;
	let dropped = false;
	for (let k = 0; k < line.out.length; k++) {
		const t = line.out[k];
		let v: number;
		if (t.t === 'seg') {
			v = t.id! | (t.acc ? ACC : 0);
		} else if (t.t === 'copy') {
			const h = hits[t.n!];
			if (!h || !h.length) continue;
			v = h[h.length - 1];
		} else if (t.label) {
			// the last sound that carried this number: C1 C1 > C1 turns ttʰ into tʰ
			let found = -1;
			const name = t.src.replace(/\[.*$/, '');
			line.target.forEach((x, j) => { if (x.label === t.label && x.src.replace(/\[.*$/, '') === name && hits[j]?.length) found = hits[j][hits[j].length - 1]; });
			if (found < 0) continue;
			v = found;
		} else {
			const j = t.from ?? k;
			const h = hits[j];
			if (!h || !h.length) continue;
			const at = line.target[j].list!.indexOf(h[h.length - 1] & ID);
			v = t.list![at] | (h[h.length - 1] & ACC);
		}
		if (t.mods) for (const m of t.mods) {
			v = FAM.inv.change(v, m);
			if (m === '-acc' || m === 'unacc') dropped = true;
		}
		out.push(v);
	}
	if (acc && !dropped) {
		let any = false;
		for (let i = start; i < out.length; i++) if (out[i] & ACC) any = true;
		if (!any) for (let i = start; i < out.length; i++) if (FAM.inv.feats[out[i] & ID].v) { out[i] |= ACC; break; }
	}
}

/** Try one line at one place. Returns the number of sounds taken, or -1. */
function tryLine(line: Line, i: number): number {
	bound.clear();
	hits = [];
	if (line.simple) {
		const n = line.target.length;
		if (i + n > LEN) return -1;
		for (let k = 0; k < n; k++) {
			if (!matchOne(line.target[k], W[i + k])) return -1;
			hits[k] = [W[i + k]];
		}
		return envOk(line, i, i + n) ? n : -1;
	}
	let end = -1;
	matchRow(line.target, 0, i, 1, true, (e) => {
		if (e === i || !envOk(line, i, e)) return false;
		end = e;
		return true;
	});
	return end < 0 ? -1 : end - i;
}

function firstOk(line: Line, seg: number): boolean {
	const m = line.first;
	if (!m) return true;
	const id = seg & ID;
	if (!m[id]) {
		const t = line.target[0];
		m[id] = (t.t === 'seg' ? t.id === id : has(t, id)) ? 1 : 2;
	}
	return m[id] === 1;
}

/** Geminate aspirates are written with a plain first half: ttʰ. */
function tidy(w: number[]): number[] {
	const inv = FAM.inv;
	for (let i = 0; i + 1 < w.length; i++) {
		const a = w[i] & ID;
		if (a === (w[i + 1] & ID) && inv.plain[a] !== a) w[i] = inv.plain[a];
	}
	return w;
}

let PICK: ((site: number) => boolean) | null = null;
let SITE = 0;
/** At how many places of the word the law changes something. */
export function sites(law: Law, w: number[], fam: Family): number {
	PICK = () => true;
	SITE = 0;
	applyLaw(law, w, fam);
	PICK = null;
	return SITE;
}
/** The law at some of its places only. */
export function applyAt(law: Law, w: number[], fam: Family, pick: (site: number) => boolean): number[] {
	PICK = pick;
	SITE = 0;
	const out = applyLaw(law, w, fam);
	PICK = null;
	return out;
}

/** Run one law on one word. Returns the same array if nothing changed. */
export function applyLaw(law: Law, w: number[], fam: Family): number[] {
	FAM = fam;
	let cur = w;
	const again = law.lines.some((l) => l.repeat);
	for (let round = 0; round < (again ? 12 : 1); round++) {
		const next = law.lines.some((l) => l.rtl) ? passRtl(law, cur) : pass(law, cur);
		if (next === cur) break;
		cur = next;
	}
	return cur;
}

function pass(law: Law, w: number[]): number[] {
	W = w;
	LEN = w.length;
	let out: number[] | null = null;
	let i = 0;
	while (i <= LEN) {
		let n = -1;
		let line: Line | null = null;
		let inserted = false;
		for (const l of law.lines) {
			if (!l.target.length) {
				if (inserted) continue;
				bound.clear();
				hits = [];
				if (envOk(l, i, i) && (!PICK || PICK(SITE++))) {
					out ??= w.slice(0, i);
					build(l, out);
					inserted = true;
				}
				continue;
			}
			if (i >= LEN || !firstOk(l, w[i])) continue;
			n = tryLine(l, i);
			if (n > 0) { line = l; break; }
		}
		if (line) {
			const before = out ? out.length : i;
			const o: number[] = [];
			build(line, o);
			let changed = o.length !== n;
			for (let k = 0; !changed && k < n; k++) if (o[k] !== w[i + k]) changed = true;
			if (changed && PICK && !PICK(SITE++)) {
				if (out) out.push(...w.slice(i, i + n));
				i += n;
				continue;
			}
			if (changed && !out) out = w.slice(0, before);
			if (out) out.push(...o);
			i += n;
		} else {
			if (i < LEN && out) out.push(w[i]);
			i++;
		}
	}
	return out ? tidy(out) : w;
}

/** From the end of the word to the front, each step reading what the last one left. */
function passRtl(law: Law, w: number[]): number[] {
	let cur = w;
	for (let i = w.length; i >= 0; i--) {
		W = cur;
		LEN = cur.length;
		if (i > LEN) continue;
		for (const l of law.lines) {
			if (l.target.length && (i >= LEN || !firstOk(l, cur[i]))) continue;
			const n = l.target.length ? tryLine(l, i) : (bound.clear(), (hits = []), envOk(l, i, i) ? 0 : -1);
			if (n < 0) continue;
			const o: number[] = [];
			build(l, o);
			if (PICK && !PICK(SITE++)) break;
			cur = tidy([...cur.slice(0, i), ...o, ...cur.slice(i + n)]);
			break;
		}
	}
	return cur.length === w.length && cur.every((x, k) => x === w[k]) ? w : cur;
}

export function run(laws: Law[], w: number[], fam: Family, skip?: Set<number> | null): number[] {
	let cur = w;
	for (let k = 0; k < laws.length; k++) {
		if (laws[k].off || skip?.has(k)) continue;
		cur = applyLaw(laws[k], cur, fam);
	}
	return cur;
}

// ---- reading a file of laws ----------------------------------------------------------------------

export type LawFile = {
	stages: Stage[];
	langs: Record<string, string[]>; // language → the groups it belongs to
	laws: Law[];
	odd: Law[]; // known irregular changes, never applied by themselves
	spell: Record<string, string>; // language → how its output is written
	books: Record<string, Book>; // by the name that the references use
	top: string[]; // the lines before the laws: languages, books, classes, sounds
};

export function parseLaw(text: string, head: Partial<Law>, fam: Family): Law {
	const law: Law = { id: '', name: '', stage: '', sel: '', date: '', ref: '', note: '', ...head, text, lines: [], errors: [] };
	text.split('\n').forEach((raw, n) => {
		if (!raw.replace(/;.*$/, '').trim()) return;
		try {
			law.lines.push(parseLine(raw, fam));
		} catch (e) {
			if (e instanceof LawSyntax) law.errors.push({ line: n, at: e.at, len: e.len, msg: e.message });
			else throw e;
		}
	});
	return law;
}

/** `languages` are those of the family; one that goes by another id here than in the file has the same laws under both. */
export function parseFile(text: string, fam: Family, languages: { id: string; code?: string }[] = []): LawFile {
	const file: LawFile = { stages: [], langs: {}, laws: [], odd: [], spell: {}, books: {}, top: [] };
	let irregular = false;
	let head: Partial<Law> | null = null;
	let body: string[] = [];
	const close = () => {
		if (head) {
			const law = parseLaw(body.join('\n'), head, fam);
			(irregular ? file.odd : file.laws).push(law);
		}
		head = null;
		body = [];
	};
	for (const raw of text.split('\n')) {
		const s = raw.trimEnd();
		if (/^#[^#]/.test(s) || s === '#') continue;
		if (/^(%lang|%sound|%spell|%book|class)\s/.test(s)) file.top.push(s);
		if (s.startsWith('%sound')) {
			const m = s.slice(6).match(/^\s*(\S+)\s*=\s*(.*)$/);
			if (m) fam.inv.define(m[1], m[2].split(/\s+/).filter(Boolean));
			for (const c of fam.classes.values()) c.mask?.fill(0);
			continue;
		}
		if (s.startsWith('%stage')) {
			close();
			const [id, name, date] = s.slice(6).split('|').map((x) => x.trim());
			file.stages.push({ id, name: name ?? id, date: date ?? '' });
			continue;
		}
		if (s.startsWith('%irregular')) {
			close();
			irregular = true;
			continue;
		}
		if (s.startsWith('%lang')) {
			for (const one of s.slice(5).split('|')) {
				const m = one.match(/^\s*(\S+)\s*=\s*(.*)$/);
				if (m) file.langs[m[1]] = m[2].split(/\s+/).filter(Boolean);
			}
			continue;
		}
		if (s.startsWith('%spell')) {
			const m = s.slice(6).match(/^\s*(\S+)\s*:\s*(.*)$/);
			if (m) file.spell[m[1]] = (file.spell[m[1]] ? file.spell[m[1]] + '\n' : '') + m[2];
			continue;
		}
		if (s.startsWith('%book')) {
			const [title, scan = '', pages = ''] = s.slice(s.indexOf('=') + 1).split('|').map((x) => x.trim());
			file.books[s.slice(5, s.indexOf('=')).trim()] = { title, scan, pages: Object.fromEntries(pages.split(/\s+/).filter(Boolean).map((p) => p.split('='))) };
			continue;
		}
		if (/^class\s/.test(s)) {
			const m = s.slice(6).match(/^\s*(\S+)\s*=\s*([^;]*)(?:;\s*(.*))?$/);
			if (m) fam.define(m[1], m[2], m[3] ?? '');
			continue;
		}
		if (s.startsWith('## ')) {
			close();
			const [id, name, sel, date, ref, place] = s.slice(3).split('|').map((x) => x.trim());
			if (irregular) head = { id, name: name ?? id, sel: (sel ?? '').replace(/^\[|\]$/g, ''), kind: date ?? '', ref: ref ?? '', place: place ?? '', date: '', stage: '', note: '' };
			else head = { id, name: name ?? id, sel: (sel ?? '').replace(/^\[|\]$/g, ''), date: date ?? '', ref: ref ?? '', stage: file.stages[file.stages.length - 1]?.id ?? '', note: '' };
			continue;
		}
		if (!head) continue;
		if (s.startsWith(';')) head.note = (head.note ? head.note + ' ' : '') + s.slice(1).trim();
		else if (s === '! off') head.off = true;
		else if (s.startsWith('?')) {
			const [kind, note] = s.slice(1).split('|').map((x) => x.trim());
			head.fails = { kind, note: note ?? '' };
		}
		else if (s.trim()) body.push(s);
	}
	close();
	for (const { id, code } of languages) if (code && file.langs[code]) file.langs[id] = [code, ...file.langs[code]];
	return file;
}

/** One law as it stands in a file. What somebody has typed goes on one line, and a bar in it would end the field. */
export function writeLaw(l: Law): string {
	const line = (s: string) => s.replace(/\s+/g, ' ').trim();
	const field = (s: string) => line(s).replaceAll('|', '/');
	const head = ['## ' + l.id, l.name, l.sel];
	if (l.kind !== undefined) head.push(l.kind, l.ref, l.place ?? '');
	else if (l.date || l.ref) head.push(l.date, l.ref);
	while (head.length && !head[head.length - 1]) head.pop();
	const out = [head.map(field).join(' | ')];
	if (l.note) out.push('; ' + line(l.note));
	if (l.fails?.kind) out.push('? ' + l.fails.kind + (l.fails.note ? ' | ' + field(l.fails.note) : ''));
	if (l.off) out.push('! off');
	return [...out, l.text.trim()].join('\n');
}

/** The laws of one language, in order. A law without a group belongs to every language of its file. */
export function lawsOf(file: LawFile, lang: string): Law[] {
	return pick(file, lang, file.laws);
}
export function oddOf(file: LawFile, lang: string): Law[] {
	return pick(file, lang, file.odd);
}
function pick(file: LawFile, lang: string, all: Law[]): Law[] {
	const groups = new Set([...(file.langs[lang] ?? []), lang]);
	return all.filter((l) => {
		const words = l.sel.split(/\s+/).filter(Boolean);
		if (!words.length) return true;
		const plus = words.filter((w) => w[0] !== '-');
		const minus = words.filter((w) => w[0] === '-').map((w) => w.slice(1));
		return (!plus.length || plus.some((w) => groups.has(w))) && !minus.some((w) => groups.has(w));
	});
}

export { LawSyntax };
