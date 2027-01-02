// Sounds: cutting a word into segments, and what kind of sound each one is.
//
// A segment is one letter with its marks: ḍʰ, r̩, ā̃, ŋ. Every segment gets a small number, so that
// laws can be run on thousands of words at every keystroke.

export const ACC = 1 << 14; // the word accent, kept beside the letter (á is a + ACC)
export const ID = ACC - 1;

export type Feat = {
	v: boolean; // vowel or syllabic consonant
	kind: 'vowel' | 'stop' | 'nasal' | 'sibilant' | 'fricative' | 'liquid' | 'glide' | 'laryngeal' | 'other';
	place: string;
	voiced: boolean;
	asp: boolean;
	long: boolean;
	nas: boolean; // nasalised vowel
	height: string;
	back: string;
	syl: boolean; // r̩ l̩
};

const VOWELS: Record<string, [string, string]> = {
	a: ['low', 'central'], i: ['high', 'front'], u: ['high', 'back'], e: ['mid', 'front'], o: ['mid', 'back'],
	ə: ['mid', 'central'], ɨ: ['high', 'central'], ʉ: ['high', 'central'], æ: ['low', 'front'], ɛ: ['mid', 'front'],
	ɔ: ['mid', 'back'], ɪ: ['high', 'front'], ʊ: ['high', 'back'], ʌ: ['low', 'central'], ɑ: ['low', 'back'],
	ɒ: ['low', 'back'], ɐ: ['low', 'central'], ø: ['mid', 'front'], œ: ['mid', 'front'], ɯ: ['high', 'back'],
	ɤ: ['mid', 'back'], ɘ: ['mid', 'central'], ʏ: ['high', 'front'], ẹ: ['mid', 'front'], ọ: ['mid', 'back'], V: ['any', 'any']
};

/** Kashmiri: short vowels written above the line, and ü, which elsewhere is a u that stands apart from the vowel before it. */
const RAISED: typeof VOWELS = { ᵃ: ['low', 'central'], ⁱ: ['high', 'front'], ᵘ: ['high', 'back'], 'ᵘ\u0308': ['high', 'central'], ü: ['high', 'central'] };

type Con = [Feat['kind'], string, boolean];
const CONS: Record<string, Con> = {
	k: ['stop', 'velar', false], g: ['stop', 'velar', true], ɡ: ['stop', 'velar', true], ŋ: ['nasal', 'velar', true],
	q: ['stop', 'uvular', false], x: ['fricative', 'velar', false], ɣ: ['fricative', 'velar', true], ʁ: ['fricative', 'uvular', true],
	χ: ['fricative', 'uvular', false],
	c: ['stop', 'palatal', false], j: ['stop', 'palatal', true], ɟ: ['stop', 'palatal', true], ñ: ['nasal', 'palatal', true],
	ɲ: ['nasal', 'palatal', true], č: ['stop', 'palatal', false], ǰ: ['stop', 'palatal', true],
	ʦ: ['stop', 'alveolar', false], ʣ: ['stop', 'alveolar', true], ć: ['stop', 'palatal', false], ȷ́: ['stop', 'palatal', true], ȷ: ['stop', 'palatal', true],
	ṭ: ['stop', 'retroflex', false], ḍ: ['stop', 'retroflex', true], ʈ: ['stop', 'retroflex', false], ɖ: ['stop', 'retroflex', true],
	ṇ: ['nasal', 'retroflex', true], ɳ: ['nasal', 'retroflex', true],
	t: ['stop', 'dental', false], d: ['stop', 'dental', true], n: ['nasal', 'dental', true],
	ṯ: ['stop', 'alveolar', false], ḏ: ['stop', 'alveolar', true], ṉ: ['nasal', 'alveolar', true],
	p: ['stop', 'labial', false], b: ['stop', 'labial', true], m: ['nasal', 'labial', true],
	ɓ: ['stop', 'labial', true], ɗ: ['stop', 'dental', true], ɠ: ['stop', 'velar', true], ʄ: ['stop', 'palatal', true], ᶑ: ['stop', 'retroflex', true],
	ṁ: ['nasal', 'any', true],
	y: ['glide', 'palatal', true], v: ['glide', 'labial', true], w: ['glide', 'labial', true], ʋ: ['glide', 'labial', true],
	ɥ: ['glide', 'palatal', true],
	r: ['liquid', 'dental', true], l: ['liquid', 'dental', true], ṛ: ['liquid', 'retroflex', true], ɽ: ['liquid', 'retroflex', true],
	ḷ: ['liquid', 'retroflex', true], ɭ: ['liquid', 'retroflex', true], ḻ: ['liquid', 'retroflex', true], ẓ: ['liquid', 'retroflex', true],
	ɻ: ['liquid', 'retroflex', true], ṟ: ['liquid', 'alveolar', true], ɾ: ['liquid', 'dental', true], ʎ: ['liquid', 'palatal', true],
	ś: ['sibilant', 'palatal', false], ṣ: ['sibilant', 'retroflex', false], s: ['sibilant', 'dental', false],
	š: ['sibilant', 'palatal', false], ž: ['sibilant', 'palatal', true], ź: ['sibilant', 'palatal', true], z: ['sibilant', 'dental', true],
	ʃ: ['sibilant', 'palatal', false], ʒ: ['sibilant', 'palatal', true], ʂ: ['sibilant', 'retroflex', false], ʐ: ['sibilant', 'retroflex', true],
	f: ['fricative', 'labial', false], β: ['fricative', 'labial', true], θ: ['fricative', 'dental', false], δ: ['fricative', 'dental', true],
	ð: ['fricative', 'dental', true], h: ['fricative', 'glottal', true], ɦ: ['fricative', 'glottal', true], ḣ: ['fricative', 'glottal', false],
	ḥ: ['fricative', 'glottal', false], H: ['laryngeal', 'glottal', false], ʔ: ['stop', 'glottal', false], ˀ: ['stop', 'glottal', false]
};

