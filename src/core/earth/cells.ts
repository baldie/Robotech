/** Protoculture on Earth (#2897): its shape and numbers. Nothing lays or burns any yet. */
import type { Vec3 } from '../math';

export const CELLS = {
	/** What the tank holds, in ticks of its bar (David's example). */
	tank: 10,
	/** ...and has in it as a run starts: about a third. */
	start: 3.5,
	/** What one cell fills. */
	cell: 3,
	/** How long a full tank rides (ms), however hard. */
	rideMs: 120_000,
	/** Cells lying about the town as a run starts, and the most there ever are. */
	out: 5,
	most: 6,
	/** With fewer than that, another turns up this often (ms). */
	everyMs: 40_000,
	/** Never nearer the pilot than this (m)... */
	away: 60,
	/** ...nor another cell than this, where the town has room. */
	apart: 45
} as const;

export type CellTuning = { readonly [K in keyof typeof CELLS]: number };

/** Somewhere in the town a cell may lie. */
export interface CellSpot extends Vec3 {
	/** The house it lies against; null out in the open. */
	readonly building: number | null;
}

/** The run's cells, but for those lying about: `Hand.dropped` has them. */
export interface Cells {
	/** The pilot has one in hand. */
	readonly held: boolean;
	/** Until the next turns up (ms); it waits while there are enough. */
	readonly nextMs: number;
	/** How many the town has laid so far: each one's place in the run's random stream. */
	readonly laid: number;
	/** The run's own seed for them. */
	readonly seed: number;
}
