/** Proximity mines on Earth (#2901): their shape and numbers. Nothing lays, plants or sets one off yet. */
import type { Vec3 } from '../math';
import type { SpawnPose } from '../sdf1';

export const MINE = {
	/** Across and high (m), a stand-in's: canon has no such mine. */
	across: 0.3,
	tall: 0.09,
	/** From planted to armed (ms). */
	armMs: 1000,
	/** The pilot sets it down this far ahead of their soles (m), and stays crouched this long (ms): the beacon's. */
	ahead: 0.9,
	crouchMs: 700,
	/**
	 * An Invid's middle this near on plan (m), and no further over or under it
	 * than `level`, sets it off. A Scout can come no nearer a wall than 2.4, so
	 * one in a doorway still feels the Scout at the door.
	 */
	near: 3.4,
	level: 2.5,
	/** The blast is centred this far over it (m). */
	up: 0.3,
	/** To an Invid (a Scout has 6 to lose): `damage` within `full` m of its middle, falling to none at `reach`. */
	damage: 12,
	full: 4,
	reach: 9,
	/** It kills a pilot this near it, or nearer, with nothing solid between (m). */
	pilot: 6,
	/** A car or the Cyclone left standing is hurt this near (m): the Cyclone by one of its three (drive/cyclone). */
	vehicle: 5,
	cyclone: 1,
	/** A blast this near (m) sets another off, this much later (ms): one, then the next. */
	chain: 5,
	chainMs: 150,
	/** A house coming down sets off what lies in it or this near its walls (m), this long after it starts to (ms). */
	fall: 2,
	fallMs: 500
} as const;

export type MineTuning = { readonly [K in keyof typeof MINE]: number };

/** One planted. */
export interface Mine {
	readonly id: number;
	/** Its foot. */
	readonly at: Vec3;
	readonly yaw: number;
	/** The run's clock (ms) as it was planted. */
	readonly setAt: number;
	/** A blast or a falling house has set it going: it goes off at this clock (ms). */
	readonly goesAt?: number;
}

/** The run's mines, but for those lying unset: `Hand.dropped` has them. */
export interface Mines {
	/** The pilot has one in hand. */
	readonly held: boolean;
	/** The Use went down to plant it, and has not been let go: its hold is running (core/hold `mine`). */
	readonly pressed?: true;
	/** Every one planted and not gone off yet. */
	readonly set: readonly Mine[];
	/** The next one's id. */
	readonly next: number;
}

export const mineSpots: (spawn: SpawnPose) => Vec3[] = () => [];
