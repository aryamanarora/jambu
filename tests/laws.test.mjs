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
import { unpackComparison } from '../src/lib/isoglosses.ts';
import { changesAsText, patch } from '../src/lib/laws/changes.ts';
import { family } from '../src/lib/laws/classes.ts';
import { pieces } from '../src/lib/laws/cited.ts';
import { byChange, changesOf } from '../src/lib/laws/compared.ts';
import { columnsOf, inLines, outcomesOf, sideBySide } from '../src/lib/laws/derive.ts';
import { DRAVIDIAN, Dravidian, dravidianRoot } from '../src/lib/laws/dravidian.ts';
import { waysToRead } from '../src/lib/laws/oldDravidian.ts';
import { path, placeOf, slots } from '../src/lib/laws/explain.ts';
import { fromFiles, tell } from '../src/lib/laws/files.ts';
import { Lab, addOlder } from '../src/lib/laws/lab.ts';
import { MiddleIndoAryan, NewIndoAryan, PlainLanguage, alsoWord, headword, oldWord, stageOf, wordStart } from '../src/lib/laws/language.ts';
import { lawsOf, oddOf, parseFile, parseLaw, run, writeLaw } from '../src/lib/laws/laws.ts';
import { inLaws, plain } from '../src/lib/laws/bodoGaro.ts';
import { mundaSpellings } from '../src/lib/laws/munda.ts';
import { Inventory } from '../src/lib/laws/segments.ts';
import { FAMILIES } from '../src/lib/laws/source.ts';
import { fromMiddle } from '../src/lib/laws/spellings.ts';
import { inOrder, mainOf, merge, wordOf } from '../src/lib/laws/testWords.ts';
import { account, author, inText, levelled, otherStart, packVerdict, reasons, unpackVerdict } from '../src/lib/laws/verdict.ts';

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

test('a reason names the version of Claude that suggested it', () => {
	assert.deepEqual(['claude-opus-5-6', 'claude-sonnet-5', 'Claude', 'reader'].map(author), ['Claude Opus 5.6', 'Claude Sonnet 5', 'Claude', 'reader']);
});

/**
 * What the lab says about a word that a file of laws does not give: the kind of its reason and the reasons, and
 * the same once more from the short form in which the build keeps them. `make` gives the languages by their ids.
 */
function exceptions(text, make) {
	const { fam, file } = read(text);
	const labs = Object.fromEntries(Object.entries(make(fam)).map(([id, lang]) => [id, new Lab(lang, lawsOf(file, id))]));
	const entry = (form, more) => ({ id: '1', form, source: '', gloss: '', stem: false, ...more });
	const word = (old, form) => ({ id: form, head: typeof old === 'string' ? entry(old) : old, form, source: '', gloss: '', ref: '', note: '' });
	const why = (id, old, form, more) => {
		const lab = labs[id], w = { ...word(old, form), ...more }, r = lab.test(w), s = slots(lab.laws, oddOf(file, id), file.laws);
		if (r.ok) return ['regular'];
		const v = account(lab, s, w, r);
		assert.deepEqual(unpackVerdict(packVerdict(v), lab, s, w, r), v, `${form}: the same after it was kept in short`);
		return [v.kind, ...reasons(v, fam.inv)];
	};
	/** every step on the way that the account gives the word */
	const steps = (id, old, form) => {
		const lab = labs[id], w = word(old, form), r = lab.test(w), s = slots(lab.laws, oddOf(file, id), file.laws);
		return path(s, fam.inv.cut(r.reading.basis.form), account(lab, s, w, r).why.devs, fam).map((x) => ({ ...x, form: fam.inv.spell(x.form) }));
	};
	/** the form with which the second way of a word begins, where that is not the one that the laws were tested on */
	const start = (id, old, form) => {
		const lab = labs[id], w = word(old, form), r = lab.test(w);
		return otherStart(account(lab, slots(lab.laws, oddOf(file, id), file.laws), w, r))?.basis.form ?? '';
	};
	return { labs, entry, word, why, steps, start };
}

test('an exception without a change of its own is a name for not following a law', () => {
	const { why } = exceptions(`%lang To = kt
%lang Pa = kt
## k-c | k becomes c before front vowels |
k > c / # _ {i e}
%irregular
## k-kept | k stays k | To | loan | | instead of k-c`, (fam) => ({ To: new PlainLanguage('To', 'Toda', fam), Pa: new PlainLanguage('Pa', 'Parji', fam) }));
	assert.deepEqual(why('To', 'kele', 'kele'), ['loan', 'k stays k']);
	assert.deepEqual(why('Pa', 'kele', 'kele'), ['', 'does not follow “k becomes c before front vowels”']);
});

test('two recurring exceptions can stand at one law, and come in the order of the file', () => {
	const { why, steps } = exceptions(`%lang Pa = pk
## single | A double consonant is made single |
? dialect
C1 C1 > C1
%irregular
## hard | A first d becomes t | Pa | sporadic | | before single
d > t / # _
## raised | a becomes e after a first t | Pa | dialect | | before single
a > e / # t _
## nasal | A double b becomes m | Pa | sporadic | | instead of single
b b > m
## closed | a becomes o before m | Pa | sporadic | | after single
a > o / _ m
## final-e | A final a becomes e | Pa | analogy | | after single
a > e / _ #`, (fam) => ({ Pa: new PlainLanguage('Pa', 'Parji', fam) }));
	assert.deepEqual(why('Pa', 'dakka', 'teka'), ['sporadic+dialect', 'a first d becomes t', 'a becomes e after a first t'], 'the second one works on what the first has made');
	assert.deepEqual(why('Pa', 'dabba', 'dama'), ['sporadic', 'a double b becomes m']);
	assert.deepEqual(why('Pa', 'dabba', 'doma'), ['sporadic', 'a double b becomes m', 'a becomes o before m'], 'one in the place of the law and one after it');
	assert.deepEqual(why('Pa', 'dakka', 'take'), ['sporadic+analogy', 'a first d becomes t', 'a final a becomes e'], 'one before the law and one after it');
	assert.deepEqual(steps('Pa', 'dakka', 'take').map(({ law, how, form }) => `${law?.id ?? ''} ${how} ${form}`), ['  dakka', 'hard odd takka', 'single  taka', 'final-e odd take'], 'with the law between them');
	assert.deepEqual(why('Pa', 'dakka', 'takka'), ['sporadic+dialect', 'a first d becomes t', 'does not follow “A double consonant is made single”'], 'one before a law that is not followed');
});

const SHORTER = `%lang Pk = mia
%lang H = nia
## tv-tt | tv becomes tt |
t v > t t
## single | A double consonant is made single and the vowel before it long | nia
V1 C1 C1 > V1[long] C1
## final | Final short vowels are lost | nia
{a i u} > ∅ / C _ #
%irregular
## short | The vowel stays short | nia | analogy | | instead of single
V1 C1 C1 > V1 C1
## asp-lost | An aspirate loses its breath | nia | sporadic | | before final
cʰ > c
## voiced | A stop became voiced | nia | sporadic | | after final
t > d / V _
## final-kept | The final vowel stays | H | dialect | | instead of final`;
const indoAryan = (fam) => ({ Pk: new MiddleIndoAryan('Pk', 'Prakrit', fam), H: new NewIndoAryan('H', 'Hindi', fam, { verb: /nā$/ }), X: new PlainLanguage('X', 'X', fam) });

test('a word that is irregular can go back to another form of its old word: a Prakrit one, or one on which several languages agree', () => {
	const { labs, entry, word, why, start } = exceptions(SHORTER, indoAryan);
	const prakrit = entry('cʰatvara');
	addOlder([[labs.Pk, [word(prakrit, 'cʰattara'), word(prakrit, 'cʰappara')]], [labs.H, [word(prakrit, 'cʰākar')]]]);
	assert.deepEqual(prakrit.also, [{ form: 'cʰappara', from: 'Prakrit' }, { form: 'cʰattara', from: 'Prakrit' }], 'the forms of the middle languages, the irregular ones first');
	assert.deepEqual(why('H', prakrit, 'cʰāpar'), ['older', 'regular from Prakrit cʰappara']);
	assert.deepEqual(why('H', prakrit, 'cʰapar'), ['older+analogy', 'from Prakrit cʰappara', 'the vowel stays short'], 'or one recurring exception away from it');
	assert.deepEqual(why('H', prakrit, 'capar'), ['older+analogy+sporadic', 'from Prakrit cʰappara', 'the vowel stays short', 'an aspirate loses its breath'], 'or two');
	assert.deepEqual(why('H', prakrit, 'cʰāpariā'), ['older+affix', 'from Prakrit cʰappara', 'the stem is regular, the ending is another']);
	assert.deepEqual(why('H', prakrit, 'cʰatar'), ['analogy', 'the vowel stays short'], 'not where the form of the dictionary explains as much');
	assert.deepEqual(['cʰāpar', 'cʰapar', 'cʰatar'].map((form) => start('H', prakrit, form)), ['cʰappara', 'cʰappara', ''], 'and only then the second way begins with that form');
	assert.deepEqual(why('Pk', prakrit, 'cʰabbara')[0], '', 'Prakrit words do not go back to each other');
	assert.deepEqual(why('H', 'cʰatvara', 'cʰāpar'), ['', 't > p']);
	const several = tell(entry('cʰatvara'), { old: { form: 'cʰappara', name: '' }, given: { kind: 'expressive', note: 'imitates a sound', by: 'claude-opus-5-6', date: '2027-01-01' } });
	assert.deepEqual(why('H', several, 'cʰāpar'), ['older', 'regular from *cʰappara'], 'a form that no text has');
	assert.deepEqual(why('H', several, 'kuṭ'), ['expressive', 'imitates a sound'], 'what the data says about all words from an old word comes last');
});

