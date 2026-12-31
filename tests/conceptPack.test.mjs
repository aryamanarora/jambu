import assert from 'node:assert/strict';
import test from 'node:test';
import { packConcept, packConceptRow, unpackConcept, unpackConceptRow } from '../src/lib/conceptPack.ts';

const hindi = { language_id: 'H', language: 'Hindi-Urdu', clade: 'W. Hindi', color: 'FF6600', lat: 27, long: 78, historical: false };
const old = { language_id: 'Indo-Aryan', language: 'Indo-Aryan', clade: 'OIA', color: null, lat: null, long: null, historical: true };
const atHindi = [{ key: 'language:Hindi-Urdu', name: 'Hindi-Urdu', lat: 27, long: 78 }];
const braj = [{ key: 'dialect:H:Braj', name: 'Hindi-Urdu: Braj', lat: 27.5, long: 77.7 }, { key: 'dialect:H:Agra', name: 'Hindi-Urdu: Agra', lat: 27.2, long: 78 }];
const concept = { id: 948, name: 'WATER', category: 'noun', etyma_count: 2, unetym_count: 2, lang_count: 2, form_count: 6 };

test('the words of a meaning are the same after packing', () => {
	const detail = {
		concept,
		etyma: [
			{
				etymon: '8082', word: 'pānī́ya', gloss: 'to be drunk', source: 'CDIAL', language: 'Indo-Aryan', clade: 'OIA',
				languages: ['Indo-Aryan', 'Hindi-Urdu'], ocr: 0,
				forms: [
					{ form_id: '8082', word: 'pānī́ya', gloss: 'water', ...old, places: [], ocr: 0 },
					{ form_id: 'f_a', word: 'pānī', gloss: 'water', ...hindi, places: atHindi, ocr: 0 },
					{ form_id: 'f_b', word: 'pānī <i>m</i>', gloss: '', ...hindi, places: braj, ocr: 1 }
				]
			},
			{
				etymon: 'd4070', word: 'd4070', gloss: '', source: 'DEDR', language: null, clade: null, languages: [], ocr: 1,
				forms: [{ form_id: 'f_c', word: 'nīr', gloss: 'water', language_id: null, language: null, clade: null, color: null, lat: null, long: null, historical: false, places: [], ocr: 0 }]
			}
		],
		unetym: [
			{ form_id: 'f_d', word: 'jal', gloss: 'water; rain', ...hindi, places: atHindi, ocr: 0 },
			{ form_id: 'f_e', word: 'pāṇī', gloss: 'water', ...hindi, places: atHindi, ocr: 0, best_guess: { etymon: '8082', similarity: 2 / 3, matched_word: 'pānī' } }
		]
	};
	const packed = packConcept(detail);
	assert.deepEqual(unpackConcept(packed), detail);
	assert.deepEqual(unpackConcept(JSON.parse(JSON.stringify(packed))), detail, 'and after the way through a file');
	assert.equal(packed.language.values.length, 3, 'a language is listed once');
	assert.deepEqual(unpackConcept(packConcept({ concept, etyma: [], unetym: [] })), { concept, etyma: [], unetym: [] });
});

test('the bars in the list of meanings are the same after packing', () => {
	const group = (family, bars) => ({ family, bars, rest: 0, unetym_count: 1 });
	const row = {
		...concept, rest: 3, bars: [{ etymon: '8082', n: 134 }, { etymon: 'f_7k2thd2yloney', n: 5 }],
		reflex_family_bars: [group('Indo-Iranian', [{ etymon: '8082', n: 134 }]), group('Dravidian', []), group('Other', [])]
	};
	assert.deepEqual(unpackConceptRow(packConceptRow(row)), row);
});
