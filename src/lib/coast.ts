/**
 * The ground of the maps that Jambu draws itself: Web Mercator on a world 16,384 units wide, counted
 * from the top left corner of the region, and its land and rivers in the same units (scripts/coast.py).
 */
import landFile from './coast.json?url';
import riversFile from './rivers.json?url';

const WORLD = 16384;
const LEFT = 10149;
const TOP = 6113;
/** The region reaches from Arabia to Hong Kong, and from the Aral Sea to the south of Ceylon: a wide
 *  window that shows all of South Asia from north to south shows this much beside it. */
export const REGION = { width: 3260, height: 1897 };

export function project(long: number, lat: number): [x: number, y: number] {
	const y = (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
	return [((long + 180) / 360) * WORLD - LEFT, y * WORLD - TOP];
}

/** West, east, south and north. */
export type Bounds = [west: number, east: number, south: number, north: number];
export const corners = ([west, east, south, north]: Bounds): [left: number, top: number, right: number, bottom: number] => [
	...project(west, north),
	...project(east, south)
];

/** How many units a kilometre is on a map at this latitude. */
export const unitsPerKm = (lat: number) => WORLD / 40075 / Math.cos((lat * Math.PI) / 180);

/** The lines of such a file, each of them the steps from one point to the next. */
async function fetchLines(file: string, closed: boolean): Promise<Path2D> {
	const lines: number[][] = await (await fetch(file)).json();
	const path = new Path2D();
	for (const line of lines) {
		let x = 0;
		let y = 0;
		for (let i = 0; i < line.length; i += 2) {
			x += line[i] / 4;
			y += line[i + 1] / 4;
			if (i) path.lineTo(x, y);
			else path.moveTo(x, y);
		}
		if (closed) path.closePath();
	}
	return path;
}

let shapes: Promise<Path2D> | undefined;
let streams: Promise<Path2D> | undefined;

/** All the land. Its edges are the coasts, and lines outside of the region. */
export const land = (): Promise<Path2D> => (shapes ??= fetchLines(landFile, true));
/** The larger rivers of South Asia, which show the way where no coast is near. */
export const rivers = (): Promise<Path2D> => (streams ??= fetchLines(riversFile, false));
