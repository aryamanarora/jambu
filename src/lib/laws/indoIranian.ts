// Proto-Indo-Iranian and its two branches, Old Indo-Aryan and Proto-Iranian. The books cite one word in
// different ways: a noun stands in the nominative in Proto-Indo-Iranian (*Hagníš) and as a stem in the
// branches (agní-, *agni-), and Indian grammar gives a root the shape that it has before a consonant
// (√budʰ beside *bʰawdʰ-). So each word is put into the form in which the other one stands, and the page
// says which form that is.

import { Language, type Basis, type Built, type Reading, type Word } from './language.ts';
import type { FamilyInfo } from './source.ts';
import { oldIndoAryan } from './spellings.ts';

const nfc = (s: string) => s.normalize('NFC');
const nfd = (s: string) => s.normalize('NFD');
const unique = <T>(list: T[]) => [...new Set(list)];

/** Every way to read a form that leaves something open: (s)kart, hwap/f, ap/fšah, fraś/prś. */
export function ways(form: string): string[] {
	const open = form.match(/^(.*?)\(([^()]*)\)(.*)$/);
	if (open) return unique([open[1] + open[3], open[1] + open[2] + open[3]].flatMap(ways));
	const [one, two] = form.split('/');
	if (two === undefined) return [form];
	const [a, b] = [one, two].map((x) => [...x.replace(/^\*/, '')]);
	// the sound before the bar and the one after it, or two whole forms
	if (b.length === 1 || b.length > a.length) return [[...a, ...b.slice(1)], [...a.slice(0, -1), ...b]].map((x) => x.join(''));
	return [a, b].map((x) => x.join(''));
}

/** A root without the vowel between its consonants: bʰawdʰ > bʰudʰ, kart > kr̩t, grabʰ > gr̩bʰ. */
const ALONE: Record<string, string> = { y: 'i', w: 'u', r: 'r̩', l: 'l̩' };
function zeroGrade(root: string): string[] {
	const m = nfd(root).match(/^([^a]*)a(?!\u0304)(.*)$/);
	if (!m) return [];
	const [, before, after] = m.map((x) => nfc(x ?? ''));
	if (ALONE[after[0]]) return [before + ALONE[after[0]] + after.slice(1)];
	const out = [], alone = ALONE[before.at(-1) ?? ''];
	if (alone) out.push(before.slice(0, -1) + alone + after);
	if (/^[nm][^H]/.test(after)) {
		out.push(before + 'a' + after.slice(1));
		if (alone) out.push(before.slice(0, -1) + alone + after.slice(1));
	}
	// s became š after i, u and r̩ long before
	return out.map((z) => z.replace(/(?<=i|u|r̩)s(?!t?H?ʰ)/, 'š'));
}
/** The other way round, for the few roots that stand without that vowel: duš > dawš. */
const fullGrade = (root: string) => (/a/.test(nfd(root)) ? root : root.replace(/r̩|[iu]/, (v) => ({ i: 'ay', u: 'aw' })[v] ?? 'ar'));
const PALATAL: [RegExp, string][] = [[/gʰ(H?)$/, 'ǰʰ$1'], [/k(H?)$/, 'č$1'], [/g(H?)$/, 'ǰ$1']];
/** The same root before an ending that began with an old *e, which made a velar palatal: wak > wač. */
const palatal = (root: string) => PALATAL.reduce((f, [from, to]) => (f === root ? f.replace(from, to) : f), root);
/** The other way round: hawč > hawk, before an ending that began otherwise. */
const velar = (root: string) => root.replace(/(č|ǰ)(?=ʰ?H?$)/, (c) => ({ č: 'k', ǰ: 'g' })[c]!);