test('a word of an older time does not follow a law yet, and that is no other form of its old word', () => {
	const { entry, why, start } = exceptions(`%lang H = nia
## tv-tt | tv becomes tt |
? older | tv is still there
t v > t t
## single | A double consonant is made single |
C1 C1 > C1
## final | Final short vowels are lost |
{a i u} > ∅ / C _ #
%irregular
## asp-lost | An aspirate loses its breath | nia | sporadic | | before final
cʰ > c`, indoAryan);
	const both = entry('cʰatva', { also: [{ form: 'cʰatvva', from: '' }] });
	assert.deepEqual(why('H', 'cʰatva', 'cʰatv'), ['older', 'tv is still there']);
	assert.deepEqual(why('H', 'cʰatva', 'catv'), ['older+sporadic', 'tv is still there', 'an aspirate loses its breath']);
	assert.deepEqual(why('H', both, 'cʰatv'), ['older', 'tv is still there', 'regular from *cʰatvva']);
	assert.deepEqual([start('H', 'cʰatva', 'cʰatv'), start('H', 'cʰatva', 'catv'), start('H', both, 'cʰatv')], ['', '', ''], 'the second way begins with the same form as the first one');
});

test('a word can have another ending beside an irregular stem, if nothing explains all of it', () => {
	const { entry, why } = exceptions(SHORTER, indoAryan);
	const also = (form) => [{ form, from: '' }];
	assert.deepEqual(why('H', 'cʰatta', 'cʰatar'), ['analogy+affix', 'the vowel stays short', 'the ending is another']);
	assert.deepEqual(why('X', 'cʰatta', 'cʰattar'), ['affix', 'the stem is regular, the ending is another'], 'in a language whose endings the laws do not know, only beside a regular one');
	assert.equal(why('X', 'cʰatva', 'cʰatvar')[0], '');
	assert.deepEqual(why('H', 'cʰatta', 'cʰatī'), ['analogy+affix', 'the vowel stays short', 'the ending is another'], 'that the final vowel stays says nothing where the ending is another');
	assert.deepEqual(why('H', entry('cʰatvari', { also: also('cʰattari') }), 'cʰatari'), ['analogy+dialect', 'the vowel stays short', 'the final vowel stays'], 'two reasons for the whole word before one that leaves the ending');
	assert.deepEqual(why('H', entry('cʰatta', { also: also('cʰāta') }), 'cʰādar'), ['sporadic+affix', 'a stop became voiced', 'the ending is another'], 'from the form of the dictionary before another one');
});

test('where a word can be read in more than one way, one that leaves a single reason counts', () => {
	const { labs, word, why } = exceptions(`## r-i | r̩ becomes i |
r̩ > i
## loss | Single stops are lost between vowels |
{k t} > ∅ / V _ V
## gap | y stands between two a |
∅ > y / a _ a
%irregular
## r-a | r̩ becomes a | | sporadic | | instead of r-i
r̩ > a`, indoAryan);
	const nearest = labs.Pk.test(word('amr̩ta', 'amaya')).reading.basis;
	assert.deepEqual(nearest, { form: 'amr̩taka', label: '-ka-' }, 'the ending looks like that of -aka-, and amiaya is nearer than amia');
	assert.deepEqual(why('Pk', 'amr̩ta', 'amaya'), ['sporadic', 'r̩ becomes a']);
});

test('a suffix that the old word lacks is a reason, and so is what stands before or after the word', () => {
	const { entry, why } = exceptions(`%lang Pa = mia
%lang Pk = mia
%lang H = nia
## initial | v and dv become b at the beginning | nia
d v > b / # _
## tv-tt | A v after a stop becomes like it | nia
ṭ v > ṭ ṭ
## p-v | p is v between vowels | Pk
p > v / V _ V
## loss | Single stops are lost between vowels | Pk H
{k t} > ∅ / V _ V
## as | -aḥ becomes -o | mia
aḣ > ō / _ #
## m-end | -m becomes -ṁ | mia
m > ṁ / _ #
## one-vowel | Two vowels become one | nia
a a > ā
## single | A double consonant is made single and the vowel before it long | nia
V1 C1 C1 > V1[long] C1
## e-o | There is one e and one o | nia
{ē ō} > {e o}
## final | Final short vowels are lost | nia
{a i u} > ∅ / C _ #`, (fam) => ({ ...indoAryan(fam), Pa: new MiddleIndoAryan('Pa', 'Pali', fam) }));
	const suffix = (s) => ['affix', `regular with the suffix ${s}`];
	assert.deepEqual(why('Pk', 'puñja', 'puñjāvia'), suffix('-āpita-'));
	assert.deepEqual(why('Pa', 'sukʰa', 'sukʰēna'), suffix('-ēna'), 'a case that became a word of its own');
	assert.deepEqual(why('Pa', 'uras', 'uraṁ'), suffix('-am'));
	assert.deepEqual([why('Pa', 'ima', 'imō'), why('Pa', 'ima', 'imē')], [suffix('-aḥ'), suffix('-ē')], 'pronouns have endings of their own');
	assert.notDeepEqual(why('Pa', 'kāma', 'kāmē'), suffix('-ē'), 'and other words have not');
	// Turner has it under kʰáṭvā, “with -l-”, and Jambu writes that *kʰaṭval-
	assert.deepEqual(why('H', entry('kʰaṭvala', { id: '3781-2', stem: true }), 'kʰāṭolā'), suffix('-ōl-'), 'a suffix with another vowel');
	assert.equal(why('H', 'kʰaṭvala', 'kʰāṭolā')[0], '', 'which a headword of the book itself cannot have');
	assert.deepEqual(why('H', 'dvāra', 'gʰarbār'), ['affix', 'regular, but gʰar- stands before it'], 'a compound');
	assert.deepEqual(why('H', 'dvāra', 'bārkʰāna'), ['affix', 'regular, but -kʰāna stands after it']);
	assert.equal(why('H', 'dvāra', 'sbār')[0], '', 'one consonant is no word');
});

test('a form of Pali or Prakrit is read as the laws of the later languages need it', () => {
	assert.deepEqual(['maila', 'bʰaujjā', 'ṇāliara', 'kʰaṇa', 'gacchati', 'cʰaḍḍai', 'vaḍḍʰāpēti', 'bʰamāvēti', 'kapi'].map(fromMiddle), ['maïla', 'bʰaüjjā', 'nāliara', 'kʰaṇa', 'gacchati', 'cʰaḍḍati', 'vaḍḍʰāpayati', 'bʰamāpayati', 'kapi']);
});

test('a word that is said twice keeps its halves alike, whatever the laws make of them', () => {
	const { fam } = read('');
	const same = 'doubled, and its two halves are kept alike', vowel = 'doubled, with another vowel in one half', echo = 'followed by an echo of itself';
	const hindi = new NewIndoAryan('H', 'Hindi', fam, { verb: /nā$/ }), gujarati = new NewIndoAryan('G', 'Gujarati', fam, { verb: /v[ũu]$/ }), prakrit = new MiddleIndoAryan('Pk', 'Prakrit', fam);
	const why = (lang, old, form) => lang.because({ form, head: { form: old } }, [], [], () => [])?.join(': ') ?? '';
	for (const [old, form, how] of [
		['kaṭakaṭa', 'kaṭkaṭī', same], ['mārayati', 'mārā-mārī', same], ['dʰaṭ', 'dʰaṛādʰaṛ', same], ['kaṭakaṭa', 'kaṭkaṭānā', same],
		['dʰūma', 'dʰūm-dʰām', vowel], ['haḍa', 'haṛbaṛ', echo], ['sammukʰa', 'āmnā-sāmnā', echo],
		['candana', 'candan', ''], ['kaṅkaṇa', 'kaṅgan', ''], ['nandana', 'nandan', ''], ['viṁśati', 'bīs', '']
	]) assert.equal(why(hindi, old, form), how && `affix: ${how}`, form);
	assert.equal(why(gujarati, 'kalakala', 'kaḷkaḷvũ'), `affix: ${same}`, 'a verb without its ending');
	assert.equal(why(prakrit, 'spʰurati', 'pʰurapʰurai'), `affix: ${same}`);
	assert.equal(why(prakrit, 'kaṭakaṭāyatē', 'kaḍakaḍai'), '', 'the old word is doubled already, and the laws hold for both halves');
});

