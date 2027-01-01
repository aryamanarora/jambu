/**
 * The sound laws: what the notation does to words, what a reader's changes do to the laws, and the
 * way of a few words from the tables of the data to the page of sound laws and to a word's own page.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import Database from 'better-sqlite3';
import { openSite } from '../scripts/node_query.mjs';
import { changesAsText, patch } from '../src/lib/laws/changes.ts';
import { family } from '../src/lib/laws/classes.ts';
import { pieces } from '../src/lib/laws/cited.ts';
import { columnsOf, inLines, outcomesOf, sideBySide } from '../src/lib/laws/derive.ts';
import { dravidianRoot } from '../src/lib/laws/dravidian.ts';
import { waysToRead } from '../src/lib/laws/oldDravidian.ts';
import { placeOf, slots } from '../src/lib/laws/explain.ts';
import { fromFiles } from '../src/lib/laws/files.ts';
import { Lab } from '../src/lib/laws/lab.ts';
import { MiddleIndoAryan, NewIndoAryan, PlainLanguage, headword, oldWord, wordStart } from '../src/lib/laws/language.ts';
import { lawsOf, oddOf, parseFile, run, writeLaw } from '../src/lib/laws/laws.ts';
import { inLaws, plain } from '../src/lib/laws/bodoGaro.ts';
import { mundaSpellings } from '../src/lib/laws/munda.ts';
import { Inventory } from '../src/lib/laws/segments.ts';
import { FAMILIES } from '../src/lib/laws/source.ts';
import { inOrder } from '../src/lib/laws/testWords.ts';
import { account, inText, levelled, packVerdict, reasons, unpackVerdict } from '../src/lib/laws/verdict.ts';

const read = (text, sounds = { diphthongs: ['ai', 'au'] }) => {
	const fam = family(new Inventory(sounds));
	return { fam, file: parseFile(text, fam, sounds.languages) };
};
/** What a file of laws makes of an old word. */
function outcome(text, word, lang = '') {
	const { fam, file } = read(text);
	assert.deepEqual(file.laws.flatMap((law) => law.errors), []);
	return fam.inv.spell(run(lawsOf(file, lang), fam.inv.cut(word), fam));
}

// ── the notation, as sound_laws/README.md in the data describes it ──────────

test('a law changes the sounds that it describes, and no others', () => {
	for (const [law, ...words] of [
		['{p b} > v / V _ V', 'dīpa dīva', 'ripubala rivuvala', 'sarpa sarpa', 'pada pada'],
		['{k g c j t d} > ∅ / V _ V', 'loka loa', 'gata gaa'],
		['a > ā / _ C C | # _', 'patta pātta', 'ara āra', 'pata pata'],
		['{t d} > ∅ / V _ V // _ i | a _', 'jīvita jīvia', 'pati pati', 'gata gata', 'bodi bodi'],
		['V > ∅ / _ #', 'hātʰa hātʰ', 'dina din'],
		['∅ > i / # C _ l', 'glāna gilāna', 'māla māla'],
		['T1 > T1[voiced] / N _', 'danta danda', 'kampʰa kambʰa', 'data data'],
		['C1 C1 > C1', 'satta sata', 'hattʰa hatʰa', 'hasta hasta'],
		['V1 C1 C1 > V1[long] C1', 'satta sāta', 'hattʰa hātʰa'],
		['{t tʰ d dʰ} y > {c c j j} {c cʰ j jʰ}@1', 'satya sacca', 'madʰya majjʰa', 'kanyā kanyā'],
		['V1 N1 > V1[nasal] / _ T', 'danta dãta', 'dana dana'],
		['V1[acc] > V1[-acc]', 'hásta hasta'],
		['{C - m} y > y', 'satya saya', 'ramya ramya'],
		['s > h / !V _', 'patsa patha', 'pasa pasa'],
		['n > ṇ / {r ṣ} (V) _', 'karna karṇa', 'karana karaṇa', 'kana kana'],
		['n > ṇ / r {V p}* _', 'karpana karpaṇa', 'kartana kartana'],
		// a law reads the word as it stood before; only `rtl:` and `repeat:` see their own work
		['a > e\ne > i', 'gaje geji'],
		['t > d / _ d', 'attda atdda'],
		['rtl: t > d / _ d', 'attda addda'],
		['repeat: t > d / d _', 'adtta addda']
	])
		for (const pair of words) {
			const [old, now] = pair.split(' ');
			assert.equal(outcome(`## x\n${law}`, old), now, `${law} on ${old}`);
		}
});

test('laws run from top to bottom, each in the languages it is for', () => {
	const text = `%lang Pa = mia pali\n%lang Pk = mia\n%lang H = mia nia
## sibilants | ś ṣ become s | mia\n{ś ṣ} > s
## loss | t is lost between vowels | mia -Pa\nt > ∅ / V _ V
## final | A final vowel is lost | nia\nV > ∅ / _ #`;
	assert.equal(outcome(text, 'śata', 'Pa'), 'sata');
	assert.equal(outcome(text, 'śata', 'Pk'), 'saa');
	assert.equal(outcome(text, 'śata', 'H'), 'sa');
});

test('a file can name classes and say what a letter stands for', () => {
	assert.equal(outcome('class K = {k g} ; velars\n## x\nK > ∅ / V _ V', 'loka'), 'loa');
	assert.equal(outcome('class K = k g\nclass M = K - k\n## x\nM > ∅ / V _ V', 'lokaga'), 'lokaa');
	assert.equal(outcome('## x\nG > ∅ / V _ V', 'aja'), 'aja');
	assert.equal(outcome('%sound j = glide palatal voiced\n## x\nG > ∅ / V _ V', 'aja'), 'aa');
});

