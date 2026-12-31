/**
 * The ground of the maps that Jambu draws itself: Web Mercator on a world 16,384 units wide, counted
 * from the top left corner of the region, and its land in the same units (scripts/coast.py).
 */
import landFile from './coast.json?url';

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

/** How many units a kilometre is on a map at this latitude. */
export const unitsPerKm = (lat: number) => WORLD / 40075 / Math.cos((lat * Math.PI) / 180);

let shapes: Promise<Path2D> | undefined;

/** All the land. Its edges are the coasts, and lines outside of the region. */
export function land(): Promise<Path2D> {
	shapes ??= fetch(landFile)
		.then((response) => response.json())
		.then((rings: number[][]) => {
			const path = new Path2D();
			for (const ring of rings) {
				let x = 0;
				let y = 0;
				for (let i = 0; i < ring.length; i += 2) {
					x += ring[i] / 4;
					y += ring[i + 1] / 4;
					if (i) path.lineTo(x, y);
					else path.moveTo(x, y);
				}
				path.closePath();
			}
			return path;
		});
	return shapes;
}
