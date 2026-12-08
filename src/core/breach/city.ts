import { shipLength } from '../sdf1';
import { seeded } from './random';

/**
 * The city inside the wound (#195): a diorama the player only ever sees
 * through the hole. In the breach's frame (tear.ts): `u` across, height from
 * the hole's centre, `d` depth into the ship. The hold is not measured from
 * the model: the hole is all that shows of it, so it only has to be big
 * enough that its walls never crowd the view. It scales with the ship.
 */
export const HOLD = {
	/** The street level, below the hole's centre. */
	floor: -shipLength(52),
	ceiling: shipLength(84),
	halfWidth: shipLength(280),
	/** Where the painted city backdrop stands. */
	back: shipLength(480)
} as const;

export interface Building {
	/** Footprint centre across the hold, and its depth into it. */
	readonly u: number;
	readonly d: number;
	readonly width: number;
	readonly depth: number;
	/** Where it stands (always the floor) and its full height above that. */
	readonly base: number;
	readonly height: number;
	/** The top part of the height is a narrower setback; 0 for a plain block. */
	readonly setback: number;
}

const COUNT = 30;
const STREET = 24;
const SEED = 1952;

/**
 * About thirty low-poly towers for parallax against the backdrop. Seeded, so it
 * is the same city every run. The ones right behind the hole stay low: the
 * view opens over their roofs onto the city, not onto a wall.
 */
export function cityLayout(): Building[] {
	const rnd = seeded(SEED);
	const towers: Building[] = [];
	for (let attempt = 0; attempt < 4000 && towers.length < COUNT; attempt++) {
		const d = 120 + 1780 * rnd() ** 0.8;
		// The view through the hole widens with depth; so does the city.
		const spread = Math.min(HOLD.halfWidth - 200, 180 + d * 0.5);
		const u = (rnd() * 2 - 1) * spread;
		const width = 50 + 90 * rnd();
		const depth = 50 + 90 * rnd();
		let height = 90 + 430 * rnd() ** 1.4;
		if (Math.abs(u) < 250 && d < 600) height = Math.min(height, -HOLD.floor - 60);
		height = Math.min(height, HOLD.ceiling - HOLD.floor - 80);
		const candidate: Building = {
			u,
			d,
			width,
			depth,
			base: HOLD.floor,
			height,
			setback: rnd() < 0.4 ? 0.2 + 0.25 * rnd() : 0
		};
		const clear = towers.every(
			(t) =>
				Math.abs(t.u - u) >= (t.width + width) / 2 + STREET ||
				Math.abs(t.d - d) >= (t.depth + depth) / 2 + STREET
		);
		if (clear) towers.push(candidate);
	}
	return towers.sort((a, b) => a.d - b.d);
}
