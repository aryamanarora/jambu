/**
 * areas.ts — the land that each language gets on a map, and where its word stands.
 *
 * An area is all that is nearer to the place of one language than to any other, up to a certain
 * distance. Nobody knows such borders exactly; this shows at a glance which word is used where. Only
 * geometry, so that tests can run it: AreaMap.svelte draws the result.
 */

export type Point = [x: number, y: number];
export type Box = [left: number, top: number, right: number, bottom: number];

export interface Site {
	x: number;
	y: number;
	/** how far the area reaches at most */
	reach: number;
}
export interface Area extends Site {
	/** bulges outwards everywhere */
	shape: Point[];
	middle: Point;
}

/** An area starts as a circle with so many corners. */
const CORNERS = 48;

export function areasOf(sites: Site[]): Area[] {
	const places = moveApart(sites);
	return places.map((site) => {
		const { x, y, reach } = site;
		let shape = Array.from({ length: CORNERS }, (_, i): Point => {
			const angle = (2 * Math.PI * i) / CORNERS;
			return [x + reach * Math.cos(angle), y + reach * Math.sin(angle)];
		});
		const others = places
			.filter((other) => other !== site)
			.map((other) => ({ other, distance: Math.hypot(other.x - x, other.y - y) }))
			.filter(({ distance }) => distance < 2 * reach)
			.sort((a, b) => a.distance - b.distance);
		let widest = reach;
		for (const { other, distance } of others) {
			if (distance / 2 >= widest) break; // from here on, everybody is too far away to take anything
			const left = nearerHalf(shape, site, other, distance);
			if (left.length === shape.length && left.every((point, i) => point === shape[i])) continue;
			shape = left;
			widest = Math.max(...shape.map((point) => Math.hypot(point[0] - x, point[1] - y)));
		}
		return { ...site, shape, middle: middleOf(shape) };
	});
}

export interface Border {
	/** the places of the two areas in the list */
	between: [a: number, b: number];
	from: Point;
	to: Point;
}
/** The lines where two areas meet: every point of them is as near to one place as to the other. */
export function bordersOf(areas: Area[]): Border[] {
	return areas.flatMap((area, a) =>
		area.shape.flatMap((to, i): Border[] => {
			const from = area.shape.at(i - 1)!;
			const [x, y] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
			const away = Math.hypot(x - area.x, y - area.y);
			const b = areas.findIndex((other, b) => b > a && Math.abs(Math.hypot(x - other.x, y - other.y) - away) < 1e-6);
			return b < 0 ? [] : [{ between: [a, b], from, to }];
		})
	);
}

/** The smallest box with all of these areas in it. */
export function boxAround(areas: Area[]): Box {
	const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
	for (const { shape } of areas)
		for (const [x, y] of shape) {
			box[0] = Math.min(box[0], x);
			box[1] = Math.min(box[1], y);
			box[2] = Math.max(box[2], x);
			box[3] = Math.max(box[3], y);
		}
	return box;
}

/** The part of a map that these areas need, but never less than a good part of all that it can show;
 *  nothing, if they need nearly the whole. A few that lie far from all the others do not count. */
export function partWith(areas: Area[], all: Box, limits: { width: number; height: number }): Box | null {
	if (!areas.length) return null;
	const [least, most] = [0.26, 0.75];
	const side = (axis: 0 | 1): [number, number] => {
		const values = areas.map(({ shape }) => shape.map((point) => point[axis]));
		const aside = areas.length > 12 ? Math.min(2, Math.floor(areas.length * 0.02)) : 0;
		const lows = values.map((value) => Math.min(...value)).sort((a, b) => a - b);
		const highs = values.map((value) => Math.max(...value)).sort((a, b) => b - a);
		let [from, to] = [lows[aside] - 8, highs[aside] + 8];
		const missing = (all[axis + 2] - all[axis]) * least - (to - from);
		if (missing > 0) [from, to] = [from - missing / 2, to + missing / 2];
		return [Math.max(0, from), Math.min(axis ? limits.height : limits.width, to)];
	};
	const [[x1, x2], [y1, y2]] = [side(0), side(1)];
	return x2 - x1 > (all[2] - all[0]) * most || y2 - y1 > (all[3] - all[1]) * most ? null : [x1, y1, x2, y2];
}