test('a word that still has the form of the Sanskrit one was taken over from there', () => {
	const marathi = new NewIndoAryan('OM', 'Old Marathi', read('').fam, { verb: /ṇẽ$/ });
	const why = (old, form, star = false) => marathi.because({ form, head: { form: old, star } }, [], [], () => [])?.[0] ?? '';
	assert.deepEqual([why('prakaṭa', 'prakaṭ'), why('prakaṭáyati', 'prakaṭaṇẽ'), why('śabda', 'sabda'), why('vicāra', 'bicār')], ['loan', 'loan', 'loan', 'loan'], 'a single stop between vowels, or two unlike consonants');
	assert.deepEqual([why('hásta', 'hāt'), why('nāman', 'nām'), why('danta', 'dant'), why('*prakaṭa', 'prakaṭ', true)], ['', '', '', ''], 'worn, as inherited words can be, or from a word that no text has');
});

test('no word can fail to follow a law that only changes the notation', () => {
	const why = (usual) => exceptions(`## length-gone | Long e is written e |\n${usual}\nē > e\n%irregular`, (fam) => ({ To: new PlainLanguage('To', 'Toda', fam) })).why('To', 'kēl', 'kēl').slice(1);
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
	const { fam, file } = read(text, { diphthongs: ['ai', 'au'], raised: cites.raised });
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
	assert.deepEqual(hindi('pañcama', 'pā̃cvā̃'), ['pañcamaka -ka-'], 'also where it is nasal');
	const sindhi = reader({ verb: /[ai]ṇu$/, cases: true });
	assert.deepEqual(sindhi('gʰōṭa', 'gʰoṭo'), ['gʰōṭaḣ -aḥ'], 'the ending of the nominative');
	assert.deepEqual(hindi('gʰōṭa', 'gʰoṭo'), ['gʰōṭa'], 'not in a language that goes back to the stem');
	const bengali = reader({ verb: /ā$/, noun: 'aka', alike: true, quantity: false, worn: { e: ['iā', 'ā'], o: ['uā', 'ā'] } });
	assert.deepEqual(bengali('kūṭa', 'kuṭo'), ['kūṭa', 'kūṭukaka -uka-ka-', 'kūṭaka -ka-'], 'an ending of today can have been two others: kuṭo was kuṭā, and bene was bāniyā');
	assert.deepEqual(bengali('vāṇija', 'bene'), ['vāṇija', 'vāṇijikā -ikā-', 'vāṇijaka -ka-']);
	const umlaut = reader({ verb: /nā$/ }, `## umlaut | a becomes e before i |
a > e / _ C i
## loss | k is lost between vowels |
k > ∅ / V _ V
## one-vowel | Two vowels become one |
{a i} {a ā} > ā`);
	assert.deepEqual([umlaut('māla', 'mālā'), umlaut('mala', 'malā'), umlaut('mala', 'melā')], [['mālaka -ka-'], ['malaka -ka-'], ['malikā -ikā-']], 'where two suffixes lead to the same ending, the rest of the word decides');
	const nepali = new NewIndoAryan('N', 'Nepali', read('').fam, { verb: /a?nu$/, quantity: false, letters: [[/[śṣ]/g, 's']] });
	assert.deepEqual(['śīśu', 'dūr'].map((form) => nepali.spell(form)), ['sisu', 'dur'], 'differences that only the script makes');
});

test('a root keeps its last consonant, and a stem that ends in one can make a noun in -a-', () => {
	const hindi = reader({ verb: /nā$/, noun: 'anaka' }), prakrit = reader('Pk');
	assert.deepEqual(hindi('kʰis', 'kʰisnā', 'to slip'), ['kʰisati as a verb, -ati : kʰise in the 3rd person singular', 'kʰisanaka as a verb, -ana-ka-'], '-is is no ending here, since no vowel would be left');
	assert.deepEqual([hindi('tʰar', 'tʰar').map((x) => x.split(' ')[0]), hindi('díś', 'dis'), hindi('nábʰas', 'nabʰ')], [['tʰar', 'tʰara'], ['díś', 'díśa -a-'], ['nábʰas']]);
	assert.ok(prakrit('tʰar', 'tʰarai').some((x) => x.startsWith('tʰarati ')));
	assert.ok(prakrit('díś', 'disā').includes('diśā -ā-'));
	assert.ok(prakrit('nábʰas', 'ṇaha').includes('nabʰa -a-'), 'but the -as of a noun is an ending');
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
	const stems = reader({ verb: /ibā$/, noun: 'itavya', stem: true });
	assert.deepEqual(stems('calāpayati', 'calā', 'to set in motion').slice(0, 2), ['calāpaya imperative -āpaya', `calāpayati : calāe ${third}`], 'the headword can be the causative itself');
	assert.ok(stems('stʰāpayati', 'tʰāp', 'to place').includes('stʰāpa imperative -a'), 'but stʰāpayati is none');
	const assamese = reader({ verb: /iba$/, noun: 'itavya', last: /a$/ });
	assert.deepEqual([assamese.named('cālitavya', 'cāliba'), assamese.named('cālaka', 'cālā')], ['cālitavya causative : cālib without a', 'cālaka causative'], 'from a form that the data names');
});