const KINDS = new Set(['stop', 'nasal', 'sibilant', 'fricative', 'liquid', 'glide', 'laryngeal']);
const PRE = 'ˀⁿᵐᵑᶮᶯ'; // written before the letter they belong to
const POST = /[ʰʱʷʲʳˠˤᵘⁱː̯₀-₉]/; // … and after it: k₂ is one sound
const MARK = /\p{M}/u;
const VBASE = new Set(Object.keys(VOWELS));

export type SoundOptions = {
	diphthongs?: string[];
	/** A long vowel is two vowels, because the accent can stand on either: ā̂ is á a, ā̌ is a á. */
	halves?: boolean;
	/** A small raised vowel is a sound of its own, and ü another vowel than u: Kashmiri gurᵘ, kürᵘ̈. */
	raised?: boolean;
};

export class Inventory {
	names: string[] = [''];
	feats: Feat[] = [{ v: false, kind: 'other', place: '', voiced: false, asp: false, long: false, nas: false, height: '', back: '', syl: false }];
	ids = new Map<string, number>();
	plain: number[] = [0]; // the same sound without aspiration
	diph: Set<string>;
	halves: boolean;
	raised: boolean;
	over: Record<string, Partial<Feat>>;
	constructor(opts: SoundOptions & { over?: Record<string, Partial<Feat>> } = {}) {
		this.diph = new Set(opts.diphthongs ?? []);
		this.halves = !!opts.halves;
		this.raised = !!opts.raised;
		this.over = opts.over ?? {};
	}
	id(name: string): number {
		const known = this.ids.get(name);
		if (known !== undefined) return known;
		const n = this.names.length;
		this.names.push(name);
		this.ids.set(name, n);
		this.feats.push(this.describe(name));
		this.plain.push(n);
		if (name.endsWith('ʰ')) this.plain[n] = this.id(name.slice(0, -1));
		return n;
	}
	/** Says what a letter stands for in this family: j = glide palatal voiced. */
	define(letter: string, words: string[]) {
		const o: Partial<Feat> = {};
		for (const w of words) {
			if (KINDS.has(w)) o.kind = w as Feat['kind'];
			else if (w === 'voiced' || w === 'voiceless') o.voiced = w === 'voiced';
			else o.place = w;
		}
		this.over = { ...this.over, [letter]: o };
		this.names.forEach((n, i) => { if (i) this.feats[i] = this.describe(n); });
	}
	describe(name: string): Feat {
		const f: Feat = { v: false, kind: 'other', place: '', voiced: false, asp: name.includes('ʰ') || name.includes('ʱ'), long: false, nas: false, height: '', back: '', syl: false };
		if (this.diph.has(name)) {
			const [h, b] = VOWELS[name[1]] ?? ['', ''];
			return { ...f, v: true, kind: 'vowel', voiced: true, long: true, height: h, back: b };
		}
		const d = name.normalize('NFD');
		const nas = d.includes('\u0303');
		const long = d.includes('\u0304') || name.includes('ː');
		// the letter without length and nasal mark, but with the dot or ring that makes it another letter
		const core = d.replace(/[\u0303\u0304\u0306\u0301\u0300ːʰʱʷʲʳ]/g, '').normalize('NFC');
		const letter = name.replace(/[ʰʱʷʲʳː]/g, '').normalize('NFC');
		const bare = core[0] && PRE.includes(core[0]) && core.length > 1 ? core.slice(1) : core;
		if (d.includes('\u0329') || d.includes('\u0325')) {
			const base = d.replace(/[\u0329\u0325\u0303\u0304\u0301\u0300]/g, '').normalize('NFC');
			if ('rlmnṛḷ'.includes(base)) return { ...f, v: true, syl: true, kind: 'vowel', place: CONS[base]?.[1] ?? '', voiced: true, long, nas, height: 'syllabic', back: '' };
		}
		const vowel = (this.raised ? RAISED[bare] : undefined) ?? VOWELS[bare] ?? VOWELS[bare[0]];
		if (vowel) {
			const [h, b] = vowel;
			return { ...f, v: true, kind: 'vowel', voiced: true, long, nas, height: h, back: b };
		}
		const c = CONS[letter] ?? CONS[bare] ?? CONS[d[0]];
		if (c) Object.assign(f, { kind: c[0], place: c[1], voiced: c[2], long });
		return { ...f, ...(this.over[letter] ?? {}) };
	}
	/** Cut a word into segments. Accent marks on vowels become a flag. */
	cut(word: string, diphthongs = true): number[] {
		let s = word.normalize('NFD');
		if (this.halves) s = s.replace(/([aeiou]\u0323?)\u0304([\u0301\u0302\u030c]?)/g, (_, v, tone) => (tone === '\u030c' ? `${v}${v}\u0301` : tone ? `${v}\u0301${v}` : v + v));
		const out: number[] = [];
		let i = 0;
		while (i < s.length) {
			let seg = '';
			while (i < s.length - 1 && PRE.includes(s[i]) && !MARK.test(s[i + 1]) && /[a-zʈɖɟʔ]/u.test(s[i + 1]) && !VBASE.has(s[i + 1])) seg += s[i++];
			const base = s[i++];
			seg += base;
			let acc = false;
			let hiatus = false;
			while (i < s.length && (MARK.test(s[i]) || (POST.test(s[i]) && !(this.raised && RAISED[s[i]])))) {
				const m = s[i++];
				const onVowel = VBASE.has(base) || seg.includes('\u0329') || seg.includes('\u0325') || (('rl'.includes(base) && (s[i] === '\u0329' || s[i] === '\u0325')));
				if ((m === '\u0301' || m === '\u0300') && onVowel) acc = true;
				else if (m === '\u0308' && !(this.raised && !this.feats[(out.at(-1) ?? 0) & ID].v)) hiatus = true;
				else seg += m;
			}
			// ring below may come after the accent mark
			let name = order(seg);
			// a diphthong is one sound; aï is written where the two vowels stay apart
			if (diphthongs && !hiatus && out.length && (base === 'i' || base === 'u') && name.length === 1) {
				const prev = out[out.length - 1];
				const both = this.names[prev & ID] + name;
				if (this.diph.has(both)) {
					out[out.length - 1] = this.id(both) | (prev & ACC) | (acc ? ACC : 0);
					continue;
				}
			}
			out.push(this.id(name) | (acc ? ACC : 0));
		}
		return out;
	}
	/** Write segments out again. Vowels in hiatus that would read as a diphthong get a diaeresis. */
	spell(w: ArrayLike<number>): string {
		let s = '';
		let prev = '';
		for (let i = 0; i < w.length; i++) {
			let n = this.names[w[i] & ID];
			if (this.diph.has(prev + n)) n = n === 'i' ? 'ï' : n === 'u' ? 'ü' : n;
			prev = this.names[w[i] & ID];
			if (w[i] & ACC) n = accent(n);
			s += n;
		}
		if (!this.halves) return s;
		return s.normalize('NFD').replace(/([aeiou]\u0323?)(\u0301?)\1(?!\u0323)(\u0301?)/g, (_, v, first, second) => v + '\u0304' + (first ? '\u0302' : second ? '\u030c' : '')).normalize('NFC');
	}
	/** Change one property of a sound: V[long], T[voiced], C[asp] … */
	change(id: number, mod: string): number {
		const acc = id & ACC;
		const n = this.names[id & ID];
		const m = mod.replace(/^\+/, '');
		if (m === 'acc' || m === 'stress') return id | ACC;
		if (m === '-acc' || m === 'unacc' || m === '-stress') return id & ID;
		const r = CHANGE[m]?.(n, this) ?? n;
		return this.id(r) | acc;
	}
}

