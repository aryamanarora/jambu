/**
 * mapPaint.ts — the land that each language gets on a map, and how it is drawn with the lines between the
 * languages. AreaMap.svelte adds the words, SmallMap.svelte shows no more than this.
 */
import { areasOf, bordersOf, regionsOf, type Area, type Border, type Point, type Region } from './areas';
import { project, unitsPerKm } from './coast';

/** A language and where it is spoken. */
interface Place {
	id: string;
	long: number;
	lat: number;
}
/** An area reaches no further than this from the place of its language. */
const REACH_KM = 260;

/** What was worked out last, by the languages: it stays the same whatever their colours are. */
const known = new Map<string, { areas: Area[]; borders?: Border[] }>();
const KEPT = 60;
function worked(places: Place[]) {
	const key = places.map(({ id }) => id).join();
	let found = known.get(key);
	if (!found) {
		const sites = places.map(({ long, lat }) => {
			const [x, y] = project(long, lat);
			return { x, y, reach: REACH_KM * unitsPerKm(lat) };
		});
		known.set(key, (found = { areas: areasOf(sites) }));
		if (known.size > KEPT) known.delete(known.keys().next().value!);
	}
	return found;
}
export const areasFor = (places: Place[]): Area[] => worked(places).areas;
/** Where two of these areas meet. */
export function bordersFor(places: Place[]): Border[] {
	const found = worked(places);
	return (found.borders ??= bordersOf(found.areas));
}

/** Neighbours for which this is the same are one region. */
export const regionsFor = <Language extends Place>(places: Language[], value: (language: Language) => number): Region[] =>
	regionsOf(areasFor(places), bordersFor(places), places.map(value));

/** A line between two areas: its colour as a variable of app.css and its width in pixels. */
export interface Line {
	from: Point;
	to: Point;
	colour: string;
	width: number;
}
/** The line between two neighbours, or nothing for the thin white one that every area has around it. */
export type LineBetween<Language> = (a: Language, b: Language) => Pick<Line, 'colour' | 'width'> | null;
export function linesFor<Language extends Place>(places: Language[], between: LineBetween<Language>): Line[] {
	const lines = bordersFor(places).flatMap(({ between: [a, b], from, to }) => {
		const line = between(places[a], places[b]);
		return line ? [{ ...line, from, to }] : [];
	});
	return lines.sort((a, b) => a.width - b.width); // the strong ones on top
}

/** The colours by their names in app.css; what is a colour itself stays as it is. */
export function pens(canvas: HTMLCanvasElement): (name: string) => string {
	const style = getComputedStyle(canvas);
	const read = new Map<string, string>();
	return (name) => {
		if (!name.startsWith('--')) return name;
		if (!read.has(name)) read.set(name, style.getPropertyValue(name));
		return read.get(name)!;
	};
}

export function outline({ shape }: Area): Path2D {
	const path = new Path2D();
	shape.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
	path.closePath();
	return path;
}

export interface Land {
	/** all the land, and its rivers, in the units of coast.ts */
	ground: Path2D;
	water?: Path2D;
	areas: { area: Area; fill: string }[];
	lines: Line[];
	/** how many pixels a unit is, to which the pen is set already */
	scale: number;
	/** makes the lines thinner than they are, for a small map */
	thin: number;
	colour: (name: string) => string;
}
export function paintLand(pen: CanvasRenderingContext2D, { ground, water, areas, lines, scale, thin, colour }: Land) {
	if (water) {
		pen.strokeStyle = colour('--river');
		pen.lineWidth = (1.1 * thin) / scale;
		pen.stroke(water);
	}
	pen.save();
	pen.clip(ground);
	const filled = areas.map(({ area, fill }) => ({ path: outline(area), fill }));
	for (const { path, fill } of filled) {
		if (!fill.startsWith('--')) {
			pen.fillStyle = colour('--paper'); // no river shines through
			pen.fill(path);
		}
		pen.fillStyle = colour(fill);
		pen.fill(path);
	}
	pen.strokeStyle = colour('--paper');
	pen.lineWidth = (1.1 * thin) / scale;
	for (const { path } of filled) pen.stroke(path);
	pen.lineCap = 'round';
	for (const { colour: name, width, from, to } of lines) {
		pen.strokeStyle = colour(name);
		pen.lineWidth = (width * thin) / scale;
		pen.beginPath();
		pen.moveTo(...from);
		pen.lineTo(...to);
		pen.stroke();
	}
	pen.lineCap = 'butt';
	pen.restore();
	pen.strokeStyle = colour('--coast');
	pen.lineWidth = 0.9 / scale;
	pen.stroke(ground);
}