test('a verb is regular if one of its two forms is, and the other one then follows it', () => {
	const { fam, file } = read(`${ENDINGS}
## shorter | A long vowel before two consonants is short |
ū > u / _ C C`);
	const lab = new Lab(new NewIndoAryan('x', 'x', fam, { verb: /nā$/, noun: 'anaka' }), file.laws);
	const word = (old, form, gloss) => ({ id: form, form, source: form, gloss, head: { id: old, form: old, gloss: '', source: old } });
	const said = (w, by = lab) => {
		const r = by.test(w), forms = by.forms(w, r);
		return [r.ok, ...forms.map((f) => `${f.reading.basis.form} > ${fam.inv.spell(f.out)} ${f.ok ? '✓' : '×'}`), levelled(forms)];
	};
	assert.deepEqual(said(word('calati', 'calnā', 'to move')), [true, 'calati > cale ✓', 'calanaka > calnā ✓', '']);
	assert.deepEqual(said(word('pūcati', 'pūcnā', 'to ask')), [true, 'pūcati > pūce ✓', 'pūcanaka > pucnā ×', 'infinitive by analogy with the 3rd person']);
	assert.deepEqual(said(word('pūcati', 'pucnā', 'to ask')), [true, 'pūcati > pūce ×', 'pūcanaka > pucnā ✓', '3rd person by analogy with the infinitive']);
	assert.deepEqual(said(word('pūcati', 'picnā', 'to ask')), [false, 'pūcati > pūce ×', 'pūcanaka > pucnā ×', ''], 'irregular in both');
	assert.equal(lab.test(word('pūcati', 'picnā', 'to ask')).reading.beside, undefined, 'and then judged in the 3rd person');
	assert.deepEqual(said(word('gʰōṭa', 'gʰoṭā', 'horse')), [true, 'gʰōṭaka > gʰoṭā ✓', ''], 'a noun has one form');
	const cited = new Lab(new NewIndoAryan('x', 'x', fam, { verb: /m$/, third: true }), file.laws);
	assert.deepEqual(said(word('calati', 'cale', 'to move'), cited), [true, 'calati > cale ✓', ''], 'and so has a verb where the 3rd person is cited');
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

test('a word quoted from a text is compared in the nominative, or in the 3rd person singular', () => {
	const awadhi = reader({ verb: /./, text: /^(?:ai|ahi|ata|iyai|ā)$/u, cases: true, nasals: true });
	assert.deepEqual(awadhi('hásta', 'hastu'), ['hásta', 'hásta : hasta in the nominative', 'hastaka -ka- : hastā in the nominative'], 'another case: the laws decide');
	assert.ok(awadhi('gʰōṭa', 'gʰoṭahi').includes('gʰōṭa : gʰoṭa in the nominative'));
	for (const form of ['calai', 'calata', 'calahi']) assert.deepEqual(awadhi('cálati', form, 'to move', 'moves'), ['cálati : cale in the 3rd person singular'], form);
});

test('nouns and verbs of Sinhala are compared without the endings that came in later', () => {
	const level = { passive: /enavā$/, cause: /(?<=[aāiīuū].*[^aāiīuū])a?v(?=[ae]navā$)|(?<=([^aāiīuū]))\1(?=a?navā$)/ };
	const sinhala = reader({ verb: /[ae]navā$/, mid: true, bare: [/a$/, /ya$/], level });
	assert.deepEqual(sinhala('gāma', 'gama'), ['gāma', 'gāma : gam without the ending of the nominative']);
	assert.ok(sinhala('gā', 'gaya').includes('gā : gā without the ending of the nominative'), 'before it a long vowel is written as a short one');
	const third = 'in the 3rd person singular', verb = (old, form) => sinhala(old, form, 'to move', 'moves');
	assert.deepEqual(verb('cālayati', 'salanavā'), [`cālati with the endings of -ati : sale ${third}`]);
	assert.deepEqual(verb('cálati', 'salenavā'), [`calīyati passive, -īya- : salīe ${third}`]);
	for (const form of ['salavanavā', 'salvanavā', 'sallanavā']) assert.deepEqual(verb('cálati', form), [`calāpati -āpaya- with the endings of -ati : salave ${third}`], form);
	assert.deepEqual(verb('cálati', 'salavenavā'), [`calāpīyati passive of a causative, -āpīya- : salavīe ${third}`]);
	assert.deepEqual(verb('calāpayati', 'salavanavā'), verb('cálati', 'salavanavā'), 'the headword can be the causative itself');
	assert.deepEqual(verb('mucyatē', 'midenavā'), [`mucyati with the endings of -ati : mide ${third}`, `mucyīyati passive, -īya- : midīe ${third}`], 'from an old passive, or from one made of it');
	const infinitive = reader({ verb: /[ae]navā$/, noun: 'ana', level });
	assert.equal(infinitive('cálati', 'salavanavā', 'to drive')[1], 'calāpana -āpana-', 'a causative’s infinitive, from its root');
});

test('the 3rd person of Khowar ends in a consonant, and its causatives keep their vowel before every ending', () => {
	const khowar = reader({ verb: /(?<=.)i?k$/, noun: 'ikka', alike: true, level: { passive: /(?!)/, cause: /(?<=.)ei?k$/, kept: true } }, `## person | -ati becomes -ir |
a t i > i r / C _ #
## cause | -āpir becomes -eir |
ā p > e / _ i r #
## single | Double consonants become single |
C1 C1 > C1
## final | Final short vowels are lost |
a > ∅ / C _ #`);
	assert.deepEqual(khowar('vartati', 'bortik', 'to turn'), ['vartati : bortir in the 3rd person singular', 'vartikka -ik-ka-']);
	assert.deepEqual(khowar('vartati', 'barteik', 'to make turn'), ['vartāpati -āpaya- with the endings of -ati : barteir in the 3rd person singular', 'vartāpikka -āpik-ka-']);
});

test('a causative of Kotgarhi has no v before the ending of the 3rd person, and loses a ə there', () => {
	const laws = `${ENDINGS.replace("a > ∅ / V C _ n V", "a > ∅ / V C _ C V")}
## schwa | a becomes ə in the last syllable |
a > ə / V C _ C #`;
	const kotgarhi = reader({ verb: /nõ$/, noun: 'anakam', cause: /au$/, caused: 'ā', schwa: 'ə' }, laws), third = 'in the 3rd person singular';
	assert.equal(kotgarhi('cálati', 'calaunõ', 'to drive', 'moves')[0], `calāpayati -āpaya- : calāe ${third}`);
	assert.equal(kotgarhi('vismarati', 'bisərnõ', 'to forget', 'forgets')[0], `vismarati : bisre ${third}`);
});

test('a word from a source that does not write long vowels is compared with the length that the laws give it', () => {
	const { fam, file } = read(ENDINGS), lang = new NewIndoAryan('x', 'x', fam, { verb: /nā$/, flat: /^survey/, letters: [[/a$/, 'ā', /^survey/]] });
	lang.use(file.laws);
	const word = (word, ...sources) => wordOf({ id: word + sources, word, sources: sources.map((id) => ({ id, name: id + ' 2008' })), tags: '', gloss: '', notes: '' }, { id: '1', form: 'mālakī', source: 'mālakī', gloss: '' }, lang);
	const asked = (w) => lang.readings(w).slice(0, 1).map(({ target, as }) => [fam.inv.spell(target), as ?? '']);
	assert.deepEqual([word('mala', 'survey').form, word('mala', 'turner').form], ['malā', 'mala'], 'a spelling can hold for one source only');
	assert.deepEqual(asked(word('mali', 'survey')), [['mālī', 'with the vowel length that its source leaves out']]);
	assert.deepEqual(asked(word('mali', 'turner')), [['mali', '']]);
	assert.deepEqual(asked(word('meli', 'survey')), [['melī', 'with the vowel length that its source leaves out']], 'another vowel stays another vowel');
	assert.equal(merge([word('mali', 'survey'), word('mali', 'turner')])[0].flat, false, 'two sources: one of them tells');
});

/** Laws in which the fate of a vowel depends on the accent, and each class of verbs has an ending of its own. */
const ACCENTED = `## vowel | ā becomes ō, but not before the accent |
ā > ō // _ C V[acc] | _ C V C V[acc]
## accent | The accent goes |
V1[acc] > V1[-acc]
## final | -a and -aka are lost, and -ikā becomes -i |
a k a > ∅ / _ #
i k {ā ō} > i ∅ ∅ / _ #
a > ∅ / C _ #
## ending | -ati becomes -a, -ayati -ī and -āpayati -ā |
{ā ō} p a y a t i > ā ∅ ∅ ∅ ∅ ∅ ∅ / _ #
a y a t i > ī ∅ ∅ ∅ ∅ / _ #
a t i > a ∅ ∅ / _ #
## person | -āmi becomes -um, -ayāmi -em and -āpayāmi -ām |
{ā ō} p a y {ā ō} m i > ā ∅ ∅ ∅ ∅ m ∅ / _ #
a y {ā ō} m i > e ∅ ∅ m ∅ / _ #
{ā ō} m i > u m ∅ / _ #`;

test('a word keeps the accent of the old word when it gets another ending, unless the vowel that had it is gone', () => {
	const cites = { verb: /(?!)/, accent: true, oblique: [['ikā\u0301', '-ikā\u0301-']], marks: [[/i\u030C$/u, 'ī']] }, palula = reader(cites, ACCENTED);
	assert.deepEqual(palula('mā\u0301la', 'mōli'), ['mā\u0301li -i-'.normalize('NFC')]);
	assert.deepEqual(palula('mā\u0301la', 'māli'), ['mālikā\u0301 -ikā\u0301-'.normalize('NFC')], 'the ending can have it');
	assert.deepEqual(palula('māla\u0301', 'mōli'), ['māli -i-'], 'the last vowel had it');
	assert.deepEqual(new NewIndoAryan('x', 'x', read('').fam, cites).spell('mali\u030C'), 'malī', 'an accent that shows a long vowel');
});

test('a verb can be cited in the 3rd person, whose ending shows its class, or in the 1st', () => {
	const cited = reader({ verb: /m$/, third: true }, ACCENTED), palula = (...word) => cited(...word).filter((x) => !/as a noun| : .*[aīā][aīā] in/.test(x)), third = 'in the 3rd person singular';
	assert.deepEqual(palula('calati', 'cala', 'to move', 'moves'), ['calati']);
	assert.deepEqual(palula('calati', 'calī', 'to move', 'moves'), ['calati', 'calayati -aya-'], 'it can have gone over to another class');
	assert.deepEqual(palula('calati', 'calā', 'to drive', 'moves'), ['calati', 'calāpayati -āpaya-']);
	assert.deepEqual(palula('calati', 'cal', 'to move', 'moves'), ['calati', `calati : cala ${third}`, `calayati -aya- : calī ${third}`, `calāpayati -āpaya- : calā ${third}`], 'the stem');
	assert.deepEqual(palula('calati', 'calum', 'to move', 'moves'), ['calāmi 1st person', 'calayāmi 1st person, -aya-', 'calāpayāmi 1st person, -āpaya-']);
	assert.deepEqual(palula('cala', 'calī', 'to move', 'moving'), ['cala', 'calayati as a verb, -aya-']);
	assert.deepEqual(palula('cala', 'cal', 'moving', 'moving'), ['cala'], 'a noun');
});

test('a stressed ending can close with y, and then the whole word shows which ending it has', () => {
	const kohistani = reader({ verb: /(?!)/, oblique: [['ikā\u0301', '-ikā\u0301-'], ['akī\u0301', '-akī\u0301-']] }, `## y | -ikā́ becomes -iy and -akī́ -ay |
{i a} k {ā[acc] ī[acc]} > {i a} ∅ y / _ #
## final | -a is lost |
a > ∅ / C _ #`);
	assert.deepEqual(kohistani('gʰaṭa', 'gʰaṭiy'), ['gʰaṭikā\u0301 -ikā\u0301-'.normalize('NFC')]);
	assert.deepEqual(kohistani('gʰaṭa', 'gʰaṭay'), ['gʰaṭakī\u0301 -akī\u0301-'.normalize('NFC')]);
	assert.deepEqual(kohistani('gʰaṭa', 'gʰaṭ'), ['gʰaṭa']);
});

test('a word that Turner gives by its root alone can be a noun in -a or a verb', () => {
	const hindi = reader({ verb: /nā$/, noun: 'anaka' }, `## final | -a is lost |
a > ∅ / C _ #
## ending | -ati becomes -e |
a t i > e ∅ ∅ / _ #`);
	assert.deepEqual(hindi('dʰur', 'dʰur', 'pole of a cart'), ['dʰur', 'dʰura as a noun, -a-']);
	assert.deepEqual(hindi('caṭṭ', 'caṭṭnā', 'to lick')[0], 'caṭṭati as a verb, -ati : caṭṭe in the 3rd person singular');
	assert.deepEqual(hindi('tvac', 'tvac', 'skin'), ['tvac', 'tvaca -a-'], 'c, t and ś also end nouns, so that a verb is not tried; the noun has an -a in Pali taca');
});

test('the raised vowels of Kashmiri are sounds, and its nouns can stand in the dative', () => {
	const kashmiri = reader({ verb: /un$/, noun: 'anaḣ', cases: true, raised: true, oblique: [['asya', 'dative in -asya'], ['akasya', 'dative in -kasya']] }, `## loss | k is lost between vowels |
k > ∅ / V _ V
## genitive | -asya becomes -as, and -is after another a |
a a s y a > i s
a s y a > a s
## raised | -aaḥ and -aḥ become ᵘ or nothing, -ikā becomes ᵘ̈ |
a a ḣ > ᵘ
i ā > ᵘ̈
a ḣ > ∅
## umlaut | a changes before a raised vowel |
a > {o ü} / _ C {ᵘ ᵘ̈}`);
	assert.deepEqual(kashmiri('gala', 'golᵘ'), ['galakaḣ -kaḥ'], 'ᵘ is not the u of golu');
	assert.deepEqual(kashmiri('gala', 'gülᵘ̈'), ['galikā -ikā-'], 'ü is another vowel than u');
	assert.deepEqual(kashmiri('gala', 'galas'), ['galasya dative in -asya']);
	assert.deepEqual(kashmiri('gala', 'galis'), ['galakasya dative in -kasya']);
	assert.deepEqual(kashmiri('gala', 'gal'), ['galaḣ -aḥ']);
});

test('an old word made from a verb with a suffix has not the ending of the verb', () => {
	const { spell } = FAMILIES[0];
	assert.deepEqual(['*lipyatēṭṭ-', '*pacyatēkk-', '*calatill-', 'hásta-', '*kuṭṭ'].map((word) => spell(word).form), ['lipyaṭṭa', 'pacyakka', 'calalla', 'hásta', 'kuṭṭa']);
});

test('words that the sources write by letters or by sounds stand in one spelling', () => {
	const { fam } = read('', { diphthongs: ['ai', 'au'] });
	const info = (id) => FAMILIES[0].languages.find((l) => l.id === id);
	const spelled = (id, ...forms) => forms.map((form) => info(id).make(id, info(id).name, fam).spell(form));
	assert.deepEqual(spelled('A', 'cʰāl', 'jāl', 'xāt', 'śāt', 'barʰā', 'gʰɔr'), ['sāl', 'zāl', 'xāt', 'xāt', 'barʰā', 'gʰar']);
	assert.deepEqual(spelled('L', 'ᶑandʰ', 'saɓā', 'kɔṛā'), ['ḍandʰ', 'sabbā', 'kauṛā']);
	assert.deepEqual(spelled('Ku', 'ʦɔ̌kũṛ̃', 'nɔ̄̃ṛ̃ⁱ', 'pɔ̌ṛʌ̃ṛ̃', 'bā̃ṛ̃ə', 'loi'), ['caukuṇ', 'nauṇ', 'pauṛaṇ', 'bāṇ', 'loī']);
	assert.deepEqual(spelled('P', 'āiā', 'bʰāī'), ['āyā', 'bʰāī']);
	assert.deepEqual(spelled('H', '*hātʰ', '-vāl', 'hātʰ-'), ['hātʰ', 'vāl', 'hātʰ'], 'the signs of a reconstruction and of a part of a word are no sounds');
	assert.deepEqual(spelled('Md', 'r̆aṣi', 'rat', 'dum'), ['ṣaṣi', 'rai', 'dun'], 'a last t and m are written for what is spoken as i and n');
	assert.deepEqual(spelled('Sh', 'dʌn', 'dɔn', 'hāstu', 'bʰag'), ['dan', 'don', 'hasto', 'bʰak'], 'the sources of Shina differ in length, and a last stop has no voice');
	assert.deepEqual(spelled('Kho', 'oxtiri', 'ohʦ', 'ūx', 'poŋg', 'aśṭ'), ['ortiri', 'orʦ', 'uɣ', 'poŋ', 'aṣṭ'], 'r before a stop is heard as h or x in Khowar');
	assert.deepEqual(spelled('ktg', 'ʣɪbbʰ', 'kāḷɔ'), ['ʣibʰ', 'kaḷɔ'], 'the length of a vowel tells no words apart in Kotgarhi');
	assert.deepEqual(spelled('bhad', 'tlāi', 'dlãu'), ['ṭḷāī', 'ḍḷãū'], 'tl and dl stand for one sound each in Bhadrawahi');
	const alike = (id, ...forms) => {
		const language = info(id).make(id, '', fam);
		return [...new Set(forms.map((form) => fam.inv.spell(language.fold(fam.inv.cut(language.spell(form))))))];
	};
	assert.deepEqual(alike('OH', 'bandʰa', 'bãdʰa', 'baṁdʰa', 'bandʰ'), ['bãdʰa'], 'a nasal before a stop, and a last a that newer books leave out');
	assert.deepEqual([alike('srk', 'kannᵘ', 'kan'), alike('MB', 'yāy', 'jāy'), alike('MB', 'śĭśu', 'sisu')], [['kan'], ['jāy'], ['sisu']]);
	const awadhi = info('OAw').make('OAw', '', fam);
	assert.equal(new Set(['jāvaï', 'jāyaï', 'jāaï', 'jāï'].map((form) => fam.inv.spell(awadhi.fold(fam.inv.cut(form))))).size, 1, 'what stands between a vowel and the ending of the 3rd person');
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
		['Kannada', 'hāl', 'hāl', ''],
		['Kannada', 'aṁṭu', 'aṇṭ', ''],
		['Kannada', 'aṁgal', 'aŋg', 'a'],
		['Kannada', 'eṁb', 'emb', ''],
		['Telugu', 'ceṁ', 'cem', ''],
		['Telugu', 'rēyi', 'rē', 'i', 'moved'],
		['Telugu', 'koḍku', 'koḍ', '', 'joined'],
		['Kota', 'kayṛ', 'kaṛ', 'i'], // the vowel after the root is heard before its last consonant
		['Toda', 'oz̡', 'oz', ''], // the hook only marks where the tongue stands
		['Toda', 'áśky', 'aś', '', 'joined'], // an accent, and a letter of its own
		['Kuwi', 'vvahali', 'vah', 'a'],
		['Malto', 'ṭónḍ', 'ṭōṇḍ', ''],
		['Kurux', 'xaṛnā', 'xaṛ', ''] // -nā is how the dictionary cites a verb
	])
		assert.deepEqual(dravidianRoot(word, lang), { form: root, next, moved: more === 'moved', joined: more === 'joined' }, `${lang} ${word}`);
	assert.equal(dravidianRoot('-', 'Tamil'), null);
});

