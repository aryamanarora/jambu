/** What the lists of headwords, words and sources are searched and ordered by. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { languageAlone, namedLanguages } from '../src/lib/branches.ts';
import { citationAndRemarks, citationParts } from '../src/lib/citation.ts';
import { ordered, unpackHeadwords } from '../src/lib/headwords.ts';
import { commonMeaning } from '../src/lib/server/commonMeaning.ts';
import { ENTERED, findSources, NO_SOURCE_SEARCH, sortSources, yearIn } from '../src/lib/sources.ts';
import { looseSpelling } from '../src/lib/spelling.ts';
import { fieldsFrom, fieldsQuery } from '../src/lib/urlParams.ts';

test('many words at once get the same loose spellings as each alone', () => {
	const words = ['gā̃v', 'śakkar', 'cā̃d', '', 'ā̃kʰ', '√dram', 'rā jā ', 'tsovrang', 'kəm', 'घर', 'ammā', 'un', 'chhāchh'];
	const alone = words.map(looseSpelling);
	assert.deepEqual(looseSpelling(words.map((word) => `${word}\0`).join('')).split('\0').slice(0, -1), alone);
	assert.deepEqual([alone[0], alone[1], alone[2]], ['gaanv', 'shakkar', 'chaand'].map(looseSpelling));
});

test('a typed name means one language, or else all of a branch or family', () => {
	const languages = [
		{ name: 'Indo-Aryan', clade: 'OIA' },
		{ name: 'Dardic', clade: 'MIA' },
		{ name: 'Khowar', clade: 'Chitrali' },
		{ name: 'Kalasha', clade: 'Chitrali' },
		{ name: 'Marathi', clade: 'Marathi-Konkani' },
		{ name: 'Konkani', clade: 'Marathi-Konkani' },
		{ name: 'Tamil', clade: 'S. Dravidian I' }
	];
	const named = (typed) => namedLanguages(typed, languages).map(({ name }) => name);
	assert.deepEqual(named('khowar'), ['Khowar']);
	assert.deepEqual(named('Marathi'), ['Marathi'], 'and not the whole branch that begins with this name');
	assert.deepEqual(named('sanskrit'), ['Indo-Aryan']);
	assert.deepEqual(named('kho'), ['Khowar']);
	assert.deepEqual(named('dardic'), ['Dardic', 'Khowar', 'Kalasha'], 'and not only the few words that have this name for a language');
	assert.deepEqual(['Dardic', 'Indo-Aryan', 'Khowar'].map((name) => languageAlone({ id: name.slice(0, 4), name })), ['Dardic [Dard]', 'Indo-Aryan', 'Khowar']);
	assert.deepEqual(named('dravidian'), ['Tamil']);
	assert.deepEqual(named('icelandic'), []);
});

test('the parts of a citation', () => {
	assert.deepEqual(citationParts('Sukumar Sen\\.\n*An Etymological Dictionary of Bengali: c\\. 1000–1800 A\\.D\\.*\\.\nEastern Publishers, Calcutta, 1971\\.'), {
		authors: 'Sukumar Sen',
		title: 'An Etymological Dictionary of Bengali: c. 1000–1800 A.D',
		published: 'Eastern Publishers, Calcutta, 1971'
	});
	assert.deepEqual(citationParts("Jules Bloch, L'Indo-Aryen. Paris, 1934."), { authors: 'Jules Bloch', title: "L'Indo-Aryen. Paris, 1934", published: '' });
	assert.equal(citationParts('J. Bloch and R. L. Turner, Letters. London, 1930.').authors, 'J. Bloch and R. L. Turner');
	assert.deepEqual(citationParts("Bloch, J. 1934. *L'Indo-Aryen*. Paris."), { authors: 'J. Bloch', title: "L'Indo-Aryen. Paris", published: '' });
	assert.equal(citationParts('Journal of the Royal Asiatic Society, London.').authors, '', 'a title before the first comma');
	assert.deepEqual(citationParts(null), { authors: '', title: '', published: '' });
	const source = 'Richard F\\. Strand\\.\nNuristân\\.\n1997–2021\\.\nURL: [http://nuristan\\.info/](http://nuristan.info/)\\.\nRead in 2026\\.';
	assert.deepEqual(citationAndRemarks(source), {
		cited: 'Richard F\\. Strand\\.\nNuristân\\.\n1997–2021\\.\n [http://nuristan\\.info/](http://nuristan.info/)\\.',
		remarks: 'Read in 2026\\.'
	});
});

const SOURCES = {
	languages: [
		{ id: 'M', name: 'Marathi', clade: 'Marathi-Konkani' },
		{ id: 'K', name: 'Konkani', clade: 'Marathi-Konkani' },
		{ id: 'T', name: 'Tamil', clade: 'S. Dravidian I' }
	],
	sources: [
		['Molesworth 1857', 'James T. Molesworth', 'Marâṭhî dictionary', 'Bombay, 1857', 1857, 0, 900, [[0, 900]]],
		['Turner 1962', 'Ralph Lilley Turner', 'A comparative dictionary', 'London, 1962', 1962, 0, 1000, [[0, 500], [1, 400], [2, 100]]],
		['CPD', '', 'Critical Pali Dictionary', '', null, 2, 3, [[2, 3]]],
		['Zvelebil 1990', 'Kamil V. Zvelebil', 'Dravidian linguistics', 'Pondicherry, 1990', 1990, 3, 0, []]
	].map(([name, authors, title, published, year, entered, words, languages]) => ({ id: name, name, authors, title, published, year, entered, words, languages, texts: 0 }))
};
const find = (search) => findSources(SOURCES, { ...NO_SOURCE_SEARCH, ...search });
const names = (found) => found.sources.map(({ source }) => source.name);

test('sources are found by their authors, titles, languages, years and by how much is entered', () => {
	assert.equal(find({}).sources.length, 4);
	assert.deepEqual(names(find({ author: 'turner ralph' })), ['Turner 1962']);
	assert.deepEqual(names(find({ author: 'cpd' })), ['CPD'], 'an abbreviation');
	assert.deepEqual(names(find({ title: 'marathi' })), ['Molesworth 1857'], 'without its accents');
	assert.deepEqual(names(find({ title: 'dictionary' })), ['Molesworth 1857', 'Turner 1962', 'CPD']);
	assert.deepEqual(names(find({ entered: 'Not entered' })), ['Zvelebil 1990']);

	const marathi = find({ language: 'Marathi' });
	assert.deepEqual(marathi.sources.map(({ source, words }) => [source.name, words]), [['Molesworth 1857', 900], ['Turner 1962', 500]]);
	assert.deepEqual(find({ language: 'dravidian' }).sources.map(({ words }) => words), [100, 3], 'only the words of the languages asked for');
	assert.deepEqual([...find({ language: 'indo-aryan' }).languages], [0, 1], 'a whole family');

	assert.deepEqual(names(find({ year: '196' })), ['Turner 1962']);
	assert.deepEqual(names(find({ year: '–1899' })), ['Molesworth 1857']);
	assert.deepEqual([1899, 1900, 1949, 1950, null].map(yearIn('1900-1949')), [false, true, true, false, false]);
	assert.deepEqual([null, 1960].map(yearIn('')), [true, true]);
	// the choices below the map say what each of them would show, so a choice changes only the other one
	const old = find({ year: '–1899' });
	assert.deepEqual([old.entered, old.periods], [[1, 0, 0, 0], [1, 0, 2, 0]]);
	assert.deepEqual(find({ entered: ENTERED[0] }).periods, [1, 0, 1, 0]);
});

test('sources in different orders', () => {
	const by = (order) => sortSources(find({}).sources, order).map(({ source }) => source.name.split(' ')[0]);
	assert.deepEqual(by('words'), ['Turner', 'Molesworth', 'CPD', 'Zvelebil']);
	assert.deepEqual(by('languages'), ['Turner', 'Molesworth', 'CPD', 'Zvelebil']);
	assert.deepEqual(by('name'), ['CPD', 'Molesworth', 'Turner', 'Zvelebil']);
	assert.deepEqual(by('year'), ['Molesworth', 'Turner', 'Zvelebil', 'CPD'], 'those without a year last');
});

test('headwords in different orders', () => {
	const { words, below } = unpackHeadwords({
		words: 'ákṣi\náśva\n*kar-\ngrā́ma',
		glosses: 'eye\nhorse\n\n(the) army, village',
		ids: '43\n920\nd1\n4368',
		language: [0, 0, 1, 0],
		earliest: [0, 0, 6, 1],
		marks: [1, 1, 0, 7],
		below: ['H', 'M', 'P'],
		heirs: [[1], [1, 2], [], [2, 1]],
		letters: [['a', 2], ['k', 1], ['g', 1]]
	});
	assert.deepEqual(words.map(({ heirs }) => heirs.map((place) => below[place])), [['H'], ['H', 'P'], [], ['M', 'P']]);
	assert.deepEqual(words.map(({ letter }) => letter).join(''), 'aakg');
	const { root, compared, guessed, count } = words[3];
	assert.deepEqual([root, compared, guessed, count], [true, true, true, 2]);
	const by = (order) => ordered(words, order).map(({ id }) => id);
	assert.deepEqual(by('word'), ['43', '920', 'd1', '4368']);
	assert.deepEqual(by('languages'), ['920', '4368', '43', 'd1'], 'those with as many stay in the order of the dictionary');
	assert.deepEqual(by('age'), ['920', '43', '4368', 'd1']);
	assert.deepEqual(by('meaning'), ['4368', '43', '920', 'd1'], 'those without a meaning last');
	assert.equal(ordered(words, 'meaning').map(({ letter }) => letter).slice(0, 3).join(''), 'aeh', 'under the letters of their meanings');
});

test('a headword without a meaning gets the one that most languages have', () => {
	const common = (...glosses) => commonMeaning(glosses.map((gloss, language) => ({ language, gloss })));
	assert.equal(common('to stare, look', 'to look (at)', 'to look'), 'to look');
	assert.equal(common('hut', 'house', 'house; home'), 'house');
	assert.equal(common('he-goat', 'goat', 'sheep', 'goat', 'sheep'), 'goat, sheep', 'two that are almost as common');
	assert.equal(common('id. DED 1234', '', 'curated dialect correspondence'), '');
	// one language with many words counts once
	assert.equal(commonMeaning([...Array(5).fill({ language: 1, gloss: 'ruins' }), { language: 2, gloss: 'village' }, { language: 3, gloss: 'village' }]), 'village');
});

test('what is typed in the fields of a search is kept in the address', () => {
	const empty = { word: '', meaning: '', from: '' };
	const typed = { word: 'gā̃v', meaning: '  ', from: 'grā́ma [4368]' };
	const query = fieldsQuery(typed);
	assert.deepEqual(fieldsFrom(new URLSearchParams(query), empty), { ...typed, meaning: '' });
	assert.equal(fieldsQuery(empty), '');
	assert.deepEqual(fieldsFrom(new URLSearchParams('?word=a&page=3'), empty), { word: 'a', meaning: '', from: '' });
	assert.deepEqual(fieldsFrom(new URLSearchParams('?form=p&gloss=water&origin=uda'), empty), { word: 'p', meaning: 'water', from: 'uda' }, 'as before 2027');
});