/** A hyphen stands at the end of a root, and also at the end of a stem: *ayša-. That one ends in a vowel. */
const isStem = (w: Word) => /[aiu]\u0304?[\u0300\u0301]?-$/.test(nfd(w.head.form));
const isRoot = (w: Word) => w.head.form.endsWith('-') && !isStem(w);
/** The shapes of a root that the books may have chosen, the one in the dictionary first. */
function grades(head: string): Basis[] {
	const out: Basis[] = [];
	// with the hyphen, because an ending follows and not the end of the word
	const add = (root: string, label: string) => { if (!out.some((b) => b.form === root + '-')) out.push({ form: root + '-', label }); };
	for (const root of ways(head.replace(/-$/, ''))) {
		add(root, '');
		const e = palatal(root);
		for (const z of zeroGrade(root)) add(z, 'zero grade');
		add(fullGrade(root), 'full grade');
		add(e, 'palatal');
		for (const z of zeroGrade(e)) add(z, 'zero grade, palatal');
		if (/^gʰ/.test(root)) add(root.replace(/^gʰ/, 'ǰʰ'), 'palatal');
		add(velar(root), 'velar');
	}
	return out;
}
/** A form of the attested word, and which one that is, if it is not the one in the dictionary. */
type Form = { form: string; as?: string };
const readingsOf = (bases: Basis[], forms: Form[], cut: (form: string) => number[]): Reading[] => {
	const targets = forms.map(({ form, as }) => ({ target: cut(form), as }));
	return bases.flatMap((basis) => targets.map(({ target, as }) => ({ basis, target, verb: false, sure: true, as })));
};

/** What a word has after its stem: a vowel, and the sign of the nominative. */
const END = /(?:[aāiīuū]|r̩)?[ḣhmš]?$/;
const letters = (s: string) => nfc(nfd(s).replace(/[\u0300\u0301]/g, ''));
/** A word goes on where a shorter one ends, and not in the middle of a sound. */
const goesOn = (long: string, short: string) => long.startsWith(short) && /^[^ʰ\p{M}]/u.test(long.slice(short.length));
const LONG: Record<string, string> = { a: 'ā', ē: 'ai', ō: 'au' };
function built(out: string, word: string, root: boolean): Built | null {
	const [a, b] = [letters(out), letters(word)];
	if (root && goesOn(b, a)) return ['affix', 'made from the root with a suffix'];
	if (root && goesOn(b, a.replace(/[aēō]/, (v) => LONG[v]))) return ['affix', 'made from the root with a long vowel and a suffix'];
	if (b.length > 1 && goesOn(a, b)) return ['affix', 'the book gives only the root of it'];
	const [stem, other] = [a, b].map((x) => x.replace(END, ''));
	if (!root && stem.length > 1 && stem === other) return ['affix', 'the stem is regular, the ending is another'];
	return !root && stem.length > 1 && b.startsWith(stem) ? ['affix', 'the stem is regular, a suffix follows'] : null;
}

const ACUTE = '([\u0301\u0300]?)';
type Ending = [RegExp, string[]];
/** púnar > púnaḣ, tád > tát: the same form of the word, as it ends before a pause. */
const paused = (form: string) => form.replace(/[srṣ]$/, 'ḣ').replace(/dʰ?$/, 't');
const swap = (form: string, endings: Ending[]): Form[] => {
	const f = nfd(form);
	const [from, to] = endings.find(([from]) => from.test(f)) ?? [];
	if (!from) return [{ form }];
	return to!.map((x) => nfc(f.replace(from, x))).map((other) => (other === form ? { form } : { form: other, as: other === paused(form) ? 'before a pause' : 'in the nominative' }));
};

/** The nominative of an Old Indo-Aryan stem. Where the gender decides, each form that it can have. */
const NOMINATIVE: Ending[] = [
	[new RegExp(`r\u0329${ACUTE}$`), ['a\u0304$1']],
	[new RegExp(`([vm])a${ACUTE}nt$`), ['$1a\u0304$2n']],
	[new RegExp(`a${ACUTE}nt$`), ['a$1n']],
	[new RegExp(`a${ACUTE}n$`), ['a\u0304$1', 'a$1']],
	[new RegExp(`i${ACUTE}n$`), ['i\u0304$1']],
	[new RegExp(`a${ACUTE}s$`), ['a$1h\u0307', 'a\u0304$1h\u0307']],
	[new RegExp(`([iu])${ACUTE}(s|s\u0323)$`), ['$1$2h\u0307']],
	[new RegExp(`a${ACUTE}$`), ['a$1h\u0307', 'a$1m', 'a$1']],
	[new RegExp(`([iu]\u0304?)${ACUTE}$`), ['$1$2', '$1$2h\u0307']],
	[new RegExp(`o\u0304${ACUTE}$`), ['a$1uh\u0307']],
	[/r$/, ['h\u0307']],
	[/[cj]$/, ['k']],
	[/d\u02b0?$/, ['t']],
	[/s\u0323$/, ['t\u0323', 'h\u0307']],
	[/(s\u0301|h)$/, ['t\u0323']],
	// a stem of one syllable has a long vowel there: ap, ā́pas
	[new RegExp(`^([^aiu]*)a${ACUTE}(p)$`), ['$1a\u0304$2$3', '$&']]
];