test('what a suffix has done to a Dravidian root is a reason', () => {
	const lang = new Dravidian('Tamil', 'Tamil', family(new Inventory(DRAVIDIAN)));
	const why = (root, next, whole) => {
		const form = lang.spell(whole);
		return lang.because({ whole, form, head: { root, next } }, lang.cut(root), lang.cut(form), (old) => lang.cut(old))?.[1];
	};
	assert.match(why('pa', [], 'pattu'), /the root ends in its vowel/);
	assert.match(why('koṯ', ['a'], 'koṟṟavaṉ'), /is lost before the consonant of a suffix/);
	assert.match(why('ēṯ', ['u'], 'ēppu'), /is lost before the consonant of a suffix/);
	assert.match(why('tok', ['a'], 'tōl'), /have become one long vowel/);
	assert.match(why('key', ['a'], 'kīppu'), /have become one long vowel/, 'or one of almost the same height');
	assert.match(why('kay', ['a'], 'kēl'), /have become one long vowel/);
	assert.match(why('kav', ['a'], 'kēl'), /more than one part of the root differs/);
});

test('a word of an older time misses all the later laws at once, and what a suffix has done to it is a reason beside that', () => {
	const { labs, entry, why } = exceptions(`%lang Kannada = kt
## p-h | p becomes h at the start of a word |
? older | p stays
p > h / # _
## zh-l | ẓ becomes ḷ |
? older | ẓ is still there
ẓ > ḷ
## written | ẓ is written ṛ̆ |
? never
ẓ > ṛ̆
## end | The vowel after the root is not compared |
a y > ∅ / C _ #
{a i u} > ∅ / C _ #`, (fam) => ({ Kannada: new Dravidian('Kannada', 'Kannada', fam) }));
	const root = (root, next, whole) => why('Kannada', entry(root + next, { root, next: [next] }), labs.Kannada.lang.spell(whole), { whole });
	assert.deepEqual(root('paẓ', 'a', 'haḷe'), ['regular']);
	assert.deepEqual(root('paẓ', 'a', 'paḷe'), ['older', 'p stays']);
	assert.deepEqual(root('paẓ', 'a', 'paṛ̆e'), ['older', 'p stays', 'ẓ is still there']);
	assert.deepEqual(root('paẓ', 'u', 'pakke'), ['older+affix', 'p stays', 'ẓ is still there', 'the root consonant is lost before the consonant of a suffix']);
	assert.deepEqual(root('paẓ', 'u', 'hakke'), ['affix', 'the root consonant is lost before the consonant of a suffix'], 'a word of today');
	assert.deepEqual(root('paẓ', 'a', 'poṛ̆e').slice(0, 1), [''], 'one sound that nothing explains, beside p and ẓ');
	assert.deepEqual(root('paẓ', 'a', 'mēle'), ['etymology', 'probably, as more than one part of the root differs']);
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
word('h_seven2', 'H', 'sātʰ', 'seven', '2'); // regular from the Prakrit word
word('h_odd', 'H', 'cʰak', 'seven', '2'); // says entries.csv
word('pk_seven', 'Pk', 'sattʰa', 'seven', '2');
word('gaw_seven', 'Gaw', 'sat', 'seven', '2'); // Gawarbati has no laws yet
word('3', 'Indo-Aryan', '*dīpa', 'lamp');
word('pk_lamp', 'Pk', 'dīva', 'lamp', '3');
word('h_lamp', 'H', 'dīp', 'lamp', '3');
word('h_lamp2', 'H', 'ḍīv', 'lamp', '3'); // from ḍīpa, says entries.csv
word('4', 'Indo-Aryan', 'lōka', 'world'); // without a descendant that the laws are tested on
word('7', 'Indo-Aryan', 'ásyati', 'throws');
word('pk_thrown', 'Pk', 'attʰa', 'thrown', '7'); // from asta, says old-forms.csv
word('s_throw', 'S', 'asaṇu', 'to throw', '7'); // the page knows Sindhi, but the laws do not yet
word('gaw_world', 'Gaw', 'lok', 'people', '4');
word('j1', 'Indo-Aryan', 'ṭakkar', 'collision', '', { Tags: 'not-reconstructed' }); // the word of a modern language, until the set has an old form
word('h_collision', 'H', 'ṭakkar', 'collision', 'j1');
word('j2', 'Indo-Aryan', '*cakka', 'wheel', '', { Tags: 'jambu-reconstruction', Source: 'claude-opus-5-6' }); // worked out with these laws, which it therefore cannot test
word('h_wheel', 'H', 'cāk', 'wheel', 'j2');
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
word('b4', 'PBr', '*mẹ́l', 'wine');
word('ys_wine', 'Bur', 'mél', 'wine', 'b4', berger('YS:Yasin'));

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
	[['Indo-Aryan', 'Indo-Aryan', 'OIA'], ['Gaw', 'Gawarbati', 'Kunar'], ['PDr', 'Proto-Dravidian', 'Old Dravidian'], ['PSD1', 'Proto-South Dravidian I', 'Old Dravidian'], ['PMu', 'Proto-Munda', 'Old Munda'], ['PKher', 'Proto-Kherwarian', 'Old Munda'], ['PSG', 'Proto-Sora-Gorum', 'Old Munda'], ['PBG', 'Proto-Bodo-Garo', 'Other'], ['Garo', 'Garo', 'Other'], ['PBr', 'Proto-Burushaski', 'Burushaski'], ['Bur', 'Burushaski', 'Burushaski'], ['Indo-ir', 'Proto-Indo-Iranian', 'Old Iranian'],
		['Pas', 'Pashai', 'Pashai'], ...FAMILIES.flatMap((f) => f.languages).filter((l) => l.id !== 'Indo-Aryan' && !l.dialect).map((l) => [l.id, l.name, 'MIA'])]
		.map(([ID, Name, Clade]) => ({ ID, Name, Clade })));
table('cldf/dialects.csv', ['ID', 'Tag', 'Language_ID', 'Source_Language_ID', 'Name', 'Glottocode', 'Latitude', 'Longitude', 'Clade', 'Location', 'Quality'], []);
table('cldf/tags.csv', ['Tag', 'Name', 'Category', 'Note'], []);
table('cldf/references.csv', ['ID', 'Short', 'Source', 'Progress', 'Provenance', 'Editor', 'OCR', 'Etymology_Provenance'],
	[['CDIAL', 'Turner', 1966], ['dedr', 'Burrow', 1984], ['survey', 'Regmi', 1990], ['dictionary', 'Platts', 1884], ['kannauji', 'Dwivedi', 2010], ['berger-auto', 'Berger', 1998]]
		.map(([ID, name, year]) => ({ ID, Short: name[0] + year, Source: `${name}, A. ${year}. *A book*.`, OCR: 'No' })));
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
	[{ Form_ID: 'h_lamp', Law: 'p-v', Kind: 'loan', Note: 'learned, "dīpa"', By: 'claude-opus-5-6', Date: '2026-12-31' }, { Form_ID: 'h_loan', Kind: 'loan', By: 'claude-opus-5-6', Date: '2026-12-31' }]);
