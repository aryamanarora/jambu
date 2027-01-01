/**
 * columns.ts — JSON in which a list of alike objects stands as one list for each of their fields,
 * and every text or object that repeats stands there once. Packed, the words of a page take a third
 * of the bytes of plain JSON that way. `fromColumns(JSON.parse(text))` gives back what `toColumns`
 * took: numbers, strings, booleans, null, lists, plain objects and maps.
 */

/** One list for each of `keys`, of `$rows` values. */
type Rows = { $rows: number; keys: string[]; columns: unknown[] };
/** Places in the list `of`; -1 where there is no value, -2 for null. */
type Places = { $at: string; of: unknown };
/** Lists of these lengths that stand one after the other in `joined`. */
type Lists = { $lengths: string; joined: unknown };
type Pairs = { $keys: unknown; values: unknown };

/** Small numbers as one text with a character for each: -2 is #, -1 is $, 0 is %, and so on. */
const SHIFT = 37;
const SURROGATES = 0x800; // these characters cannot stand alone
const written = (numbers: number[]) =>
	numbers.map((n) => String.fromCodePoint(n + SHIFT < 0xd800 ? n + SHIFT : n + SHIFT + SURROGATES)).join('');
const read = (text: string) =>
	Array.from(text, (character) => {
		const code = character.codePointAt(0)!;
		return (code < 0xd800 ? code : code - SURROGATES) - SHIFT;
	});

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Map);

export function toColumns(value: unknown): unknown {
	if (Array.isArray(value)) return list(value);
	if (value instanceof Map) return { $keys: list([...value.keys()]), values: list([...value.values()]) } satisfies Pairs;
	if (!isObject(value)) return value;
	return Object.fromEntries(Object.entries(value).flatMap(([key, one]) => (one === undefined ? [] : [[key, toColumns(one)]])));
}

/** What tells a value from others, for everything but numbers, which are as short as their place. */
function identity(value: unknown): unknown {
	if (typeof value !== 'object' || value === null) return value;
	let text = texts.get(value);
	if (!text) texts.set(value, (text = JSON.stringify(value, (_, one) => (one instanceof Map ? [...one] : one))));
	return text;
}
const texts = new WeakMap<object, string>();

function list(items: unknown[]): unknown {
	if (items.length < 2) return items.map(toColumns);
	const real = items.filter((item) => item !== undefined && item !== null);
	const nested = real.length > 0 && typeof real[0] === 'object';
	const gaps = nested ? real.length < items.length : items.includes(undefined);
	const lists = nested && real.every(Array.isArray);
	// whole lists seldom repeat, but what is in them does
	const ids = !gaps && (lists || !(nested || typeof real[0] === 'string')) ? null : items.map(identity);
	if (ids) {
		const distinct = new Map<unknown, unknown>();
		items.forEach((item, i) => item !== undefined && item !== null && !distinct.has(ids[i]) && distinct.set(ids[i], item));
		if (gaps || distinct.size < real.length * 0.8) {
			const place = new Map([...distinct.keys()].map((id, i) => [id, i]));
			const at = items.map((item, i) => (item === undefined ? -1 : item === null ? -2 : place.get(ids[i])!));
			return { $at: written(at), of: list([...distinct.values()]) } satisfies Places;
		}
	}
	if (lists) return { $lengths: written(real.map((one) => (one as unknown[]).length)), joined: list(real.flat()) } satisfies Lists;
	if (nested && real.every(isObject)) {
		const keys = [...new Set(real.flatMap(Object.keys))].filter((name) => real.some((one) => one[name] !== undefined));
		return { $rows: real.length, keys, columns: keys.map((name) => list(real.map((one) => one[name]))) } satisfies Rows;
	}
	return items.map(toColumns);
}

export function fromColumns(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(fromColumns);
	if (!isObject(value)) return value;
	if ('$rows' in value) {
		const { $rows, keys, columns } = value as Rows;
		const values = columns.map(fromColumns) as unknown[][];
		return Array.from({ length: $rows }, (_, row) => {
			const one: Record<string, unknown> = {};
			keys.forEach((name, i) => values[i][row] !== undefined && (one[name] = values[i][row]));
			return one;
		});
	}
	if ('$at' in value) {
		const values = fromColumns((value as Places).of) as unknown[];
		return read((value as Places).$at).map((place) => (place === -2 ? null : values[place]));
	}
	if ('$lengths' in value) {
		const joined = fromColumns((value as Lists).joined) as unknown[];
		let end = 0;
		return read((value as Lists).$lengths).map((length) => joined.slice(end, (end += length)));
	}
	if ('$keys' in value) {
		const values = fromColumns((value as Pairs).values) as unknown[];
		return new Map((fromColumns((value as Pairs).$keys) as unknown[]).map((one, i) => [one, values[i]]));
	}
	return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, fromColumns(one)]));
}