class OldIndoAryan extends Language {
	apart = 0;
	spell(word: string) {
		return word.startsWith('√') ? this.roots1(word)[0] : oldIndoAryan(word).form;
	}
	whole(word: string) {
		return word.startsWith('√') ? word : '';
	}
	/** The roots in one cell of Turner's: √skr̩t, √kr̩t¹. */
	private roots1(cell: string): string[] {
		return cell.split(/[,:]\s*|\s+\(/).filter((x) => x.startsWith('√')).map((x) =>
			nfc(nfd(x).replace(/[√*?¹²³⁴ ).]/g, '').replace(/([kgcjtdpb]\u0323?)h/g, '$1ʰ').replace(/\u0325|(?<=r)\u0323/g, '\u0329')));
	}
	readings(w: Word): Reading[] {
		const root = isRoot(w), bases = root ? grades(w.head.form) : ways(w.head.form).map((form) => ({ form, label: '' }));
		if (w.whole?.startsWith('√')) {
			const roots = this.roots1(w.whole);
			// a root without a, ē or ō has the zero grade, so that is looked at first
			const zero = (b: Basis) => +!/^(zero|$)/.test(b.label) * 2 + +(b.label === '');
			if (!/[aāēō]/.test(letters(roots[0]))) bases.sort((a, b) => zero(a) - zero(b));
			return readingsOf(bases, roots.map((form) => ({ form })), (f) => this.cut(f));
		}
		const verb = /t(i|ay)$/.test(nfd(w.head.form).replace(/[\u0301\u0300]/g, ''));
		return readingsOf(bases, root || verb || isStem(w) ? [{ form: w.form }] : swap(w.form, NOMINATIVE), (f) => this.cut(f));
	}
	because(w: Word, out: number[], target: number[]): Built | null {
		const { inv } = this.fam, [is, word] = [inv.spell(out), inv.spell(target)];
		if (w.whole?.startsWith('√')) {
			// √gai for gā́yati: grammar has the y of the present in the root
			if (/(ai|ē|ō)$/.test(word) && is === word.replace(/(ai|ē|ō)$/, 'ā')) return ['affix', 'grammar names this root after its present with *-ya-: -ai, -ē and -ō for -ā'];
			if (/[iu]r$/.test(word) && is === word.replace(/[iu]r$/, 'ar')) return ['affix', 'grammar names this root as it stands before a vowel, where *r̩H became ir or ur'];
			if (/[aā]v$/.test(word) && is === word.replace(/[aā]v$/, 'ō')) return ['affix', 'grammar names this root as it stands before a vowel: -av and -āv for -ō'];
		}
		return built(is, word, isRoot(w));
	}
}

/** The nominative of a Proto-Iranian stem. */
const IRANIAN: Ending[] = [
	[/au$/, ['a\u0304us\u030c', 'aus\u030c', '$&']],
	// the last one is the plural: four
	[/(a\u0304?)r$/, ['a\u0304', '$1r', 'a\u0304r', 'a\u0304rah']],
	[/r$/, ['r\u0329s\u030c', 'r\u0329']],
	// some neuters have r in the nominative and n in the other cases
	[/a\u0304?n$/, ['a\u0304', 'a', 'r\u0329', 'ar', '$&']],
	[/a\u0304?h$/, ['ah', 'a\u0304h']],
	[/a$/, ['ah', 'am', 'a']],
	[/([iu])$/, ['$1s\u030c', '$1']],
	[/([aiu]\u0304)$/, ['$1', '$1h', '$1s\u030c']],
	[/nt$/, ['ns']],
	[/[td]$/, ['s', '$&']],
	[/p$/, ['fs\u030c']]
];
/** Cheung writes the laryngeals, the other dictionaries do not; so they are left out everywhere, and a vowel before them is long. */
const plain = (form: string) => nfc(nfd(form).replace(/uu(?=a)/g, 'uw').replace(/(?<![au]\u0304?)u(?=a)/g, 'w').replace(/(a|(?<!a)[iu])H(?=[^aiu\u0300-\u036f]|u?$)/g, '$1\u0304').replace(/H/g, ''));