table('sound_laws/old-forms.csv', ['Form_ID', 'Old_Form', 'Name', 'By', 'Date'],
	[{ Form_ID: 'pk_thrown', Old_Form: 'ásta-', Name: 'past participle', By: 'claude-opus-5-6', Date: '2027-01-01' }]);
table('sound_laws/entries.csv', ['Entry', 'Old_Form', 'Stage', 'Change', 'Attested', 'Kind', 'Note', 'By', 'Date'],
	[{ Entry: '1', Old_Form: 'ginda' }, { Entry: '2', Kind: 'analogy', Note: 'numbers influence each other' }, { Entry: '3', Old_Form: 'ḍīpa', Stage: 'MIA', Change: 'ḍ for d' }, { Entry: '99', Kind: 'expressive', Note: 'imitates a sound' }]
		.map((row) => ({ ...row, By: 'claude-opus-5-6', Date: '2027-01-01' })));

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
	assert.deepEqual(await forms('Pk'), [['pk_seven', '2', 'sattʰa', 'sapta', false], ['pk_lamp', '3', 'dīva', 'dīva', true], ['pk_thrown', '7', 'attʰa', 'attʰa', true]]);
	assert.deepEqual(await forms('H'), [['h_hand', '1', 'hātʰ', 'hātʰ', true], ...[['h_odd', 'cʰak'], ['h_seven', 'satʰ'], ['h_seven2', 'sātʰ']].map(([id, form]) => [id, '2', form, 'sapt', false]), ['h_lamp', '3', 'dīp', 'dīv', false], ['h_lamp2', '3', 'ḍīv', 'dīv', false]]);
	const all = await source.words('H'), [hand, lamp] = ['h_hand', 'h_lamp'].map((id) => all.find((w) => w.id === id));
	assert.equal(hand.ref, 'Regmi 1990, Platts 1884', 'two sources with the same form');
	assert.deepEqual([lamp.head.form, lamp.head.source, lamp.head.star], ['dīpa', '*dīpa', true]);
	assert.deepEqual(lamp.given, { kind: 'loan', note: 'learned, "dīpa"', by: 'claude-opus-5-6', date: '2026-12-31' });
	assert.deepEqual([...(await source.given()).keys()], ['pk_thrown', 'h_lamp', '1', '2', '3'], 'the data can say something about single words and about old words');
	assert.deepEqual((await labOf(source, 'Pk')).map((x) => x.from), ['saptá', 'dīpa', 'ásta'], 'such as the old form that a word continues');
	assert.deepEqual(index['indo-aryan'].languages, ['Pa', 'Pk', 'H'], 'only languages that have laws');
	assert.match(said, /Pali, 2 words, 50\.0% of them regular/);
	assert.match(said, /1 rows are about no test word: h_loan/, 'a loan needs no reason');
	assert.match(said, /entries\.csv: 1 rows are about no old word: 99/);
	assert.match(said, /entries\.csv: no word goes back to the form of 1 entries: 1\n/, 'ginda');
});

test('an exception comes with the law that it does not follow, or with the other old form that it continues', async () => {
	const source = sourceOf('indo-aryan'), found = new Map((await labOf(source, 'H')).map((x) => [x.word.id, x.reasons]));
	assert.deepEqual([...found].filter(([, reasons]) => reasons), [
		['h_odd', ['numbers influence each other']],
		['h_seven', ['from Prakrit sattʰa', 'the vowel stays short']],
		['h_seven2', ['regular from Prakrit sattʰa']],
		['h_lamp', ['p is kept in words from Sanskrit']],
		['h_lamp2', ['regular from *ḍīpa']]
	]);
	assert.deepEqual((await source.heads()).map((h) => [h.id, h.also?.map(({ form, from }) => ({ form, from })), h.given?.note]), [
		['1', [{ form: 'ginda', from: '' }], undefined],
		['2', [{ form: 'sattʰa', from: 'Prakrit' }], 'numbers influence each other'],
		['3', [{ form: 'ḍīpa', from: '' }], undefined], // the regular Prakrit word is not kept, because no word needs it
		['7', undefined, undefined]
	]);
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
	assert.deepEqual(await rows('Berger-YS'), [['ys_alight', 'waú man-', 'waú', 'baú', false], ['ys_name', '', 'yék', 'yék', true], ['ys_wine', '', 'mél', 'mél', true]]);
});

test('of a language with dialects that are as far apart as languages, the words of all others are tested together', () => {
	const languages = ['laur', 'dar', 'Pas'].map((id) => FAMILIES[0].languages.find((l) => l.id === id));
	const in_ = (...codes) => languages.filter((l) => wordOf({ id: 'x', word: 'kām', gloss: '', notes: '', tags: codes.map((code) => `dialect:Pas:${code}:Somewhere`).join(' '), sources: [] }, {}, l.make(l.id, l.name, family(new Inventory({ diphthongs: [] }))), l)).map(({ id }) => id).join(' ');
	assert.deepEqual([in_(), in_('nir'), in_('laur'), in_('laur', 'dar'), in_('dar', 'nir'), in_('zoller-pas-darrainur')], ['Pas', 'Pas', 'laur', 'laur dar', 'dar', 'dar']);
	assert.equal(mainOf(languages).id, 'Pas', 'they stand for the language where it is compared with another');
	assert.equal(mainOf(languages.slice(0, 2)).id, 'laur');
	assert.equal(mainOf([]), undefined);
});

