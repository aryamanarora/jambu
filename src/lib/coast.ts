/**
 * The ground of the maps that Jambu draws itself: Web Mercator on a world 16,384 units wide, counted
 * from the top left corner of South Asia, and the coast in the same units (scripts/coast.py).
 */
import coastFile from './coast.json?url';

const WORLD = 16384;
const LEFT = 10149;
const TOP = 6113;
/** lowest point of the region, for clipping */
export const REGION_HEIGHT = 1897;

export function project(long: number, lat: number): [x: number, y: number] {
	const y = (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
	return [((long + 180) / 360) * WORLD - LEFT, y * WORLD - TOP];
}

let coast: Promise<Path2D> | undefined;

export function coastline(): Promise<Path2D> {
	coast ??= fetch(coastFile)
		.then((response) => response.json())
		.then((lines: number[][]) => {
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
			}
			return path;
		});
	return coast;
}
