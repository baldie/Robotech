/**
 * Proximity mines on Earth (#2901; the design is #2746): put one down on foot,
 * get out of the way, and let an Invid walk onto it.
 *
 * David: "we've got proximity mines, we've got decoys, we've got collection of
 * protoculture, and bringing them back on foot."
 *
 * A mine is something the pilot holds (core/hand): one at a time, planted with
 * the targeting beacon's short hold of the Use, or put down with the drop press,
 * unset and harmless. Planted, it takes a moment to arm. Then an Invid that comes
 * near with nothing solid between sets it off, and so does a Shock Trooper's ridge
 * running over it (#3425), a blast or a house
 * coming down beside it, armed or not. Neither the pilot nor the Cyclone does,
 * though the blast spares neither.
 *
 * The blast is a step event (`RunStep.mines`), and the street, the buildings and
 * the glass take it as a missile's. The Invid know nothing of mines (Decision
 * 0021): they walk where they were going. What it does to a run is ./mineStep's.
 *
 * Engine-free, nothing random. Every number is Scout's pick or the builder's
 * guess (taste:pacing), not yet seen by David.
 */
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
	 * one a step inside a doorway still feels the Scout at the door.
	 */
	near: 4,
	level: 2.5,
	/** A Shock Trooper's ridge (#3425) running this near one on the ground sets it off (m). */
	under: 2.2,
	/** The blast is centred this far over it (m). */
	up: 0.3,
	/** To an Invid (a Scout has 6 to lose): `damage` within `full` m of its middle, falling to none at `reach`. */
	damage: 12,
	full: 4.5,
	reach: 9,
	/** It kills a pilot this near it, or nearer, with nothing solid between (m). */
	pilot: 6,
	/** A car or the Cyclone left standing is hurt this near (m): the Cyclone by one of its three, as by any blast (drive/fire). */
	vehicle: 5,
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
	/** Dropped off the Cyclone (#4017, ./mineSaddle): nobody kneels over it. */
	readonly rode?: true;
	/** A blast or a falling house has set it going: it goes off at this clock (ms). */
	readonly goesAt?: number;
}

/** The run's mines, but for those lying unset: `Hand.dropped` has them. */
export interface Mines {
	/** The pilot has one in hand. */
	readonly held: boolean;
	/** The Use went down to plant it, and has not been let go: its hold is running (core/hold `mine`). */
	readonly pressed?: true;
	/** ...or in the Cyclone's saddle, to drop it behind (#4017, ./mineSaddle). */
	readonly saddle?: true;
	/** Every one planted and not gone off yet. */
	readonly set: readonly Mine[];
	/** The next one's id. */
	readonly next: number;
}

export const NO_MINES: Mines = { held: false, set: [], next: 0 };

export const mineArmed = (m: Mine, clock: number, t: MineTuning = MINE): boolean =>
	clock - m.setAt >= t.armMs;

/** Where its blast is centred. */
export const mineBlast = (m: Mine, t: MineTuning = MINE): Vec3 => ({ ...m.at, y: m.at.y + t.up });

/** Whether an Invid with its feet at `feet` is close enough to set `m` off, walls aside. */
export const mineFeels = (m: Mine, feet: Vec3, t: MineTuning = MINE): boolean =>
	Math.hypot(feet.x - m.at.x, feet.z - m.at.z) <= t.near && Math.abs(feet.y - m.at.y) <= t.level;

/** What a blast `d` m off does to an Invid, in the open. */
export const mineDamage = (d: number, t: MineTuning = MINE): number =>
	t.damage * Math.min(1, Math.max(0, (t.reach - d) / (t.reach - t.full)));

/** The one in hand planted at `at`; `rode`, off the back of the Cyclone. */
export function plantMine(m: Mines, at: Vec3, yaw: number, clock: number, rode = false): Mines {
	if (!m.held) return m;
	const mine: Mine = { id: m.next, at, yaw, setAt: clock, ...(rode ? { rode } : {}) };
	return { held: false, set: [...m.set, mine], next: m.next + 1 };
}

/** `m` with those `struck` picks going off at `goesAt`, or when they already were if that is sooner. */
export function setGoing(m: Mines, struck: (mine: Mine) => boolean, goesAt: number): Mines {
	let any = false;
	const set = m.set.map((mine) => {
		if ((mine.goesAt ?? Infinity) <= goesAt || !struck(mine)) return mine;
		any = true;
		return { ...mine, goesAt };
	});
	return any ? { ...m, set } : m;
}

/** From where the pilot starts (m): this far ahead and to their left, the Cyclone being to the right. */
const START_SPOTS = [
	{ ahead: 3.2, left: 1.9 },
	{ ahead: 4, left: 2.3 }
] as const;

/** `?shotmines=on` (#2903, capture and test only; `sim`): two lie at the start, as they did before the trucks sold them. */
export const pickShotMines = (search: string): boolean =>
	new URLSearchParams(search).get('shotmines') === 'on';

/** Where those two lie: in the pilot's view from `spawn`. */
export function mineSpots(spawn: SpawnPose): Vec3[] {
	const { x, y, z } = spawn.position;
	const { y: s, w: c } = spawn.orientation;
	const heading = 2 * Math.atan2(s, c);
	return START_SPOTS.map(({ ahead, left }) => ({
		x: x + Math.sin(heading) * ahead - Math.cos(heading) * left,
		y,
		z: z + Math.cos(heading) * ahead + Math.sin(heading) * left
	}));
}