test('a long list of languages is cut into groups, and each of them is in one', () => {
	for (const { groups, languages } of FAMILIES) if (groups) assert.deepEqual(Object.values(groups).flat().sort(), languages.map(({ id }) => id).sort());
	assert.ok(FAMILIES[0].groups);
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

/** The modules of the site, as the browser has them, on the files of this small dictionary. */
const site = async () => {
	globalThis.fetch = async (path) => (existsSync(at(`static${path}`)) ? new Response(readFileSync(at(`static${path}`))) : new Response(null, { status: 404 }));
	return (await openSite(at('static/db'), { also: ['./laws/site'] })).queries;
};
const pageOf = async (queries, id) => (await queries.wordLab(id))?.parts ?? [];

test('a word’s own page says the same as the page of laws', async () => {
	const queries = await site();
	const [hand, ...none] = await pageOf(queries, '1');
	assert.equal(none.length, 0);
	assert.deepEqual(hand.words.map(({ info }) => info.name), ['Pali', 'Hindi-Urdu']);
	const why = ({ file, fam }, { lang, lab }, { word, r }) => (r.ok ? null : reasons(account(lab, slots(lab.laws, oddOf(file, lang), file.laws), word, r), fam.inv).join('; '));
	// a word that stands under another form of the old word is an exception there
	const fromHeadword = (part, { also, lab }, x) => (also ? { word: { ...x.word, head: part.head }, r: lab.test({ ...x.word, head: part.head }) } : x);
	const shown = (part) => part.cols.flatMap((c) => c.words.map((one) => fromHeadword(part, c, one)).map((x) => [c.lang, x.word.id, x.word.form, part.fam.inv.spell(x.r.out), x.r.ok, x.word.ref, x.word.given?.kind ?? '', why(part, c, x)])).sort();
	const listed = (await Promise.all(
		[['indo-aryan', 'Pa'], ['indo-aryan', 'Pk'], ['indo-aryan', 'H'], ['dravidian', 'Tamil'], ['dravidian', 'Telugu'], ['munda', 'sa'], ['munda', 'ho'], ['munda', 'kh'], ['indo-iranian', 'Indo-Aryan'], ['indo-iranian', 'PIr'],
			['sora-gorum', 'PSG-so'], ['sora-gorum', 'PSG-go'], ['bodo-garo', 'garobd2012-a-gajni'], ['bodo-garo', 'garobd2012-l-bharatpur'],
			...['HZ', 'NG', 'YS'].map((d) => ['burushaski', `Berger-${d}`])]
			.map(async ([family, lang]) => (await labOf(sourceOf(family), lang)).map((x) => [x.word.head.id, lang, x.word.id, x.word.form, x.out, x.ok, x.word.ref, x.word.given?.kind ?? '', x.reasons?.join('; ') ?? null]))
	)).flat();
	for (const id of ['1', '2', '3', '7', 'd2', 'm1', 'psg1', 'pbg1', 'b1', 'b2', 'b3', 'i1', 'i2', 'i3', 'i4'])
		assert.deepEqual((await pageOf(queries, id)).filter(({ head }) => head.id === id).flatMap(shown), listed.filter(([head]) => head === id).map(([, ...rest]) => rest).sort(), `the words of ${id}`);
	assert.equal((await pageOf(queries, 'h_hand'))[0].asked, 'h_hand');
	assert.equal((await pageOf(queries, 'h_hand2'))[0].asked, 'h_hand', 'another source for the same word');
	const [pit] = await pageOf(queries, 'te_pit');
	assert.equal(pit.asked, 'te_pit');
	assert.deepEqual([headword(pit.head), oldWord(pit.head), headword(hand.head)], ['*kuẓ-ay', '*guẓay', 'hásta'], 'where only the root is compared, the old word stands as in the dictionary');
	assert.deepEqual([pit, hand].map(({ head, words }) => inLines(head, words.length)), [true, false]);
	assert.deepEqual(pit.cols.map((c) => [c.lang, ...c.words.map((w) => w.word.form)]), [['Tamil', 'kuẓ'], ['Telugu', 'goḍ', 'goḍ'], ['Telugu', 'gur']], 'words with the same outcome of the root stand together, whatever vowel came after it');
	const about = async (id) => (await pageOf(queries, id)).map((part) => [part.head.id, part.about, part.from]);
	assert.deepEqual(await about('ho_water'), [['m1', 'ho_water', 'Proto-Munda']]);
	assert.deepEqual(await about('k1'), [['m1', '', 'Proto-Munda']], 'a form in between has the words that come from it');
	assert.deepEqual(await about('2'), [['i1', '2', 'Proto-Indo-Iranian'], ['2', '', 'Old Indo-Aryan']], 'where a word came from stands before what became of it');
	assert.deepEqual(await about('ng_name'), [['b1', 'ng_name', 'Proto-Burushaski']], 'a variant of an inherited word');
	assert.deepEqual((await pageOf(queries, 'h_wheel')).map((part) => [part.head.id, ...part.cols.flatMap((c) => c.words.map((x) => [x.word.id, x.r.ok]))]), [['j2', ['h_wheel', true]]], 'an old word that was worked out with these laws does not test them, but its page runs them');
	for (const id of ['4', 'gaw_seven', 's_throw', 'h_loan', 'h_part', 'h_sister', 'd1', 'te_elsewhere', 'kh_water2', 'bur_name', 'no such word']) assert.equal(await queries.wordLab(id), null, id);
});

test('each word of a page shows by its colour what the laws make of it, or what one of them did to it', async () => {
	const queries = await site(), lab = await queries.wordLab('2');
	assert.equal(lab.note, '2 of 6 words regular', 'the word itself, its sister in Iranian and the words that come from it');
	assert.deepEqual(['2', 'ir_seven', 'h_seven', 'h_odd', 'pk_seven', 'gaw_seven', 'h_hand'].map((id) => lab.status(id)), ['regular', 'regular', 'known', 'known', 'known', undefined, undefined], 'nothing is said of a language without laws');
	const lamp = await queries.wordLab('3');
	assert.deepEqual([...lamp.effects('pk_lamp')], [['p-v', 'changed']]);
	assert.deepEqual([...lamp.effects('h_lamp')], [['final-loss', 'changed'], ['p-v', 'against']], 'dīp has kept its p');
	assert.deepEqual(lamp.laws.map(({ law }) => law.id), ['p-v', 'final-loss'], 'the laws in their order');
	const [part] = lamp.parts;
	assert.deepEqual(part.only((record) => record.startsWith('pk_')).map(({ lang }) => lang), ['Pk']);
	assert.deepEqual((await queries.wordLab('1')).parts[0].only((record) => record === 'h_hand2').flatMap(({ words }) => words.map(({ word }) => word.id)), ['h_hand'], 'a record that another one stands for');
});

test('the words that only the other form of an old word gives stand under that form', async () => {
	const queries = await site(), lab = await queries.wordLab('3'), [part] = lab.parts;
	const under = (also) => part.cols.filter((c) => !c.also === !also).flatMap((c) => c.words.map(({ word, r }) => [c.lang, word.form, c.form, r.ok]));
	assert.deepEqual(under(false), [['Pk', 'dīva', 'dīpa', true], ['H', 'dīp', 'dīpa', false]]);
	assert.deepEqual(under(true), [['H', 'ḍīv', 'ḍīpa', true]]);
	const { also, words: [{ word: { head } }] } = part.cols.find((c) => c.also);
	assert.deepEqual([also.about, stageOf(also)], [{ stage: 'MIA', change: 'ḍ for d', attested: '', by: 'claude-opus-5-6' }, 'Middle Indo-Aryan'], 'with what the data says about it');
	assert.deepEqual([alsoWord(also), oldWord(head)], ['*ḍīpa', '*ḍīpa']);
	assert.deepEqual([also, { ...also, about: { ...also.about, attested: 'Prakrit ḍīva (Sheth p. 1)' } }, { form: 'ḍīva', from: 'Prakrit' }].map(alsoWord), ['*ḍīpa', 'ḍīpa', 'Prakrit ḍīva'], 'the asterisk is for what no text has');
	assert.deepEqual([lab.note, lab.other, ...['pk_lamp', 'h_lamp', 'h_lamp2'].map(lab.status.bind(lab))], ['1 of 3 words regular, 1 more from *ḍīpa', '*ḍīpa', 'regular', 'known', 'other']);
	assert.deepEqual((await queries.wordLab('1')).other, '', 'not if no word goes back to it');
});

test('a law that somebody tries runs on the words of the page at once', async () => {
	const queries = await site(), lab = await queries.wordLab('3'), [part] = lab.parts;
	const law = (id) => part.kept.laws.find((one) => one.id === id);
	const moved = () => part.moved.map(({ column, word, before }) => [column.lang, word.word.form, part.fam.inv.spell(before.r.out), part.fam.inv.spell(word.r.out), word.r.ok]);
	assert.deepEqual([lab.note, lab.status('h_lamp')], ['1 of 3 words regular, 1 more from *ḍīpa', 'known']);
	part.try({ ...law('p-v'), ...parseLaw('b > v / V _ V', {}, part.fam), id: 'p-v', sel: 'mia -Pa', name: 'only b' });
	assert.deepEqual([lab.note, lab.status('h_lamp'), lab.status('pk_lamp')], ['1 of 3 words regular', 'regular', 'open']);
	assert.deepEqual(moved(), [['Pk', 'dīva', 'dīva', 'dīpa', false], ['H', 'dīp', 'dīv', 'dīp', true], ['H', 'ḍīv', 'ḍīv', 'ḍīp', false]]);
	assert.deepEqual(lab.laws.map(({ law }) => law.id), ['final-loss']);
	part.try(null);
	assert.deepEqual([moved(), lab.note, lab.status('h_lamp')], [[], '1 of 3 words regular, 1 more from *ḍīpa', 'known'], 'nothing is left of it');
	part.try(parseLaw('v > p / _ #', { id: 'law', name: 'A new law', sel: 'H' }, part.fam), 'final-loss');
	assert.deepEqual([lab.status('h_lamp'), lab.laws.map(({ law }) => law.id)], ['regular', ['p-v', 'final-loss', 'law']], 'a new law has its place in the order');

	// what is kept stays in the browser, for the page of laws and for all other words
	const stored = new Map();
	globalThis.localStorage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: (key) => stored.delete(key) };
	await part.keep();
	assert.deepEqual([part.trial, part.changes.map(({ id, after }) => [id, after]), lab.status('h_lamp')], [null, [['law', 'final-loss']], 'regular']);
	assert.deepEqual([...stored.keys()], ['jambu-laws-indo-aryan']);
	assert.equal((await queries.wordLab('3')).status('h_lamp'), 'regular', 'also when the page is opened again');
	await part.reset('law');
	assert.deepEqual([stored.size, lab.status('h_lamp'), (await queries.wordLab('3')).status('h_lamp')], [0, 'known', 'known']);
	delete globalThis.localStorage;
});

// ── languages compared by their laws ────────────────────────────────────────

test('laws are one change if the id of one goes on from that of the other, unless a language has both', () => {
	const { file } = read(`%lang H = a
%lang P = b
%lang S = a c
%stage old | The first changes | before 500
## flap-long | ḍ becomes ṛ after a long vowel | b
ḍ > ṛ / V[long] _ V
## flap | ḍ becomes ṛ between vowels | a
ḍ > ṛ / V _ V
## flap-final | ḍ becomes ṛ at the end | c
ḍ > ṛ / _ #
%stage new | The later ones
## single | A double consonant is made single |
C1 C1 > C1
## flapped | ṛ becomes r | nobody
ṛ > r
## notation | Long e is written e |
? never
ē > e
%stage cut | Only for the comparison
## cut | What follows is left out |
V > ∅ / _ #`);
	const ids = (...languages) => byChange(file, languages).map((laws) => laws.map(({ id }) => id).join(' '));
	assert.deepEqual(ids('H', 'P', 'S'), ['flap flap-long', 'flap-final', 'single'], 'the law of the most languages names the change; what only changes the spelling is none');
	assert.deepEqual(ids('P'), ['flap-long', 'single']);

	const head = (form, gloss = '') => ({ id: form, form, source: '', gloss, stem: false });
	const [cart, fort, wall] = [head('gāḍī', 'cart; wagon'), head('gaḍa', 'fort'), head('kaḍa')];
	const { changes, stages } = changesOf(file, [{ id: 'H', seen: new Map([['flap', [fort, cart]]]) }, { id: 'P', seen: new Map([['flap-long', [cart]]]) }, { id: 'S', seen: new Map([['flap', [wall, cart]]]) }]);
	assert.deepEqual(stages, [{ name: 'The first changes', date: 'before 500', from: 0 }, { name: 'The later ones', date: '', from: 2 }]);
	assert.deepEqual(changes[0].laws.map(({ id, seen }) => [id, [...seen]]), [['flap', [[0, 2], [2, 2]]], ['flap-long', [[1, 1]]]], 'which languages have it, and on how many words it can be seen');
	assert.deepEqual(changes[2].laws.map(({ seen }) => [...seen]), [[[0, 0], [1, 0], [2, 0]]], 'a law that no word shows');
	assert.deepEqual(changes[0].examples.map(({ word }) => word), ['gāḍī', 'gaḍa', 'kaḍa'], 'the old words that show it in the most languages');
	assert.deepEqual(changes[0].examples[0], { id: 'gāḍī', word: 'gāḍī', gloss: 'cart' });
});

test('the languages of a family are compared when the site is built', () => {
	const file = (family) => join(at('static/laws'), index[family].folder, 'compared.bin');
	const { languages, like, common, stages, features } = unpackComparison(JSON.parse(inflateRawSync(readFileSync(file('indo-aryan')))));
	assert.deepEqual([languages, like, common[2]], [['Pa', 'Pk', 'H'], [[100, 67, 40], [67, 100, 60], [40, 60, 100]], [2, 3, 100]]);
	assert.deepEqual(stages.map(({ name, from }) => [name, from]), [['Old to Middle Indo-Aryan', 0], ['Middle to New Indo-Aryan', 3]]);
	assert.deepEqual(features.map(({ id, cells }) => [id, ...cells.map(({ words }) => words)]), [['accent-loss', 1, 1, 1], ['p-v', 0, 1, 0], ['s-stop', 1, 1, 1], ['compensatory', 0, 0, 1], ['final-loss', 0, 0, 1]], 'only words that come out exactly show a law');
	assert.ok(existsSync(file('munda')) && !existsSync(file('burushaski')), 'three dialects make no map');
	assert.deepEqual([index.munda.from, index.munda.to], [['PMu', 'PKher'], ['sa', 'ho', 'kh', 'PKher']], 'the words of the dictionary that laws lead from and to');
});

test('two languages have some laws in common and others alone, each with the old words on which it can be seen', async () => {
	const queries = await site();
	const both = async (...ids) => {
		const { compared, none } = await queries.lawsOfTwo(ids, () => true);
		return [compared && [compared.from, compared.words, compared.regular, ...compared.laws.map(({ law, has, rows }) => `${law.id} ${has.map(Number).join('')} ${rows.map(({ old }) => old.id)}`)], none];
	};
	assert.deepEqual(await both('Pa', 'H'), [['Old Indo-Aryan', 1, 1, 'accent-loss 11 1', 's-stop 11 1', 'compensatory 01 1', 'final-loss 01 1'], []]);
	assert.deepEqual(await both('H', 'Indo-Aryan'), [['Old Indo-Aryan', 3, 1, 'accent-loss 10 1', 's-stop 10 1', 'compensatory 10 1', 'final-loss 10 1'], []], 'a language beside the old one that it comes from');
	assert.deepEqual(await both('Pk', 'H'), [['Old Indo-Aryan', 2, 0, 'p-v 11 3'], []], 'it can be seen in Prakrit alone, since no Hindi word from *dīpa comes out exactly');
	assert.deepEqual(await both('H', 'Gaw'), [null, ['Gaw']], 'Gawarbati has no laws yet');
	assert.deepEqual(await both('H', 'Tamil'), [null, []], 'no old word can be in both');
	assert.deepEqual(await both('Bur', 'PBr'), [['Proto-Burushaski', 4, 4, 'o-final 10 b2', 'yi 10 b1', 'au-oo 10 b3', 'raising 10 b1', 'mid 10 b4'], []], 'by the word that fits best in any of its dialects');
	const { compared } = await queries.lawsOfTwo(['Pk', 'H'], (old) => old === '2');
	assert.deepEqual([compared.words, compared.laws.length], [1, 0], 'of the old words that are asked for');
});

test('the page of a language has the laws that lead to it, or else those that begin with it', async () => {
	const { lawsAbout, lawless, lawlessOf, lawHref } = await site();
	const about = (id) => lawsAbout(id).map(({ source, languages }) => `${source.id} ${languages.length > 3 ? languages.length : languages}`);
	assert.deepEqual(about('H'), ['indo-aryan H']);
	assert.deepEqual(about('Indo-Aryan'), ['indo-iranian Indo-Aryan', `indo-aryan ${FAMILIES[0].languages.length}`]);
	assert.deepEqual(about('Sk'), about('Indo-Aryan'), 'Sanskrit is the language that Turner calls Old Indo-Aryan');
	assert.deepEqual(about('Bur'), ['burushaski Berger-HZ,Berger-NG,Berger-YS'], 'one language of the dictionary, three of the lab');
	assert.deepEqual(about('PBr'), ['burushaski Berger-HZ,Berger-NG,Berger-YS']);
	assert.deepEqual(about('Gaw'), []);
	assert.equal(lawHref('H', 'p-v'), '/laws?lang=H&law=p-v');
	const missed = (from, to, name = to) => lawless({ id: from, name: from }, { id: to, name });
	assert.deepEqual([missed('Indo-Aryan', 'Gaw'), missed('Indo-Aryan', 'H'), missed('Indo-Aryan', 'Sk'), missed('PMu', 'PSG', 'Proto-Sora-Gorum'), missed('PDr', 'H')], [true, false, false, false, true]);
	assert.deepEqual(await Promise.all(['gaw_seven', 'h_seven', 'h_loan', '1', 'no such word'].map(async (id) => (await lawlessOf(id))?.id)), ['Gaw', undefined, undefined, undefined, undefined]);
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
