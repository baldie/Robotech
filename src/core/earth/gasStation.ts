/**
 * A gas station of the Earth town that still stands whole (#4019), for a town
 * whose pumps blow. David, 2026-12-31: "the gas station shouldn't already look
 * broken though, otherwise its not clear to the player that it an still be
 * destroyed". The wreck (./ruinPlans `ruin-gas`, David's model) stays what the
 * town has without the switch.
 *
 * On the wreck's own ground, in its frame (front +z, ground y = 0, x as in the
 * pack's file), so it takes the same lot, its shop is where the Invid's ground
 * has it shut, and nothing else in the town moves. What is drawn
 * (render/city/gasStationView) and what is solid are these same boxes, but for
 * the trim.
 *
 * Engine-free, plain data. Its shape and colours are guesses (taste:materials,
 * silhouettes), not yet seen by David.
 */
import type { PrefabBox } from '../city/prefabs';

export type StationPaint =
	'concrete' | 'wall' | 'white' | 'red' | 'steel' | 'glass' | 'lamp' | 'yellow' | 'wood';

export interface StationBox extends PrefabBox {
	readonly paint: StationPaint;
	/** Drawn, and met by nothing: trim within a hand of what is solid. */
	readonly trim?: true;
}

const box = (
	paint: StationPaint,
	x0: number,
	x1: number,
	z0: number,
	z1: number,
	y0: number,
	y1: number
): StationBox => ({ paint, x0, x1, z0, z1, y0, y1 });
const trim = (...args: Parameters<typeof box>): StationBox => ({ ...box(...args), trim: true });

/** Where its two pumps stand: the middle of each island (./scrapLeft puts them there). */
export const PUMP_SPOTS = { x: 2.6, z: 0 } as const;

/** The sign's word, a stroke a run of cells: `[column, columns, row from the top]`. */
const WORD: readonly (readonly [at: number, wide: number, row: number])[] = [
	// G
	...([
		[0, 4, 0],
		[0, 1, 1],
		[0, 1, 2],
		[2, 2, 2],
		[0, 1, 3],
		[3, 1, 3],
		[0, 4, 4]
	] as const),
	// A
	...([
		[5, 4, 0],
		[5, 1, 1],
		[8, 1, 1],
		[5, 4, 2],
		[5, 1, 3],
		[8, 1, 3],
		[5, 1, 4],
		[8, 1, 4]
	] as const),
	// S
	...([
		[10, 4, 0],
		[10, 1, 1],
		[10, 4, 2],
		[13, 1, 3],
		[10, 4, 4]
	] as const)
];
const CELL = { wide: 0.13, tall: 0.24, top: 6.35, middle: 8.45, count: 14 } as const;

/** The word on the front of the sign, and on its back, each read from its own side. */
function word(): StationBox[] {
	return [1, -1].flatMap((side) =>
		WORD.map(([at, wide, row]) => {
			const from = (at - CELL.count / 2) * CELL.wide * side;
			const to = (at + wide - CELL.count / 2) * CELL.wide * side;
			const [x0, x1] = [Math.min(from, to), Math.max(from, to)].map((v) => CELL.middle + v);
			const top = CELL.top - row * CELL.tall;
			const [z0, z1] = side > 0 ? [3.85, 3.92] : [3.41, 3.48];
			return trim('white', x0!, x1!, z0, z1, top - CELL.tall, top);
		})
	);
}

/** Every box of it. The first solid one stands on the ground, and the last is a roof, as every building's. */
export const STATION_BOXES: readonly StationBox[] = [
	// The shop's floor.
	box('concrete', -3.22, 3.22, -10.22, -5.78, 0, 0.1),
	// Two pump islands, a bollard at each end.
	...[-2.6, 2.6].flatMap((x) => [
		box('concrete', x - 0.6, x + 0.6, -2.4, 2.4, 0, 0.18),
		...[-2.1, 2.1].map((z) => box('yellow', x - 0.08, x + 0.08, z - 0.08, z + 0.08, 0.18, 1))
	]),
	// The canopy, level on four pillars, a red band round it and lamps under it.
	...[-4.4, 4.4].flatMap((x) =>
		[-2.2, 2.2].map((z) => box('white', x - 0.2, x + 0.2, z - 0.2, z + 0.2, 0, 4.5))
	),
	box('white', -6.7, 6.35, -4.05, 4, 4.5, 5.3),
	trim('red', -6.76, 6.41, -4.11, 4.06, 4.72, 5.08),
	...[-2.6, 2.6].map((x) => trim('lamp', x - 0.35, x + 0.35, -2.6, 2.6, 4.45, 4.6)),
	// The tall sign by the road.
	box('steel', 7.6, 7.9, 3.5, 3.8, 0, 4),
	box('steel', 9, 9.3, 3.5, 3.8, 0, 4),
	box('red', 7.4, 9.5, 3.45, 3.88, 3.9, 6.6),
	trim('white', 7.52, 9.38, 3.41, 3.92, 4.1, 4.85),
	...word(),
	// The shop's front: its door open at the left, a wide window beside it.
	box('wall', -3.5, -3.22, -5.78, -5.5, 0, 3.16),
	box('wall', -3.22, -1.4, -5.78, -5.5, 2.6, 3.16),
	box('wall', -1.4, -1.1, -5.78, -5.5, 0, 3.16),
	box('wall', -1.1, 3.1, -5.78, -5.5, 0, 0.6),
	box('glass', -1.1, 3.1, -5.7, -5.58, 0.6, 2.6),
	box('wall', -1.1, 3.1, -5.78, -5.5, 2.6, 3.16),
	box('wall', 3.1, 3.5, -5.78, -5.5, 0, 3.16),
	// Its back.
	box('wall', -3.5, 3.5, -10.5, -10.22, 0, 3.16),
	// Its left side, a window in it.
	box('wall', -3.5, -3.22, -10.22, -9.4, 0, 3.16),
	box('wall', -3.5, -3.22, -9.4, -6.6, 0, 1),
	box('glass', -3.42, -3.3, -9.4, -6.6, 1, 2.45),
	box('wall', -3.5, -3.22, -9.4, -6.6, 2.45, 3.16),
	box('wall', -3.5, -3.22, -6.6, -5.78, 0, 3.16),
	// Its right side, the way out to the yard open at the back.
	box('wall', 3.22, 3.5, -10.22, -8.25, 2.6, 3.16),
	box('wall', 3.22, 3.5, -8.25, -5.78, 0, 3.16),
	// The counter, and a cabinet in the corner.
	box('wood', 0.9, 2.4, -7.5, -6.9, 0.1, 1.05),
	box('white', 2.5, 3.12, -6.6, -5.9, 0.1, 2),
	// Its roof, with the canopy's red round the edge.
	trim('red', -3.7, 3.7, -10.64, -5.34, 3.24, 3.42),
	box('white', -3.64, 3.64, -10.58, -5.4, 3.16, 3.5)
];

/** What of it is solid, as a pre-built building's parts (core/city/prefabs). */
export const stationParts = (): PrefabBox[] =>
	STATION_BOXES.filter((b) => !b.trim).map(({ x0, x1, z0, z1, y0, y1 }) => ({
		x0,
		x1,
		z0,
		z1,
		y0,
		y1
	}));