/** A vowel whose length the book leaves open: nā̆d. */
const lengths = (form: string): string[] => {
	const f = nfd(form), open = /\u0304?\u0306/;
	return open.test(f) ? ['', '\u0304'].map((x) => nfc(f.replace(open, x))).flatMap(lengths) : [form];
};

class ProtoIranian extends Language {
	apart = 0;
	spell(word: string) {
		return word.replace(/^\*/, '').replace(/-/g, '');
	}
	whole(word: string) {
		return word;
	}
	readings(w: Word): Reading[] {
		const root = isRoot(w);
		const written = unique(ways(w.form).map(plain).flatMap(lengths));
		const forms = root || isStem(w) ? written.map((form) => ({ form })) : written.flatMap((f) => swap(f, IRANIAN)).filter((x, i, all) => all.findIndex((y) => y.form === x.form) === i);
		return readingsOf(root ? grades(w.head.form) : ways(w.head.form).map((form) => ({ form, label: '' })), forms, (f) => this.cut(f));
	}
	because(w: Word, out: number[], target: number[]): Built | null {
		return built(this.fam.inv.spell(out), this.fam.inv.spell(target), isRoot(w));
	}
}

export const INDO_IRANIAN: FamilyInfo = {
	id: 'indo-iranian',
	from: 'Proto-Indo-Iranian',
	old: 'Indo-ir',
	// names stand with a capital: Yamás
	spell: (word) => (/^\*?-?[^\s,~*-]+-?$/.test(word) ? { form: word.replace(/^\*?-?/, '').replace(/^[^H(]/, (c) => c.toLowerCase()).replace('HrH', 'Hr̩H'), star: true } : null),
	diphthongs: [],
	signs: true,
	once: true,
	keys: ['H', 'ć', 'ȷ́', 'č', 'ǰ', 'š', 'ž', 'ʰ', 'r̩', 'ṣ', 'ś', 'ḣ', 'θ', 'x'],
	example: 'ćatám',
	remark: { text: 'These old forms are published reconstructions, and scholars worked them out from the same words that they are tested on here. So a good fit shows that the laws agree with them, and not that the old forms are right.' },
	how: [
		'The old words come from the etymological dictionaries of Iranian by Cheung and by Rastorgueva and Edel’man, and from Wiktionary, which cites other books. Jambu writes them all in one way. *H* is a laryngeal, whichever of the three it was. *ć ȷ́ ȷ́ʰ* are the older palatals, and *č ǰ ǰʰ* the younger ones, which came from *k g gʰ* before an old *e*.',
		'An old noun stands in the nominative (*Hagníš*), but dictionaries give the stem of its descendants (*agní*). So the nominative of that is compared (*agníḣ*), and the word of the dictionary stands beside it in brackets. Where the gender of the word decides, as with *-aḣ* and *-am*, the form that fits the old word is taken. A final *s* or *r* has the form *ḣ* there, which it has before a pause.',
		'A root is compared in the form that the books have chosen: Indian grammar names many without their vowel (√*budʰ*, where the old root is *bʰawdʰ-*). Each word says in which form it was tested. Every old word counts once in each language, by the word that fits it best.',
		'Proto-Iranian words are reconstructed too. Only one of their dictionaries writes laryngeals, so they are left out everywhere, and a vowel before one counts as long. Accents are not compared.'
	],
	languages: [
		{ id: 'Indo-Aryan', name: 'Old Indo-Aryan', called: 'Indo-Aryan', make: (id, name, fam) => new OldIndoAryan(id, name, fam) },
		{ id: 'PIr', name: 'Proto-Iranian', make: (id, name, fam) => new ProtoIranian(id, name, fam) }
	]
};
