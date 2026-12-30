/** Mission text in the yard on Earth (#3830): typed stub. */
import type { Vec3 } from '../math';
import type { LineId, LineUp } from './lines';

/** Every number is Scout's pick (#3830), there to change by playing. */
export const YARD_NUDGE = {
	/** The yard is the player's this long before the first line. */
	firstMs: 2000,
	/** Each line stays up this long. */
	holdMs: 5000,
	/** Still not done this long after it went, and it comes back. */
	againMs: 30_000,
	/** Fuel in the tank and nobody on it for this long, and they are told to get on. */
	boardMs: 10_000
};

/** The mission text on a run in the yard (`Run.nudge`). */
export interface YardNudge {
	readonly line: LineUp | null;
	readonly told: readonly LineId[];
	/** Where the Cyclone stands, while it is marked. */
	readonly bike: Vec3 | null;
	readonly way: null;
}