function accent(n: string): string {
	if (n.length === 2 && 'aeo'.includes(n[0]) && 'iu'.includes(n[1])) return (n[0] + '\u0301').normalize('NFC') + n[1];
	const d = n.normalize('NFD');
	return (d + '\u0301').normalize('NFC');
}

const VOICE: Record<string, string> = { k: 'g', c: 'j', ṭ: 'ḍ', t: 'd', p: 'b', ʈ: 'ɖ', ṯ: 'ḏ', č: 'ǰ', ć: 'ȷ́', ʦ: 'ʣ', s: 'z', ś: 'ź', š: 'ž', ṣ: 'ẓ', x: 'ɣ', f: 'β', θ: 'δ' };
const UNVOICE: Record<string, string> = Object.fromEntries(Object.entries(VOICE).map(([a, b]) => [b, a]));
const PLACE: Record<string, Record<string, string>> = {
	retroflex: { t: 'ṭ', d: 'ḍ', n: 'ṇ', s: 'ṣ', l: 'ḷ', r: 'ṛ', ś: 'ṣ', c: 'ṭ', j: 'ḍ', ñ: 'ṇ', ṯ: 'ṭ', ṉ: 'ṇ', ṁ: 'ṇ', m: 'ṇ', ŋ: 'ṇ' },
	dental: { ṭ: 't', ḍ: 'd', ṇ: 'n', ṣ: 's', ḷ: 'l', ś: 's', ṯ: 't', ṉ: 'n', ṁ: 'n', ñ: 'n', ŋ: 'n', m: 'n' },
	palatal: { t: 'c', d: 'j', n: 'ñ', s: 'ś', k: 'c', g: 'j', ṁ: 'ñ', ŋ: 'ñ', m: 'ñ', ṇ: 'ñ' },
	labial: { n: 'm', ṁ: 'm', ŋ: 'm', ñ: 'm', ṇ: 'm' },
	velar: { n: 'ŋ', ṁ: 'ŋ', m: 'ŋ', ñ: 'ŋ', ṇ: 'ŋ', c: 'k', j: 'g' }
};
/** Marks in one order: length before nasality (ā̃), so that equal sounds are equal strings. */
const order = (n: string): string => {
	const d = n.normalize('NFD');
	const i = d.indexOf('\u0303'), j = d.indexOf('\u0304');
	return (i >= 0 && j > i ? d.slice(0, i) + '\u0304\u0303' + d.slice(i + 1).replace('\u0304', '') : d).normalize('NFC');
};
const mark = (n: string, m: string) => {
	const d = n.normalize('NFD');
	return d.includes(m) ? n : order(d[0] + m + d.slice(1));
};
const unmark = (n: string, m: string) => n.normalize('NFD').replace(m, '').normalize('NFC');
const onBase = (n: string, table: Record<string, string>) => {
	const asp = n.endsWith('ʰ');
	const b = asp ? n.slice(0, -1) : n;
	return (table[b] ?? b) + (asp ? 'ʰ' : '');
};
export const CHANGE: Record<string, (n: string, inv: Inventory) => string> = {
	long: (n) => (n === 'V' ? n : mark(n, '\u0304')),
	short: (n) => unmark(n, '\u0304'),
	nasal: (n) => mark(n, '\u0303'),
	oral: (n) => unmark(n, '\u0303'),
	asp: (n) => (n.endsWith('ʰ') ? n : n + 'ʰ'),
	plain: (n) => n.replace(/ʰ$/, ''),
	voiced: (n) => onBase(n, VOICE),
	voiceless: (n) => onBase(n, UNVOICE),
	retroflex: (n) => onBase(n, PLACE.retroflex),
	dental: (n) => onBase(n, PLACE.dental),
	palatal: (n) => onBase(n, PLACE.palatal),
	labial: (n) => onBase(n, PLACE.labial),
	velar: (n) => onBase(n, PLACE.velar)
};
CHANGE.nas = CHANGE.nasal;
CHANGE['-nas'] = CHANGE['-nasal'] = CHANGE.oral;
CHANGE['-long'] = CHANGE.short;
CHANGE['-asp'] = CHANGE.plain;
CHANGE['-voiced'] = CHANGE.voiceless;
CHANGE.retro = CHANGE.retroflex;

/** Tests used inside brackets when matching: C[voiced], V[long], Stop[-asp] … */
export function test(f: Feat, name: string): boolean | null {
	const neg = name[0] === '-';
	const n = name.replace(/^[+-]/, '');
	let r: boolean;
	switch (n) {
		case 'long': r = f.long; break;
		case 'short': r = !f.long; break;
		case 'nasal': case 'nas': r = f.nas || f.kind === 'nasal'; break;
		case 'oral': r = !(f.nas || f.kind === 'nasal'); break;
		case 'voiced': r = f.voiced; break;
		case 'voiceless': r = !f.voiced; break;
		case 'asp': r = f.asp; break;
		case 'plain': r = !f.asp; break;
		case 'front': case 'back': case 'central': r = f.back === n; break;
		case 'high': case 'mid': case 'low': r = f.height === n; break;
		case 'labial': case 'dental': case 'alveolar': case 'palatal': case 'velar': case 'uvular': case 'glottal': r = f.place === n; break;
		case 'retroflex': case 'retro': r = f.place === 'retroflex'; break;
		default: return null;
	}
	return neg ? !r : r;
}
