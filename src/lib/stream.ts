/**
 * stream.ts — the bands in the figure of how a meaning changed. Every row of a list has one, as wide
 * as its number of languages, and they run together at the meaning of the page. All rows are equally
 * high, so that the figure can be worked out on the server, without measuring anything.
 */
export interface Band {
	path: string;
	width: number;
}

const GAP = 1.2;
const LEAST = 1.2;
const total = (widths: number[]) => widths.reduce((sum, width) => sum + width + GAP, -GAP);

/** Widths in proportion to the numbers of both lists. The largest number has the width `widest`, or
 *  less, so that neither list takes more than `room`. */
export function bandWidths(lists: number[][], widest: number, room: number): number[][] {
	const largest = Math.max(1, ...lists.flat());
	const at = (scale: number) => lists.map((list) => list.map((n) => Math.max(LEAST, n * scale)));
	let scale = Math.min(2.2, widest / largest);
	while (scale > 0.01 && at(scale).some((widths) => total(widths) > room)) scale *= 0.95;
	return at(scale);
}

/** Bands from rows on the left to the meaning on the right, or, with `away`, from the meaning on the
 *  left to rows on the right. `rows` are the heights at which the rows stand. */
export function bandsAcross(widths: number[], rows: number[], middle: number, length: number, away: boolean): Band[] {
	const [row, meaning] = away ? [length, 0] : [0, length];
	const half = length / 2;
	let y = middle - total(widths) / 2;
	return widths.map((width, i) => {
		const at = y + width / 2;
		y += width + GAP;
		return { width, path: `M${row} ${rows[i]}C${half} ${rows[i]} ${half} ${round(at)} ${meaning} ${round(at)}` };
	});
}

/** The same on a phone, where the meaning stands below or above the rows: the bands come out of the
 *  rows to the left, and run down beside them. */
export function bandsDown(widths: number[], rows: number[], meaning: number, length: number, away: boolean): Band[] {
	let x = away ? total(widths) : 0;
	return widths.map((width, i) => {
		const at = round(away ? x - width / 2 : x + width / 2);
		x += (away ? -1 : 1) * (width + GAP);
		const bend = Math.max(0, Math.min(14, Math.abs(rows[i] - meaning) - 1));
		const turn = rows[i] + (away ? -bend : bend);
		return { width, path: `M${length} ${rows[i]}H${round(at + bend)}Q${at} ${rows[i]} ${at} ${turn}V${meaning}` };
	});
}

/** How much of the meaning's side the bands take. */
export const bandsTotal = (widths: number[]): number => round(total(widths));

const round = (n: number) => Math.round(n * 10) / 10;