export interface Region {
	/** what all its areas have */
	value: number;
	/** their places in the list */
	areas: number[];
	/** where there is room for a word about it, away from its edges */
	middle: Point;
}
/** Neighbours that have the same are one region; the largest regions come first. */
export function regionsOf(areas: Area[], borders: Border[], values: number[]): Region[] {
	const leads = [...areas.keys()];
	const find = (i: number): number => (leads[i] === i ? i : (leads[i] = find(leads[i])));
	const edges: { a: number; b: number; line: Border }[] = [];
	for (const line of borders) {
		const [a, b] = line.between;
		if (values[a] === values[b]) leads[find(a)] = find(b);
		else edges.push({ a, b, line });
	}
	const regions = new Map<number, number[]>();
	for (const i of areas.keys()) (regions.get(find(i)) ?? regions.set(find(i), []).get(find(i))!).push(i);
	return [...regions]
		.map(([lead, own]): Region => {
			const [x, y] = [0, 1].map((axis) => own.reduce((sum, i) => sum + areas[i].middle[axis], 0) / own.length);
			const around = edges.filter(({ a, b }) => find(a) === lead || find(b) === lead).map(({ line }) => line);
			const room = ([px, py]: Point) => {
				const free = Math.min(ROOMY, ...around.map(({ from, to }) => distanceTo([px, py], from, to)));
				return free - 0.3 * Math.hypot(px - x, py - y);
			};
			const middles = own.map((i) => areas[i].middle).sort((a, b) => room(b) - room(a));
			return { value: values[own[0]], areas: own, middle: middles[0] };
		})
		.sort((a, b) => b.areas.length - a.areas.length);
}
/** This far from the edge there is room for any word. */
const ROOMY = 60;
function distanceTo([x, y]: Point, from: Point, to: Point): number {
	const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
	const along = Math.max(0, Math.min(1, ((x - from[0]) * dx + (y - from[1]) * dy) / (dx * dx + dy * dy || 1)));
	return Math.hypot(x - from[0] - along * dx, y - from[1] - along * dy);
}

/** Languages recorded at the very same place share it: they are set a little apart, along a spiral. */
function moveApart(sites: Site[]): Site[] {
	const seen = new Map<string, number>();
	return sites.map((site) => {
		const key = `${Math.round(site.x)} ${Math.round(site.y)}`;
		const before = seen.get(key) ?? 0;
		seen.set(key, before + 1);
		const [distance, angle] = [3 * Math.sqrt(before), 2.4 * before];
		return { ...site, x: site.x + distance * Math.cos(angle), y: site.y + distance * Math.sin(angle) };
	});
}

/** What a shape has on this side of the line halfway to another place. */
function nearerHalf(shape: Point[], from: Site, to: Site, distance: number): Point[] {
	const [ux, uy] = [(to.x - from.x) / distance, (to.y - from.y) / distance];
	const beyond = ([x, y]: Point) => (x - from.x) * ux + (y - from.y) * uy - distance / 2;
	const kept: Point[] = [];
	shape.forEach((point, i) => {
		const last = shape.at(i - 1)!;
		const [before, now] = [beyond(last), beyond(point)];
		if (before > 0 !== now > 0) {
			const t = before / (before - now);
			kept.push([last[0] + t * (point[0] - last[0]), last[1] + t * (point[1] - last[1])]);
		}
		if (now <= 0) kept.push(point);
	});
	return kept;
}

function middleOf(shape: Point[]): Point {
	let [area, x, y] = [0, 0, 0];
	shape.forEach((point, i) => {
		const last = shape.at(i - 1)!;
		const part = last[0] * point[1] - point[0] * last[1];
		area += part;
		x += (last[0] + point[0]) * part;
		y += (last[1] + point[1]) * part;
	});
	return [x / (3 * area), y / (3 * area)];
}

/** Is all of this box inside the shape? */
export function holds(shape: Point[], [left, top, right, bottom]: Box): boolean {
	const corners: Point[] = [[left, top], [right, top], [right, bottom], [left, bottom]]; // prettier-ignore
	return corners.every(([x, y]) => {
		let side = 0;
		return shape.every((point, i) => {
			const last = shape.at(i - 1)!;
			const turn = (point[0] - last[0]) * (y - last[1]) - (point[1] - last[1]) * (x - last[0]);
			if (Math.abs(turn) < 1e-9) return true;
			side ||= Math.sign(turn);
			return Math.sign(turn) === side;
		});
	});
}

/** Whose words get a place first: those with many words, and those far from the ones already chosen. */
export function spreadOut(places: { x: number; y: number; words: number }[]): number[] {
	const gap = places.map(() => 400);
	const order: number[] = [];
	const left = new Set(places.keys());
	while (left.size) {
		let [best, most] = [-1, -1];
		for (const i of left) {
			const value = gap[i] * (0.35 + Math.log10(5 + places[i].words) / 4);
			if (value > most) [best, most] = [i, value];
		}
		order.push(best);
		left.delete(best);
		for (const i of left) gap[i] = Math.min(gap[i], Math.hypot(places[i].x - places[best].x, places[i].y - places[best].y));
	}
	return order;
}

// ---- words ----------------------------------------------------------------

export interface Label {
	/** the dot, on the screen */
	x: number;
	y: number;
	text: string;
	/** height of the letters in pixels */
	size: number;
	/** gives way to all the others */
	quiet?: boolean;
	/** takes its place before all the others, on their dots if need be */
	first?: boolean;
	area?: { shape: Point[]; middle: Point };
}
export interface PlacedLabel<T extends Label> {
	label: T;
	/** where the text starts, and the middle of its height */
	x: number;
	y: number;
	size: number;
	box: Box;
	/** it stands inside its area and needs no dot */
	inside: boolean;
	/** it stands so far from its dot that a line has to lead there */
	line?: [x1: number, y1: number, x2: number, y2: number];
}