test('a line that cannot be read says where and why', () => {
	for (const [line, at, why] of [
		['p v', 0, /needs an arrow/],
		['p > v / V V', 7, /need a _/],
		['Q > v', 0, /don't know the class Q/],
		['{t d} > {ṭ ḍ ṇ}', 7, /same number/],
		['p > V', 3, /Say which V/]
	]) {
		const { errors } = read(`## x\n${line}`).file.laws[0];
		assert.equal(errors.length, 1, line);
		assert.match(errors[0].msg, why);
		assert.ok(errors[0].at >= at && errors[0].at <= line.length, `${line}: position ${errors[0].at}`);
	}
});

const FILE = `%lang Pa = mia pali
%lang Pk = mia
%lang H = mia nia central
%book Pischel = R. Pischel, Grammatik der Prakrit-Sprachen (1900) | https://scans.org/pischel/{}/up | 199=n148 201=145 p13=n12
%book Bloch = J. Bloch, La formation de la langue marathe
%book Masica = C. P. Masica, The Indo-Aryan Languages (1991) | https://doi.org/10.1/x
%stage mia | Old to Middle Indo-Aryan | about 600 BCE to 1 CE

## accent-loss | The accent is lost | mia
V1[acc] > V1[-acc]

## p-v | p becomes v between vowels | mia -Pa | 1st century | Pischel § 199–200, 203; Bloch § 150
; dīpa > dīva 'lamp'
? loan | p is kept in words from Sanskrit
p > v / V _ V

## s-stop | s + stop becomes an aspirate | mia
s T1 > T1[plain] T1[asp]

%stage nia | Middle to New Indo-Aryan | about 600 to 1200 CE

## compensatory | A double consonant is made single | central
V1 C1 C1 > V1[long] C1

## final-loss | Final short vowels are lost | nia
{a i u} > ∅ / C _ #

%irregular

## short-root | The vowel stays short | central | analogy | | instead of compensatory
C1 C1 > C1
`;

test('a law reads the same after it has been written down again', () => {
	const { file } = read(FILE);
	const again = read([...file.top, ...file.laws.map(writeLaw), '%irregular', ...file.odd.map(writeLaw)].join('\n')).file;
	const plain = (laws) => laws.map(({ lines, stage, ...law }) => ({ ...law, lines: lines.map((l) => l.src) }));
	assert.deepEqual(plain(again.laws), plain(file.laws));
	assert.deepEqual(plain(again.odd), plain(file.odd));
	assert.equal(file.laws[1].stage, 'mia');
	assert.equal(file.laws[1].ref, 'Pischel § 199–200, 203; Bloch § 150');
	assert.deepEqual(again.books, file.books);
	assert.deepEqual(file.laws[1].fails, { kind: 'loan', note: 'p is kept in words from Sanskrit' });
	assert.equal(file.odd[0].place, 'instead of compensatory');
});

test('what a reader types into a law does not break its lines', () => {
	const { fam, file } = read(FILE);
	const typed = { ...file.laws[1], name: 'p | b become v', note: 'one line\nand another', ref: 'Bloch\n§ 150', fails: { kind: 'loan', note: 'from Sanskrit | Prakrit' } };
	const kept = patch(file, [{ id: 'p-v', text: writeLaw(typed), after: null, odd: false, gone: false, date: '' }], fam).laws[1];
	assert.deepEqual([kept.name, kept.sel, kept.ref, kept.note, kept.fails.note, kept.text, kept.errors], ['p / b become v', 'mia -Pa', 'Bloch § 150', 'one line and another', 'from Sanskrit / Prakrit', 'p > v / V _ V', []]);
});

test('a reference leads to the page of the scan, where the file knows it', () => {
	const { books } = read(FILE).file;
	const shown = (ref) => pieces(ref, books).map(({ text, title, href }) => `${text.replace('\u00a0', ' ')}${title ? '*' : ''}${href ? `<${href}>` : ''}`).join('');
	assert.equal(shown('Pischel § 199–200, 203; Bloch § 150'), 'Pischel § *199–200*<https://scans.org/pischel/n148/up>, *203*; Bloch § *150*');
	assert.equal(shown('Pischel p. 13–17'), 'Pischel p. *13–17*<https://scans.org/pischel/n12/up>');
	assert.equal(shown('Turner 1966, p. 188; Bloch'), 'Turner 1966, p. 188; Bloch*');
	assert.equal(shown('Masica p. 188, 190'), 'Masica p. *188*<https://doi.org/10.1/x>, *190*<https://doi.org/10.1/x>', 'an address without a page leads to the whole work');
	assert.deepEqual(pieces('', books), []);
});

test('a recurring exception has its place beside the law that the language has', () => {
	const { file } = read(FILE);
	const place = (text, laws = file.laws) => placeOf({ ...file.odd[0], place: text }, laws, file.laws);
	assert.deepEqual(place('instead of compensatory'), { how: 'instead', at: 3 });
	assert.deepEqual(place('before s-stop-west, s-stop'), { how: 'before', at: 2 }, 'the first one of several that is there');
	assert.deepEqual(place('after s-stop-west'), { how: 'after', at: -1 }, 'no language has that law: the exception does not come up');
	const some = file.laws.filter((l) => l.id !== 's-stop'); // a language without the law keeps the order of all laws
	assert.deepEqual(place('before s-stop', some), { how: 'before', at: 2 });
	assert.deepEqual(place('after s-stop', some), { how: 'after', at: 1 });
	assert.deepEqual(place('instead of s-stop', some), { how: 'instead', at: -1 }, 'nothing to stand in for');
	assert.deepEqual(place('before s-stop', file.laws.slice(0, 1)), { how: 'after', at: 0 }, 'all its laws are earlier');
	assert.deepEqual(place('after s-stop', file.laws.slice(3)), { how: 'before', at: 0 }, 'all its laws are later');
	assert.deepEqual(place(''), { how: 'after', at: 4 }, 'without a place: at the end');
});

test('the name of a law begins with a small letter inside a sentence, but a sound or a person keeps the capital', () => {
	assert.deepEqual(['A double consonant is made single', 'The accent is lost', 'k stays k', 'ʔ is lost', 'V becomes long', 'NC stays', 'Sheth writes n beside ṇ'].map(inText), ['a double consonant is made single', 'the accent is lost', 'k stays k', 'ʔ is lost', 'V becomes long', 'NC stays', 'Sheth writes n beside ṇ']);
});

test('an exception without a change of its own is a name for not following a law', () => {
	const { fam, file } = read(`%lang To = kt
%lang Pa = kt
## k-c | k becomes c before front vowels |
k > c / # _ {i e}
%irregular
## k-kept | k stays k | To | loan | | instead of k-c`);
	const why = (lang) => {
		const laws = lawsOf(file, lang), lab = new Lab(new PlainLanguage(lang, lang, fam), laws), s = slots(laws, oddOf(file, lang), file.laws);
		const word = { id: '1', head: { id: '1', form: 'kele', source: '', gloss: '', stem: false }, form: 'kele', source: '', gloss: '', ref: '', note: '' };
		const r = lab.test(word), v = account(lab, s, word, r);
		assert.deepEqual(unpackVerdict(packVerdict(v), lab, s, word, r), v, 'the same after it was kept in short');
		return [v.kind, reasons(v, fam.inv)];
	};
	assert.deepEqual(why('To'), ['loan', ['k stays k']]);
	assert.deepEqual(why('Pa'), ['', ['does not follow “k becomes c before front vowels”']]);
});

test('no word can fail to follow a law that only changes the notation', () => {
	const why = (usual) => {
		const { fam, file } = read(`## length-gone | Long e is written e |\n${usual}\nē > e\n%irregular`);
		const laws = lawsOf(file, 'To'), lab = new Lab(new PlainLanguage('To', 'To', fam), laws), s = slots(laws, oddOf(file, 'To'), file.laws);
		const word = { id: '1', head: { id: '1', form: 'kēl', source: '', gloss: '', stem: false }, form: 'kēl', source: '', gloss: '', ref: '', note: '' };
		return reasons(account(lab, s, word, lab.test(word)), fam.inv);
	};
	assert.deepEqual(why('? dialect'), ['does not follow “Long e is written e”']);
	assert.deepEqual(why('? never'), ['e > ē'], 'only the difference itself is left to say');
});

// ── the old form that a word is tested from ─────────────────────────────────

const ENDINGS = `## as | Final -as becomes -ō |
aḣ > ō / _ #
## tavya | -tavya- becomes -bba- |
t a v y > b b
## aya | -aya- becomes ē |
a y a > ē
## loss | Single stops are lost between vowels |
{k g t d p} > ∅ / V _ V
## one-vowel | Two vowels become one |
{a ā} ō > ō
a a > ā
{a ē} i > ē
## single | Double consonants become single |
C1 C1 > C1
## middle | A short vowel in the middle is lost |
a > ∅ / V C _ n V
## final | Final short vowels are lost |
{a i u} > ∅ / C _ #
## e-o | There is one e and one o |
{ē ō} > {e o}`;
/** What a word is tested from in a language that cites its verbs like this. */
function reader(cites, text = ENDINGS) {
	const { fam, file } = read(text);
	const lang = typeof cites === 'string' ? new MiddleIndoAryan(cites, 'x', fam) : new NewIndoAryan('x', 'x', fam, cites);
	lang.use(file.laws);
	const say = ({ basis, target, as, rest }) => `${basis.form} ${basis.label}`.trim() + (as ? ` : ${fam.inv.spell(target)} ${as}` : '') + (rest ? ` : ${fam.inv.spell(target)} without ${rest}` : '');
	const ask = (old, form, gloss = '', meant = '') => lang.readings({ form: lang.spell(form), gloss, head: { form: old, gloss: meant } }).map(say);
	return Object.assign(ask, { named: (old, form) => say(lang.named({ form: lang.spell(form), old: { form: old, name: 'causative' } })) });
}

test('the ending of a modern word shows which form of the old word it continues', () => {
	const hindi = reader({ verb: /nā$/ });
	assert.deepEqual(hindi('hásta', 'hast'), ['hásta']);
	assert.deepEqual(hindi('gʰōṭa', 'gʰoṭā'), ['gʰōṭaka -ka-'], 'gʰōṭa itself would be gʰoṭ');
	assert.deepEqual(hindi('gʰōṭaka', 'gʰoṭ'), ['gʰōṭa without -ka-']);
	const sindhi = reader({ verb: /[ai]ṇu$/, cases: true });
	assert.deepEqual(sindhi('gʰōṭa', 'gʰoṭo'), ['gʰōṭaḣ -aḥ'], 'the ending of the nominative');
	assert.deepEqual(hindi('gʰōṭa', 'gʰoṭo'), ['gʰōṭa'], 'not in a language that goes back to the stem');
	const nepali = new NewIndoAryan('N', 'Nepali', read('').fam, { verb: /a?nu$/, quantity: false, letters: [[/[śṣ]/g, 's']] });
	assert.deepEqual(['śīśu', 'dūr'].map((form) => nepali.spell(form)), ['sisu', 'dur'], 'differences that only the script makes');
});

test('a verb is tested in the 3rd person, and beside it in the infinitive from the noun that this continues', () => {
	const third = 'in the 3rd person singular';
	const hindi = reader({ verb: /nā$/, noun: 'anaka' });
	assert.deepEqual(hindi('cálati', 'calnā', 'to move'), [`cálati : cale ${third}`, 'calanaka -ana-ka-']);
	assert.deepEqual(hindi('cárati', 'carnā', 'to graze')[1], 'caraṇaka -ana-ka-', 'n after r');
	assert.deepEqual(hindi('cálati', 'calānā', 'to set in motion'), [`calāpayati -āpaya- : calāe ${third}`, 'calāpanaka -āpana-ka-'], 'a causative');
	assert.equal(hindi('karṓti', 'karānā', 'to cause to do')[1], 'karāpaṇaka -āpana-ka-', 'the ō is no part of its root');
	assert.deepEqual(hindi('ghana', 'gʰanā', 'dense'), ['ghanaka -ka-', `ghanati as a verb, -ati : gʰae ${third}`, 'ghananaka as a verb, -ana-ka-'], 'a noun or a verb: the laws decide');
	assert.deepEqual(reader({ verb: /v[ũu]$/, noun: 'itavyakam', cases: true })('cálati', 'calvũ', 'to move')[1], 'calitavyakam -itavya-kam');
	assert.deepEqual(reader({ verb: /(?<=ā)no$|ā$/, noun: 'aka', causal: 'āpana', last: /(?<=ān)o$/, alike: true })('cálati', 'calāno', 'to drive')[1], 'calāpana -āpana- : calān without o');
	assert.deepEqual(reader({ verb: /ibā$/, noun: 'itavya', stem: true })('cálati', 'cal', 'to move').slice(0, 2), ['cala imperative -a', 'calāpaya imperative -āpaya'], 'a verb that is cited by its stem');
	const assamese = reader({ verb: /iba$/, noun: 'itavya', last: /a$/ });
	assert.deepEqual([assamese.named('cālitavya', 'cāliba'), assamese.named('cālaka', 'cālā')], ['cālitavya causative : cālib without a', 'cālaka causative'], 'from a form that the data names');
});

test('a verb is regular if one of its two forms is, and the other one then follows it', () => {
	const { fam, file } = read(`${ENDINGS}
## shorter | A long vowel before two consonants is short |
ū > u / _ C C`);
	const lab = new Lab(new NewIndoAryan('x', 'x', fam, { verb: /nā$/, noun: 'anaka' }), file.laws);
	const word = (old, form, gloss) => ({ id: form, form, source: form, gloss, head: { id: old, form: old, gloss: '', source: old } });
	const said = (w) => {
		const r = lab.test(w), forms = lab.forms(w, r);
		return [r.ok, ...forms.map((f) => `${f.reading.basis.form} > ${fam.inv.spell(f.out)} ${f.ok ? '✓' : '×'}`), levelled(forms)];
	};
	assert.deepEqual(said(word('calati', 'calnā', 'to move')), [true, 'calati > cale ✓', 'calanaka > calnā ✓', '']);
	assert.deepEqual(said(word('pūcati', 'pūcnā', 'to ask')), [true, 'pūcati > pūce ✓', 'pūcanaka > pucnā ×', 'infinitive by analogy with the 3rd person']);
	assert.deepEqual(said(word('pūcati', 'pucnā', 'to ask')), [true, 'pūcati > pūce ×', 'pūcanaka > pucnā ✓', '3rd person by analogy with the infinitive']);
	assert.deepEqual(said(word('pūcati', 'picnā', 'to ask')), [false, 'pūcati > pūce ×', 'pūcanaka > pucnā ×', ''], 'irregular in both');
	assert.equal(lab.test(word('pūcati', 'picnā', 'to ask')).reading.beside, undefined, 'and then judged in the 3rd person');
	assert.deepEqual(said(word('gʰōṭa', 'gʰoṭā', 'horse')), [true, 'gʰōṭaka > gʰoṭā ✓', ''], 'a noun has one form');
	// a word page shows the two forms together: one column of laws for the 3rd person, another for the infinitive
	const [column, ...more] = columnsOf(lab, [word('calati', 'calnā', 'to move')]);
	assert.deepEqual([more.length, column.form, column.beside.form, fam.inv.spell(column.out), fam.inv.spell(column.beside.out)], [0, 'calati', 'calanaka', 'cale', 'calnā']);
	assert.ok(column.steps.size && column.beside.steps.size);
});

test('participles, gerunds and nouns made from a verb are tested with their own endings', () => {
	const hindi = reader({ verb: /nā$/, noun: 'anaka' });
	assert.equal(hindi('cálati', 'cal', 'gait', 'moves')[0], 'cala as a noun, -a-');
	assert.ok(hindi('cálati', 'caltā', 'moving', 'moves').includes('calantaka as a noun, -anta-ka-'));
	assert.deepEqual(hindi('sēnāpati', 'senvai', 'general', 'leader of an army'), ['sēnāpati'], 'a noun in -ti');
	assert.deepEqual(hindi('ēkaviṁśati', 'ekīs', '21'), ['ēkaviṁśata -a-', 'ēkaviṁśa without -ti'], 'a numeral');
	const pali = reader('Pa', '');
	assert.ok(pali('calati', 'calita', '', 'moves').includes('calita -ita-'));
	assert.ok(pali('niryāti', 'niyyāta', '', 'goes out').includes('niryāta -ta-'), 'the ā may belong to the root');
	assert.ok(pali('jānāti', 'jānita', '', 'knows').includes('jānita -ita-'), 'or to the ending');
});

test('words that the sources write by letters or by sounds stand in one spelling', () => {
	const { fam } = read('', { diphthongs: ['ai', 'au'] });
	const info = (id) => FAMILIES[0].languages.find((l) => l.id === id);
	const spelled = (id, ...forms) => forms.map((form) => info(id).make(id, info(id).name, fam).spell(form));
	assert.deepEqual(spelled('A', 'cʰāl', 'jāl', 'xāt', 'śāt', 'barʰā', 'gʰɔr'), ['sāl', 'zāl', 'xāt', 'xāt', 'barʰā', 'gʰar']);
	assert.deepEqual(spelled('L', 'ᶑandʰ', 'saɓā', 'kɔṛā'), ['ḍandʰ', 'sabbā', 'kauṛā']);
	assert.deepEqual(spelled('Ku', 'ʦɔ̌kũṛ̃', 'nɔ̄̃ṛ̃ⁱ', 'pɔ̌ṛʌ̃ṛ̃', 'bā̃ṛ̃ə', 'loi'), ['caukuṇ', 'nauṇ', 'pauṛaṇ', 'bāṇ', 'loī']);
	assert.deepEqual(spelled('P', 'āiā', 'bʰāī'), ['āyā', 'bʰāī']);
	const stem = (id, form) => {
		const { target, verb } = info(id).make(id, '', fam).readings({ form, gloss: 'to earn', head: { form: 'karmāpayati' } }).find((r) => r.as);
		return verb && fam.inv.spell(target.slice(0, -1));
	};
	assert.deepEqual([stem('H', 'kamānā'), stem('Ku', 'kamūṇo'), stem('Ku', 'kamauṇo'), stem('Mth', 'kamāeb')], ['kamā', 'kamāv', 'kamāv', 'kamā'], 'the suffix of causatives changes before the ending of the infinitive');
});

test('a Dravidian word is cut to its root, and to the vowel after it', () => {
	for (const [lang, word, root, next, more] of [
		['Tamil', 'kaẓai', 'kaẓ', 'ay'],
		['Tamil', 'kuṟai (-v-, -nt-)', 'kuṟ', 'ay'],
		['Tamil', 'kāṭu', 'kāṭ', ''], // this u only helps to speak
		['Tamil', 'nañju', 'nañj', ''],
		['Kannada', 'hāl', 'pāl', ''],
		['Kannada', 'aṁṭu', 'aṇṭ', ''],
		['Kannada', 'aṁgal', 'aŋg', 'a'],
		['Kannada', 'eṁb', 'emb', ''],
		['Telugu', 'ceṁ', 'cem', ''],
		['Telugu', 'rēyi', 'rē', 'i', 'moved'],
		['Telugu', 'koḍku', 'koḍ', '', 'joined'],
		['Kota', 'kayṛ', 'kaṛ', 'i'], // the vowel after the root is heard before its last consonant
		['Toda', 'oz̡', 'oz', ''], // the hook only marks where the tongue stands
		['Malto', 'ṭónḍ', 'ṭōṇḍ', ''],
		['Kurux', 'xaṛnā', 'xaṛ', ''] // -nā is how the dictionary cites a verb
	])
		assert.deepEqual(dravidianRoot(word, lang), { form: root, next, moved: more === 'moved', joined: more === 'joined' }, `${lang} ${word}`);
	assert.equal(dravidianRoot('-', 'Tamil'), null);
});

test('Munda words from all sources stand in one spelling', () => {
	for (const [lang, word, source, ...spellings] of [
		['sa', "dak'", 'CDES', 'daˀk'],
		['ho', 'daʔk', '', 'daˀk'],
		['ko', 'dag', '', 'daˀk'], // a stop at the end is a checked one, however it is written
		['sa', 'orɔk̚', 'BSD1', 'orɔˀk'],
		['so', 'kɨn-sod-ən', '', 'kɨnsoˀt'],
		['gt', 'DaG', 'DSGT', 'ɖaŋ'], // typed with capitals
		['gu', 'siʔi', '', 'si'],
		['kh', 'ḍaʔ / ɖaʔa', '', 'ɖaʔ', 'ɖaʔa']
	])
		assert.deepEqual(mundaSpellings(word, lang, source), spellings, `${lang} ${word}`);
});

test('where the accent stands on one half of a long vowel, the vowel counts as two', () => {
	const inv = new Inventory({ halves: true });
	for (const [word, ...sounds] of [['bā̂lt', 'b', 'á', 'a', 'l', 't'], ['bō̌', 'b', 'o', 'ó'], ['sẹ̄', 's', 'ẹ', 'ẹ'], ['juá', 'j', 'u', 'á']]) {
		assert.deepEqual(inv.cut(word).map((x) => inv.spell([x])), sounds.map((x) => x.normalize('NFC')));
		assert.equal(inv.spell(inv.cut(word)), word.normalize('NFC'));
	}
	assert.equal(inv.spell(inv.cut('aẹ')), 'aẹ', 'two vowels that only share a letter');
	assert.equal(inv.spell(inv.cut('eẹ')), 'eẹ', 'two vowels that only share a letter');
	assert.equal(new Inventory({}).cut('bā̂lt').length, 4);
});

test('in the table of a word, languages with the same history stand side by side', () => {
	const [first, second] = [{ id: 'first' }, { id: 'second' }];
	const column = (lang, ...steps) => ({ lang, form: 'a', steps: new Map(steps) });
	const cols = [column('Pali', [first, [1]]), column('Hindi', [first, [2]]), column('Prakrit', [first, [1]], [second, [3]]), column('Nepali', [first, [2]])];
	assert.deepEqual(sideBySide(cols).map((c) => c.lang), ['Pali', 'Prakrit', 'Hindi', 'Nepali']);
	assert.deepEqual(sideBySide(cols.slice(0, 2)).map((c) => c.lang), ['Pali', 'Hindi']);
});

test('where only roots are compared, languages with the same outcome by the same laws stand together', () => {
	const [voiced, lost, cut] = [{ id: 'voiced' }, { id: 'lost' }, { id: 'cut', stage: 'cut' }];
	const column = (lang, out, ...laws) => ({ lang, out, steps: new Map(laws.map((law) => [law, out])) });
	const cols = [column('Tamil', [1, 2], cut), column('Kota', [1, 3], voiced), column('Toda', [1, 4], lost), column('Tulu', [1, 3], voiced, cut), column('Telugu', [1, 3], lost), column('Malayalam', [1, 2])];
	assert.deepEqual(outcomesOf(cols).map((o) => [o.cols.map((c) => c.lang).join(' '), o.laws.map((law) => law.id).join(' ')]), [
		['Tamil Malayalam', ''], // the law that only cuts the word down to its root is none of them
		['Kota Tulu', 'voiced'],
		['Toda', 'lost'],
		['Telugu', 'lost']
	]);
});

// ── a reader's changes ──────────────────────────────────────────────────────

test('changed, new, moved and removed laws take their place among the others', () => {
	const { fam, file } = read(FILE);
	const change = (id, text, more) => ({ id, text, after: null, odd: false, gone: false, date: '2026-12-31', ...more });
	const ids = (changes) => patch(file, changes, fam).laws.map((l) => l.id);
	const all = file.laws.map((l) => l.id);
	assert.deepEqual(ids([change('p-v', '## p-v | other | mia\n{p b} > v / V _ V')]), all);
	assert.equal(patch(file, [change('p-v', '## p-v | other | mia\nb > v')], fam).laws[1].name, 'other');
	assert.deepEqual(ids([change('p-v', '', { gone: true })]), all.filter((id) => id !== 'p-v'));
	assert.deepEqual(ids([change('final-loss', writeLaw(file.laws[4]), { after: '' })]), ['final-loss', ...all.slice(0, -1)]);
	const fresh = change('fresh', '## fresh | New | nia\na > e', { after: 'other' });
	const other = change('other', '## other | New | nia\ne > i', { after: 's-stop' });
	assert.deepEqual(ids([fresh, other]), ['accent-loss', 'p-v', 's-stop', 'other', 'fresh', 'compensatory', 'final-loss'], 'a law may stand after another new one');
	assert.equal(patch(file, [other], fam).laws[3].stage, 'mia', 'it belongs to the time of the law before it');
	assert.deepEqual(ids([{ ...fresh, after: 'no longer there' }]), [...all, 'fresh']);
	assert.deepEqual(all, file.laws.map((l) => l.id), 'the file itself stays as it is');

	const text = changesAsText([fresh], { f_1: { kind: 'loan', note: 'from "Persian", late', law: 'p-v;s-stop', by: 'AA', date: '2026-12-31' } }, file);
	assert.match(text, /^# new, after other \(2026-12-31\)\n## fresh \| New \| nia\na > e\n/);
	assert.ok(text.endsWith('Form_ID,Law,Kind,Note,By,Date\nf_1,p-v;s-stop,loan,"from ""Persian"", late",AA,2026-12-31\n'));
});

// ── from the tables of the data to the pages ────────────────────────────────

const folder = mkdtempSync(join(tmpdir(), 'jambu-laws-'));
after(() => rmSync(folder, { recursive: true }));
const words = [];
const links = [];
const word = (ID, Language_ID, Form, Gloss, Parent_ID = '', more = {}, Kind = 'reflex') => {
	words.push({ ID, Language_ID, Form, Gloss, Source: 'survey[p. 1]', ...(Parent_ID ? {} : { Status: 'entry', Source: 'CDIAL' }), ...more });
	if (Parent_ID) links.push({ Child_ID: ID, Parent_ID, Kind, Rank: 1 });
};
word('1', 'Indo-Aryan', 'hásta', 'hand');
word('pa_hand', 'Pa', 'hattha', 'hand', '1');
word('pa_hand2', 'Pa', 'hattʰa', 'hand', '1');
word('h_hand', 'H', 'hātʰ', 'hand', '1', { Source: 'survey[p. 2]' });
word('h_hand2', 'H', 'hātʰ', 'hand, arm', '1', { Source: 'dictionary' });
word('h_loan', 'H', 'hast', 'hand', '1', {}, 'borrowed');
word('h_tagged', 'H', 'hastā', 'hand', '1', { Tags: 'loanword' });
word('h_part', 'H', '°hatʰ', 'hand', '1');
word('h_sister', 'H', 'hātu', 'hand', '1', { Source: 'kannauji' });
word('i1', 'Indo-ir', 'saptá', 'seven');
word('ir_seven', 'PIr', '*hapta-', 'seven', 'i1');
word('2', 'Indo-Aryan', 'saptá', 'seven', 'i1', { Source: 'CDIAL' });
word('h_seven', 'H', 'satʰ', 'seven', '2');
word('k_seven', 'K', 'satʰ', 'seven', '2'); // Kashmiri has no laws yet
word('3', 'Indo-Aryan', '*dīpa', 'lamp');
word('pk_lamp', 'Pk', 'dīva', 'lamp', '3');
word('h_lamp', 'H', 'dīp', 'lamp', '3');
word('4', 'Indo-Aryan', 'lōka', 'world'); // without a descendant that the laws are tested on
word('7', 'Indo-Aryan', 'ásyati', 'throws');
word('pk_thrown', 'Pk', 'attʰa', 'thrown', '7'); // from asta, says old-forms.csv
word('s_throw', 'S', 'asaṇu', 'to throw', '7'); // the page knows Sindhi, but the laws do not yet
word('k_world', 'K', 'lūkʰ', 'people', '4');
word('d1', 'PDr', '*kay', 'hand');
word('d2', 'PDr', '*kuẓ-ay', 'pit'); // guẓ- before ay or a, says dravidian-roots.csv
word('ta_pit', 'Tamil', 'kuẓi', 'pit', 'd2', { Source: 'dedr' });
word('te_pit', 'Telugu', 'goḍa', 'pit', 'd2', { Source: 'dedr' });
word('te_pit2', 'Telugu', 'gurku', 'hole', 'd2', { Source: 'dedr' });
word('te_pit3', 'Telugu', 'goḍe', 'pit', 'd2', { Source: 'dedr' });
word('te_elsewhere', 'Telugu', 'guḍi', 'pit', 'd2');
word('d3', 'PSD1', '*goḍ-ay', 'gift'); // in Starostin's notation, in which ṭ would be ṭṭ
word('ta_gift', 'Tamil', 'koṭai', 'gift', 'd3', { Source: 'dedr' });
word('ta_gift2', 'Tamil', 'koṭuppu', 'giving', 'd3', { Source: 'dedr' });
word('d4', 'PSD1', '*mak-', 'child'); // here he, or the form, means a single k: the words decide
word('ta_child', 'Tamil', 'makavu', 'child', 'd4', { Source: 'dedr' });
word('d5', 'PSD1', '*mVk-', 'child'); // no vowel, no root
word('ta_none', 'Tamil', 'mukavu', 'child', 'd5', { Source: 'dedr' });
word('m1', 'PMu', '*daˀk', 'water');
word('sa_water', 'sa', "dak'", 'water', 'm1');
word('sa_water2', 'sa', 'daga', 'water', 'm1');
word('kh_water', 'kh', 'ḍaʔ', 'water', 'm1');
word('k1', 'PKher', '*daʔ', 'water', 'm1', { Source: 'dictionary' });
word('ho_water', 'ho', 'daʔk', 'water', 'k1'); // from Proto-Munda by way of Proto-Kherwarian
word('kh_water2', 'kh', 'ডাʔ', 'water', 'm1'); // the laws do not read Indian scripts
// one language in the dictionary, whose dialects the lab tests like languages
const berger = (...dialects) => ({ Source: 'berger-auto', Tags: dialects.map((d) => `dialect:Bur:Berger-${d}`).join(' ') });
word('b1', 'PBr', '*-yẹ́k', 'name'); // "-" stands for the prefix that the word needs
word('hz_name', 'Bur', 'ík', 'name', 'b1', berger('NH:Hunza'));
word('ng_name', 'Bur', 'yík', 'name', 'hz_name', berger('NG:Nager'), 'variant');
word('ys_name', 'Bur', 'yék', 'name', 'b1', berger('YS:Yasin'));
word('bur_name', 'Bur', 'yīk', 'name', 'b1'); // from another source
word('b2', 'PBr', '*ʦ̣u', 'brother');
word('hz_brother', 'Bur', '\u0307ʦ̣o', 'brother', 'b2', berger('HZ:Hunza', 'NG:Nager')); // the tables cut off the hyphen of -̇ʦ̣o
word('b3', 'PBr', '*baú-', 'to alight');
word('hz_alight', 'Bur', 'bō̌', 'to alight', 'b3', berger('HZ:Hunza'));
word('ys_alight', 'Bur', 'vaú man-', 'to alight', 'b3', berger('YS:Yasin')); // v is Berger's w

// two close Munda languages from an old form of their own, beside the words that come from Proto-Munda
word('psg1', 'PSG', '*ɟigaˀ', 'to eat');
word('so_eat', 'so', 'ɟiga', 'to eat', 'psg1');
word('so_eat2', 'so', 'əɟiga', 'to eat', 'psg1');
word('go_eat', 'go', 'zigaʔ', 'to eat', 'psg1');
word('so_water', 'so', 'daʔ', 'water', 'm1');
// villages of one language whose words are tested as those of two varieties
const village = (of, code) => ({ Tags: `dialect:${of}:${code}:Somewhere` });
word('pbg1', 'PBG', '*gə-tal', 'new');
word('ga_new', 'Garo', 'gittal', 'new', 'pbg1', village('Garo', 'garobd2012-d-namchapara'));
word('at_new', 'Garo', 'tʰàl', 'new', 'pbg1', village('Garo', 'garobd2012-l-bharatpur')); // without the prefix
word('at_new2', 'Garo', 'pitʰaːl', 'new', 'pbg1', village('Garo', 'garobd2012-l-bharatpur'));
word('ga_new2', 'Garo', 'gital', 'new', 'pbg1', village('Garo', 'nobody-knows')); // from a village without laws
word('pbg2', 'PBG', '*bə-t(a)ʔ', 'fruit'); // a published form that leaves a sound open
word('ga_fruit', 'Garo', 'bite', 'fruit', 'pbg2', village('Garo', 'garobd2012-d-namchapara'));

// the same word in different ways: the nominative and a stem, a root with and without its vowel
word('i2', 'Indo-ir', 'Hagníš', 'fire');
word('5', 'Indo-Aryan', 'agní', 'fire', 'i2', { Source: 'CDIAL' });
word('ir_fire', 'PIr', '*agni-', 'fire', 'i2');
word('i3', 'Indo-ir', 'bʰawdʰ-', 'to be awake');
word('r1', 'Indo-Aryan', '√budʰ', '', 'i3', { Source: 'CDIAL' });
word('ir_wake', 'PIr', '*baud-', 'to feel', 'i3');
word('i4', 'Indo-ir', 'ȷ́ʰaH-', 'to leave');
word('6', 'Indo-Aryan', 'hāna', 'leaving', 'i4', { Source: 'CDIAL' });

const table = (name, columns, rows) => {
	const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
	writeFileSync(join(folder, name), [columns, ...rows.map((row) => columns.map((column) => row[column]))].map((line) => line.map(quote).join(',')).join('\n') + '\n');
};
for (const name of ['cldf', 'sound_laws', 'static/laws']) mkdirSync(join(folder, name), { recursive: true });
table('cldf/forms.csv', ['ID', 'Language_ID', 'Form', 'Gloss', 'Native', 'Phonemic', 'Original', 'Cognateset', 'Description', 'Tags', 'Source', 'Etymology', 'Redirect', 'Status'], words);
table('cldf/edges.csv', ['Child_ID', 'Parent_ID', 'Kind', 'Rank', 'Pos', 'Source', 'Note'], links);
table('cldf/languages.csv', ['ID', 'Name', 'Glottocode', 'Latitude', 'Longitude', 'Clade', 'Location', 'Quality'],
	[['Indo-Aryan', 'Indo-Aryan', 'OIA'], ['K', 'Kashmiri', 'Kashmiric'], ['PDr', 'Proto-Dravidian', 'Old Dravidian'], ['PSD1', 'Proto-South Dravidian I', 'Old Dravidian'], ['PMu', 'Proto-Munda', 'Old Munda'], ['PKher', 'Proto-Kherwarian', 'Old Munda'], ['PSG', 'Proto-Sora-Gorum', 'Old Munda'], ['PBG', 'Proto-Bodo-Garo', 'Other'], ['Garo', 'Garo', 'Other'], ['PBr', 'Proto-Burushaski', 'Burushaski'], ['Bur', 'Burushaski', 'Burushaski'], ['Indo-ir', 'Proto-Indo-Iranian', 'Old Iranian'],
		...FAMILIES.flatMap((f) => f.languages).filter((l) => l.id !== 'Indo-Aryan').map((l) => [l.id, l.name, 'MIA'])]
		.map(([ID, Name, Clade]) => ({ ID, Name, Clade })));
table('cldf/dialects.csv', ['ID', 'Tag', 'Language_ID', 'Source_Language_ID', 'Name', 'Glottocode', 'Latitude', 'Longitude', 'Clade', 'Location', 'Quality'], []);
table('cldf/tags.csv', ['Tag', 'Name', 'Category', 'Note'], []);
table('cldf/references.csv', ['ID', 'Short', 'Source', 'Progress', 'Provenance', 'Editor', 'OCR', 'Etymology_Provenance'],
	[['CDIAL', 'Turner', 1966], ['dedr', 'Burrow', 1984], ['survey', 'Regmi', 1990], ['dictionary', 'Platts', 1884], ['kannauji', 'Dwivedi', 2010], ['berger-auto', 'Berger', 1998]]
		.map(([ID, name, year]) => ({ ID, Short: name[0] + year, Source: `${name}, A. ${year}. *A book*.`, OCR: 'No' })));
table('cldf/alignments.csv', ['Form_ID', 'Origin_ID', 'Pos', 'Etymon_Idx', 'Etymon_Seg', 'Reflex_Seg', 'Change', 'Prev_Seg', 'Next_Seg'],
	[{ Form_ID: 'h_hand', Origin_ID: '1', Pos: 0, Etymon_Idx: 0, Etymon_Seg: 'h', Reflex_Seg: 'h', Change: 'cons', Prev_Seg: '#', Next_Seg: '#' }]);
writeFileSync(join(folder, 'sound_laws/indo-aryan.laws'), FILE);
writeFileSync(join(folder, 'sound_laws/dravidian.laws'), `%lang Tamil = sd1
%lang Telugu = sd2

## voiceless | Voiced first stops lose their voice | Tamil
g > k / # _

## e-o | i and u become e and o before a | Telugu
{i u} > {e o} / # (C) _ C a

## z-d | ẓ becomes ḍ | Telugu
ẓ > ḍ

## cut | What follows the root is left out |
V (y) > ∅ / V C _ #
`);
table('sound_laws/dravidian-roots.csv', ['Entry', 'Form', 'Root', 'Next'],
	[{ Entry: 'd1', Form: '*key', Root: 'key' }, { Entry: 'd2', Form: '*kuẓ-ay', Root: 'guẓ', Next: 'ay a' }]);
writeFileSync(join(folder, 'sound_laws/munda.laws'), `%lang sa =
%lang ho =
%lang kh =

## retroflex | d becomes ɖ | kh
d > ɖ

## glottal | A checked k becomes ʔ | kh
ˀk > ʔ
`);
writeFileSync(join(folder, 'sound_laws/sora-gorum.laws'), `%lang so = sg
%lang go = sg

## glottal-loss | The final glottal stop is lost | so
ˀ > ∅ / _ #

## glottal-stay | The final glottal stop stays | go
ˀ > ʔ / _ #

## jj-z | ɟ becomes z | go
ɟ > z
`);
writeFileSync(join(folder, 'sound_laws/bodo-garo.laws'), `%lang garobd2012-a-gajni = ga
%lang garobd2012-d-namchapara = ga
%lang garobd2012-l-bharatpur = at

## prefix | ə becomes i in a prefix | ga
ə > i / # C _ C

## asp | t gets a breath at the beginning | at
t > tʰ / # _
`);
writeFileSync(join(folder, 'sound_laws/indo-iranian.laws'), `%lang Indo-Aryan = oia
%lang PIr = ir

## grassmann | The first of two aspirates loses its breath | oia
bʰ > b / _ {V w}* dʰ

## long | A vowel before a laryngeal becomes long | oia
a H > ā

## palatal | ȷ́ʰ becomes h | oia
ȷ́ʰ > h

## laryngeal | A laryngeal is lost |
H > ∅

## visarga | š becomes ḣ at the end | oia
š > ḣ / _ #

## breath | Voiced aspirates lose their breath | ir
{bʰ dʰ} > {b d}

## s-h | s becomes h before a vowel | ir
s > h / _ V

## aw | aw is written au | ir
w > u / a _ C

## cut | The hyphen of a root is left out |
- > ∅
`);
writeFileSync(join(folder, 'sound_laws/burushaski.laws'), `%sound - = laryngeal prefix
%lang Berger-HZ = hn
%lang Berger-NG = hn
%lang Berger-YS = ys

## o-final | An unaccented u at the end becomes o | hn
u[-acc] > o / _ #

## yi | y is lost after a prefix | hn
y > ∅ / - _

## au-oo | aú becomes a long o | hn
a u[acc] > o o[acc]

## raising | ẹ becomes i | hn
ẹ[acc] > i[acc]

## mid | ẹ becomes e | ys
ẹ[acc] > e[acc]

%stage cut | Only for the comparison

## prefix-sign | The sign of the prefix is left out |
- > ∅
`);
table('sound_laws/exceptions.csv', ['Form_ID', 'Law', 'Kind', 'Note', 'By', 'Date'],
	[{ Form_ID: 'h_lamp', Law: 'p-v', Kind: 'loan', Note: 'learned, "dīpa"', By: 'Claude', Date: '2026-12-31' }, { Form_ID: 'h_loan', Kind: 'loan', By: 'Claude', Date: '2026-12-31' }]);
table('sound_laws/old-forms.csv', ['Form_ID', 'Old_Form', 'Name', 'By', 'Date'],
	[{ Form_ID: 'pk_thrown', Old_Form: 'ásta-', Name: 'past participle', By: 'Claude', Date: '2027-01-01' }]);

const command = (program, ...args) => execFileSync(program, args, { stdio: 'pipe', encoding: 'utf8' });
const script = (name) => fileURLToPath(new URL(`../scripts/${name}`, import.meta.url));
const at = (name) => join(folder, name);
command('python3', script('build_static_db.py'), at('compact.db'), '--cldf', at('cldf'));
command('python3', script('site_db.py'), at('compact.db'), at('site.db'));
command('node', script('pack_site_db.mjs'), at('site.db'), at('static/db'));
const said = command('node', script('build_laws.mjs'), at('compact.db'), at('site.db'), at('static/laws'));

const index = JSON.parse(readFileSync(at('static/laws/index.json'), 'utf8'));
const keep = { place: 'nowhere', saved: async () => ({ laws: [], notes: {} }), saveLaw: async () => {}, saveNote: async () => {} };
/** The files of a family, read as the page reads them. */
const sourceOf = (family, folders = index, path = at('static/laws')) => {
	const file = (name) => readFileSync(join(path, folders[family].folder, name));
	return fromFiles(FAMILIES.find((f) => f.id === family), { laws: async () => file('laws.txt').toString(), rows: async (name) => JSON.parse(inflateRawSync(file(name + '.bin'))) }, keep, (id) => id);
};
/** One language as the page shows it: each word with what the laws make of it, and the reason if it is another. */
async function labOf(source, lang) {
	const { id, name, make } = source.languages.find((l) => l.id === lang);
	const { fam, file } = read(await source.laws(), source);
	const lab = new Lab(make(id, name, fam), lawsOf(file, id));
	const places = slots(lab.laws, oddOf(file, id), file.laws);
	const [found, why] = await Promise.all([source.words(id), source.reasons(id)]);
	assert.equal(found.length, why.length);
	return found.map((w, i) => {
		const r = lab.test(w);
		const verdict = r.ok ? null : unpackVerdict(why[i], lab, places, w, r);
		return { word: w, from: r.reading.basis.form, as: r.reading.as ?? '', ok: r.ok, out: fam.inv.spell(r.out), reasons: verdict && reasons(verdict, fam.inv) };
	});
}

test('the laws are tested on every inherited word, once for each form', async () => {
	const source = sourceOf('indo-aryan');
	const forms = async (lang) => (await labOf(source, lang)).map((x) => [x.word.id, x.word.head.id, x.word.form, x.out, x.ok]);
	assert.deepEqual(await forms('Pa'), [['pa_hand', '1', 'hattha', 'hattʰa', false], ['pa_hand2', '1', 'hattʰa', 'hattʰa', true]]);
	assert.deepEqual(await forms('Pk'), [['pk_lamp', '3', 'dīva', 'dīva', true], ['pk_thrown', '7', 'attʰa', 'attʰa', true]]);
	assert.deepEqual(await forms('H'), [['h_hand', '1', 'hātʰ', 'hātʰ', true], ['h_seven', '2', 'satʰ', 'sapt', false], ['h_lamp', '3', 'dīp', 'dīv', false]]);
	const [hand, , lamp] = await source.words('H');
	assert.equal(hand.ref, 'Regmi 1990, Platts 1884', 'two sources with the same form');
	assert.deepEqual([lamp.head.form, lamp.head.source, lamp.head.star], ['dīpa', '*dīpa', true]);
	assert.deepEqual(lamp.given, { kind: 'loan', note: 'learned, "dīpa"', by: 'Claude', date: '2026-12-31' });
	assert.deepEqual([...(await source.given()).keys()], ['pk_thrown', 'h_lamp']);
	assert.deepEqual((await labOf(source, 'Pk')).map((x) => x.from), ['dīpa', 'ásta'], 'the data can name the old form that a word continues');
	assert.deepEqual(index['indo-aryan'].languages, ['Pa', 'Pk', 'H'], 'only languages that have laws');
	assert.match(said, /Pali, 2 words, 50\.0% of them regular/);
	assert.match(said, /1 rows are about no test word: h_loan/, 'a loan needs no reason');
});

test('an exception comes with the law that it does not follow', async () => {
	const [, , lamp] = await labOf(sourceOf('indo-aryan'), 'H');
	assert.deepEqual(lamp.reasons, ['p is kept in words from Sanskrit']);
});

test('only the root of a Dravidian word is compared, from the old root with the vowel that comes after it', async () => {
	const source = sourceOf('dravidian');
	const rows = async (lang) => (await labOf(source, lang)).map((x) => [x.word.id, x.word.whole, x.word.form, x.from, x.out, x.ok, x.reasons]);
	assert.deepEqual((await rows('Tamil')).filter(([id]) => id === 'ta_pit'), [['ta_pit', 'kuẓi', 'kuẓ', 'guẓi', 'kuẓ', true, null]], 'its own vowel in a language that has kept it');
	assert.deepEqual(await rows('Telugu'), [
		['te_pit', 'goḍa', 'goḍ', 'guẓa', 'goḍ', true, null],
		['te_pit3', 'goḍe', 'goḍ', 'guẓay', 'goḍ', true, null],
		['te_pit2', 'gurku', 'gur', 'guẓ', 'guḍ', false, ['the root consonant stands before the consonant of a suffix, which can change it']]
	], 'the words of other books are no test words');
	const { head } = (await source.words('Tamil')).find((w) => w.id === 'ta_pit');
	assert.deepEqual([head.form, head.root, head.next, head.source], ['guẓay', 'guẓ', ['ay', 'a'], '*kuẓ-ay']);
	assert.match(said, /dravidian: 1 rows of dravidian-roots\.csv are about another form than the entry has now: d1/);
});

test('the reconstruction of a branch is read as the root with which the most words come out right', async () => {
	const words = (await labOf(sourceOf('dravidian'), 'Tamil')).filter((x) => x.word.head.from);
	assert.deepEqual(words.map((x) => [x.word.id, x.from, x.out, x.ok]), [['ta_gift', 'goṭay', 'koṭ', true], ['ta_gift2', 'goṭu', 'koṭ', true], ['ta_child', 'maka', 'mak', true]]);
	assert.deepEqual(words.map((x) => [x.word.head.source, x.word.head.root, x.word.head.next, x.word.head.from]).slice(1), [
		['*goḍ-ay', 'goṭ', ['ay', 'u'], 'Proto-South Dravidian I'],
		['*mak-', 'mak', ['', 'a'], 'Proto-South Dravidian I']
	]);
	const roots = (form) => waysToRead(form, []).map((way) => way.root);
	assert.deepEqual(['*bamb-', '*aṟ-', '*[p]Uḍ-', '*gū̆ñj-', '*vaŋ- (?)', '*rVh-'].map(roots), [['bamp'], ['aṯ'], ['puṭ', 'poṭ', 'uṭ', 'oṭ'], ['gūñc', 'guñc'], ['vaŋk', 'vaŋ'], []]);
});

test('a Munda word is tested in the spelling of all sources, and a suffix that it has is a reason', async () => {
	const rows = async (lang) => (await labOf(sourceOf('munda'), lang)).map((x) => [x.word.id, x.word.form, x.word.source, x.out, x.ok, x.reasons]);
	assert.deepEqual(await rows('sa'), [['sa_water2', 'daga', '', 'daˀk', false, ['with -a']], ['sa_water', 'daˀk', "dak'", 'daˀk', true, null]]);
	assert.deepEqual(await rows('kh'), [['kh_water', 'ɖaʔ', 'ḍaʔ', 'ɖaʔ', true, null]]);
	assert.deepEqual(await rows('ho'), [['ho_water', 'daˀk', 'daʔk', 'daˀk', true, null]], 'by way of Proto-Kherwarian');
});

test('two close languages are tested from the old form of their branch, beside what comes from Proto-Munda', async () => {
	const rows = async (lang) => (await labOf(sourceOf('sora-gorum'), lang)).map((x) => [x.word.id, x.word.form, x.out, x.ok, x.reasons]);
	assert.deepEqual(await rows('PSG-so'), [['so_eat2', 'əɟiga', 'ɟiga', false, ['with ə-']], ['so_eat', 'ɟiga', 'ɟiga', true, null]]);
	assert.deepEqual(await rows('PSG-go'), [['go_eat', 'zigaʔ', 'zigaʔ', true, null]]);
	const ids = FAMILIES.flatMap((f) => f.languages.map((l) => l.id));
	assert.equal(new Set(ids).size, ids.length, 'the page finds a family by the id of a language');
});

test('the villages that speak alike are tested as one variety, and from the parts of the old word that it has', async () => {
	const rows = async (lang) => (await labOf(sourceOf('bodo-garo'), lang)).map((x) => [x.word.id, x.word.form, x.from, x.out, x.ok, x.reasons]);
	assert.deepEqual(await rows('garobd2012-a-gajni'), [['ga_new', 'gittal', 'gətal', 'gital', true, null]], 'double consonants are not compared');
	assert.deepEqual(await rows('garobd2012-l-bharatpur'), [['at_new2', 'pitʰal', 'tal', 'tʰal', false, ['with pi-']], ['at_new', 'tʰal', 'tal', 'tʰal', true, null]]);
});

test('the lists of villages are read in one spelling', () => {
	const read = (word, source) => inLaws(plain(word, source));
	for (const [word, form, source] of [['hɑd͡ʒ ɑn', 'hajan'], ['t͡ʃiː', 'ci'], ['nok̚', 'nok'], ['ɡɨdɑŋ', 'gɨdaŋ'], ['mɛ asa', 'meʔasa', 'kim-kim-sangma2012garo'], ['mɛ asa', 'measa'], ['sai̯', 'sai'], ['bʰud', 'bhut']])
		assert.equal(read(word, source), form, word);
});

test('a dialect is tested like a language, on its own words of the dictionary', async () => {
	const rows = async (lang) => (await labOf(sourceOf('burushaski'), lang)).map((x) => [x.word.id, x.word.whole ?? '', x.word.form, x.out, x.ok]).sort();
	assert.deepEqual(await rows('Berger-HZ'), [['hz_alight', '', 'bō̌', 'bō̌', true], ['hz_brother', '-̇ʦ̣o', 'ʦ̣o', 'ʦ̣o', true], ['hz_name', '', 'ík', 'ík', true]]);
	assert.deepEqual(await rows('Berger-NG'), [['hz_brother', '-̇ʦ̣o', 'ʦ̣o', 'ʦ̣o', true], ['ng_name', '', 'yík', 'ík', false]], 'also where the dictionary has the word as a variant of another dialect’s');
	assert.deepEqual(await rows('Berger-YS'), [['ys_alight', 'waú man-', 'waú', 'baú', false], ['ys_name', '', 'yék', 'yék', true]]);
});

test('a stem is compared in the nominative, and a root in the form that the books have chosen', async () => {
	const rows = async (lang) => (await labOf(sourceOf('indo-iranian'), lang)).map((x) => [x.word.id, x.word.whole ?? x.word.form, x.from, x.as, x.out, x.ok, x.reasons]);
	assert.deepEqual(await rows('Indo-Aryan'), [
		['2', 'saptá', 'saptá', '', 'saptá', true, null],
		['5', 'agní', 'Hagníš', 'in the nominative', 'agníḣ', true, null],
		['r1', '√budʰ', 'bʰudʰ-', '', 'budʰ', true, null],
		['6', 'hāna', 'ȷ́ʰaH-', '', 'hā', false, ['made from the root with a suffix']]
	]);
	assert.deepEqual(await rows('PIr'), [
		['ir_seven', '*hapta-', 'saptá', '', 'haptá', true, null],
		['ir_fire', '*agni-', 'Hagníš', 'in the nominative', 'agníš', true, null],
		['ir_wake', '*baud-', 'bʰawdʰ-', '', 'baud', true, null]
	]);
});

test('a search for a word of the meaning may have signs in it', () => {
	assert.ok(wordStart('water, rain').test('rest; water, rain'));
	assert.ok(wordStart('(sth').test('to cut (sth)') && wordStart('√bud').test('from √budh'));
	assert.ok(wordStart('-').test('- a suffix') && !wordStart('ate').test('water'));
});

test('old words stand as their dictionary numbers them, the others by the alphabet', () => {
	const old = { f_1: '-yúhar', f_2: 'acás', f_3: '*áltʰar', '1347-2': '*āriya', 14024: 'hásta', 1347: 'ā́rya', '9a': 'akarmán' };
	const sorted = Object.entries(old).map(([id, form]) => ({ id, form })).sort(inOrder);
	assert.deepEqual(sorted.map((h) => h.form), ['akarmán', 'ā́rya', '*āriya', 'hásta', 'acás', '*áltʰar', '-yúhar']);
});

test('a family is left out as long as the tables have no old words for it', () => {
	copyFileSync(at('site.db'), at('earlier.db'));
	const db = new Database(at('earlier.db'));
	db.exec("DELETE FROM lem_core WHERE lang_rid = (SELECT rowid FROM languages WHERE id = 'PBr')");
	db.close();
	command('node', script('build_laws.mjs'), at('sound_laws'), at('earlier.db'), at('earlier'));
	assert.deepEqual(Object.keys(JSON.parse(readFileSync(at('earlier/index.json'), 'utf8'))), ['indo-aryan', 'indo-iranian', 'dravidian', 'munda', 'sora-gorum', 'bodo-garo']);
});

test('a word’s own page says the same as the page of laws', async () => {
	const { queries } = await openSite(at('static/db'), { also: ['./laws/site'] });
	globalThis.fetch = async (path) => new Response(readFileSync(at(`static${path}`)));
	const [hand, ...none] = await queries.derivationsOf('1');
	assert.equal(none.length, 0);
	assert.deepEqual(hand.langs.map((l) => l.name), ['Pali', 'Hindi-Urdu']);
	const shown = (d) => d.cols.flatMap((c) => c.words.map(({ word: w, r }) => [c.lang, w.id, w.form, d.fam.inv.spell(r.out), r.ok, w.ref, w.given?.kind ?? ''])).sort();
	const listed = (await Promise.all(
		[['indo-aryan', 'Pa'], ['indo-aryan', 'Pk'], ['indo-aryan', 'H'], ['dravidian', 'Tamil'], ['dravidian', 'Telugu'], ['munda', 'sa'], ['munda', 'ho'], ['munda', 'kh'], ['indo-iranian', 'Indo-Aryan'], ['indo-iranian', 'PIr'],
			['sora-gorum', 'PSG-so'], ['sora-gorum', 'PSG-go'], ['bodo-garo', 'garobd2012-a-gajni'], ['bodo-garo', 'garobd2012-l-bharatpur'],
			...['HZ', 'NG', 'YS'].map((d) => ['burushaski', `Berger-${d}`])]
			.map(async ([family, lang]) => (await labOf(sourceOf(family), lang)).map((x) => [x.word.head.id, lang, x.word.id, x.word.form, x.out, x.ok, x.word.ref, x.word.given?.kind ?? '']))
	)).flat();
	for (const id of ['1', '2', '3', '7', 'd2', 'm1', 'psg1', 'pbg1', 'b1', 'b2', 'b3', 'i1', 'i2', 'i3', 'i4'])
		assert.deepEqual((await queries.derivationsOf(id)).filter((d) => d.head.id === id).flatMap(shown), listed.filter(([head]) => head === id).map(([, ...rest]) => rest).sort(), `the words of ${id}`);
	assert.equal((await queries.derivationsOf('h_hand'))[0].form, 'h_hand');
	assert.equal((await queries.derivationsOf('h_hand2'))[0].form, 'h_hand', 'another source for the same word');
	const [pit] = await queries.derivationsOf('te_pit');
	assert.equal(pit.form, 'te_pit');
	assert.deepEqual([headword(pit.head), oldWord(pit.head), headword(hand.head)], ['*kuẓ-ay', '*guẓay', 'hásta'], 'where only the root is compared, the old word stands as in the dictionary');
	assert.deepEqual([inLines(pit.head, pit.langs.length), inLines(hand.head, hand.langs.length)], [true, false]);
	assert.deepEqual(pit.cols.map((c) => [c.lang, ...c.words.map((w) => w.word.form)]), [['Tamil', 'kuẓ'], ['Telugu', 'goḍ', 'goḍ'], ['Telugu', 'gur']], 'words with the same outcome of the root stand together, whatever vowel came after it');
	assert.deepEqual((await queries.derivationsOf('ho_water')).map((d) => [d.head.id, d.form]), [['m1', 'ho_water']]);
	assert.deepEqual((await queries.derivationsOf('2')).map((d) => [d.head.id, d.form, d.from]), [['i1', '2', 'Proto-Indo-Iranian'], ['2', '', 'Old Indo-Aryan']], 'where a word came from stands before what became of it');
	assert.deepEqual((await queries.derivationsOf('ng_name')).map((d) => [d.head.id, d.form]), [['b1', 'ng_name']], 'a variant of an inherited word');
	for (const id of ['4', 'k_seven', 's_throw', 'h_loan', 'h_part', 'h_sister', 'd1', 'te_elsewhere', 'kh_water2', 'bur_name', 'no such word']) assert.deepEqual(await queries.derivationsOf(id), [], id);
});

// ── the laws that the site is built with, where npm run db:stage has prepared them ──────────

const live = fileURLToPath(new URL('../static/laws/', import.meta.url));
const staged = existsSync(join(live, '../db/pack.json'));
test('the site has laws, and the page can use what the build prepared for it', { skip: !staged && 'npm run db:stage has not run' }, async () => {
	const folders = JSON.parse(readFileSync(join(live, 'index.json'), 'utf8'));
	assert.ok(folders['indo-aryan'], 'the commit in data-version.json needs the folder sound_laws/ of moli-mandala/data');
	for (const [family, lang, share] of [['indo-aryan', 'Pa', 0.5], ['dravidian', 'Parji', 0.3], ['munda', 'kh', 0.3], ['burushaski', 'Berger-NG', 0.5], ['indo-iranian', 'PIr', 0.5]]) {
		if (!folders[family]) continue;
		const source = sourceOf(family, folders, live);
		const { file } = read(await source.laws(), source);
		assert.deepEqual([...file.laws, ...file.odd].flatMap((law) => law.errors), []);
		const words = await labOf(source, lang);
		assert.ok(words.filter((x) => x.ok).length > words.length * share, `${share * 100}% of the words of ${family}, ${lang} are regular`);
		assert.deepEqual(words.filter((x) => !x.ok && !x.reasons?.length).map((x) => x.word.id), [], 'each exception is accounted for');
	}
});