export interface Room {
	width: number;
	height: number;
	/** what else is on the map */
	taken: Box[];
	/** radius of a dot */
	dot: number;
	measure: (text: string, size: number) => number;
}

/** Below this width there is no room for words that stand away from their dot. */
export const NARROW = 600;

/** Finds a place for as many words as there is room for, in the given order. */
export function placeLabels<T extends Label>(labels: T[], room: Room): PlacedLabel<T>[] {
	const { width, height, dot, measure } = room;
	const small = width < NARROW;
	const taken = new Boxes();
	room.taken.forEach((box) => taken.add(box));
	const placed = new Map<T, PlacedLabel<T>>();
	const queue = [...labels.filter((label) => !label.quiet), ...labels.filter((label) => label.quiet)];

	const put = (label: T, x: number, y: number, size: number, wide: number, inside = false): boolean => {
		const box: Box = [x - 1.5, y - size / 2, x + wide + 1.5, y + size / 2];
		if (box[0] < 1 || box[1] < 1 || box[2] > width - 1 || box[3] > height - 1 || taken.hit(box)) return false;
		if (inside) {
			const [edge, slack] = [small ? 0 : 1.5, size * 0.12];
			if (!holds(label.area!.shape, [box[0] - edge, box[1] + slack, box[2] + edge, box[3] - slack])) return false;
		}
		taken.add(box);
		placed.set(label, { label, x, y, size, box, inside });
		return true;
	};

	const putInside = (label: T) => {
		if (!label.area) return false;
		const size = label.size * (label.quiet ? 0.92 : 1);
		const wide = measure(label.text, size);
		const [mx, my] = label.area.middle;
		return [0, 0.35, 0.7, 1].some((step) =>
			put(label, label.x + (mx - label.x) * step - wide / 2, label.y + (my - label.y) * step, size, wide, true)
		);
	};
	const putBeside = (label: T) => {
		const { x, y, text } = label;
		const size = label.quiet ? Math.min(label.size, 12.5) : label.size;
		const wide = measure(text, size);
		const [gap, up] = [dot + 2.5, size * 0.84];
		const beside: Point[] = [
			[x + gap, y], [x - gap - wide, y], [x + 1, y - up], [x + 1, y + up], [x - wide - 1, y - up],
			[x - wide - 1, y + up], [x - wide / 2, y - size * 0.95], [x - wide / 2, y + size * 0.95]
		]; // prettier-ignore
		return beside.some((point) => put(label, ...point, size, wide));
	};

	for (const label of queue) if (label.first) void (putInside(label) || putBeside(label));
	for (const label of queue) if (!placed.has(label)) putInside(label);
	for (const label of labels)
		if (!placed.has(label)) taken.add([label.x - dot, label.y - dot, label.x + dot, label.y + dot]);
	for (const label of queue) if (!placed.has(label)) putBeside(label);

	if (!small)
		for (const label of queue) {
			if (placed.has(label) || label.quiet) continue;
			const { x, y, text } = label;
			const size = Math.max(12.5, label.size - 2);
			const wide = measure(text, size);
			for (let i = 0; i < 48 && !placed.has(label); i++) {
				const away = [14, 21, 29][Math.floor(i / 16)];
				const turn = i % 16; // to the right first, then further and further up and down
				const angle = ((turn % 2 ? -1 : 1) * Math.ceil(turn / 2) * Math.PI) / 8;
				const [endX, endY] = [x + away * Math.cos(angle), y + away * 0.86 * Math.sin(angle)];
				const start = Math.cos(angle) > 0.35 ? endX : Math.cos(angle) < -0.35 ? endX - wide : endX - wide / 2;
				if (!put(label, start, endY, size, wide)) continue;
				const item = placed.get(label)!;
				const [left, top, right, bottom] = item.box;
				item.line = [x, y, Math.max(left, Math.min(x, right)), Math.max(top + 2, Math.min(y, bottom - 2))];
			}
		}
	return [...placed.values()];
}

/** Boxes on a grid, so that each one is only compared with those close to it. */
class Boxes {
	private readonly cells = new Map<number, Box[]>();

	private *near([left, top, right, bottom]: Box): Generator<number> {
		const cell = (value: number) => Math.floor(value / 24);
		for (let i = cell(left); i <= cell(right); i++) for (let j = cell(top); j <= cell(bottom); j++) yield i * 10000 + j;
	}
	add(box: Box) {
		for (const key of this.near(box)) {
			const cell = this.cells.get(key);
			if (cell) cell.push(box);
			else this.cells.set(key, [box]);
		}
	}
	hit(box: Box): boolean {
		for (const key of this.near(box))
			if (this.cells.get(key)?.some((b) => box[2] >= b[0] && box[0] <= b[2] && box[3] >= b[1] && box[1] <= b[3])) return true;
		return false;
	}
}
