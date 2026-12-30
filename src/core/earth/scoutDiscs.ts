/**
 * An Invid Scout's discs (#3895): small pink ones (./invidDiscs) from the two upper
 * notches on its shell, at somebody it can see and has no way to get its claws to: behind
 * a window, say. The ball grows first, as with every armed Invid.
 *
 * By Decision 0021 this is a thing it can do and no trick: `stepScout` tells it whether
 * its quarry is in its sight and out of its reach, and the moment either stops being so
 * nothing more is let go. Where the discs go from there is ./trooperStep's `flying`: glass
 * breaks and a wall stops them. Everything here is on the Scout's own record.
 *
 * Every number is a guess (taste: pacing), not yet seen by David.
 */
import { sightLine } from '../guide/alert';
import type { RoamWorld } from '../guide/roam';
import type { Vec3 } from '../math';
import { discGun, DISCS, stepDiscGun, type DiscGun } from './invidDiscs';
import type { Scout } from './scout';

export const SCOUT_DISCS = {
	/** The notches, m: this far either side of its middle, this far up, and this far ahead (behind). */
	notch: { side: 0.665, up: 2.55, ahead: -0.36 },
	/** It fires at this far over its quarry's soles (m)... */
	at: 1.1,
	/** ...no further off than this (m), and faced this near to it (radians). */
	far: 30,
	arc: 0.25,
	/** From one burst to the next, and from one called off, ms. */
	restMs: 2600,
	offMs: 500,
	/**
	 * Of an unarmoured pilot's health, each: all of a burst together is a twelfth, a quarter of a claw's
	 * swipe. So low that somebody out of everything still wins from a window with the hand blaster (#2906),
	 * even stood in plain view the whole time. It neither knocks them back nor makes them safe for a
	 * while, and a car or the Cyclone's armour takes nothing from it.
	 */
	damage: 1 / (12 * 2 * DISCS.pairs),
	/** Off a house, of its 80: a quarter of a claw's. */
	harm: 0.5
} as const;

/** What a Scout's notches are at. Absent from its record: nothing, and it could fire now. */
export interface ScoutGun {
	readonly gun: DiscGun;
	/** Ms before it can fire again. */
	readonly restMs: number;
}

/** A pair of discs let go: from here, at that. */
export interface ScoutFires {
	readonly shot: string;
	readonly barrels: readonly Vec3[];
	readonly at: Vec3;
	readonly who: 'scout';
}

/** Whether it is firing, or about to: it stands still for that. */
export const scoutFiring = ({ discs }: Pick<Scout, 'discs'>): boolean =>
	!!discs && discs.gun.heldMs !== null;

/** Its two upper notches, its right one first. */
export function notchesAt({ position: p, heading }: Pick<Scout, 'position' | 'heading'>): Vec3[] {
	const { side, up, ahead } = SCOUT_DISCS.notch;
	const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
	return [-side, side].map((x) => ({
		x: p.x + sin * ahead + cos * x,
		y: p.y + up,
		z: p.z + cos * ahead - sin * x
	}));
}

/**
 * One step of the discs of `s`, as it is at the end of the step. `quarry`: the soles of whom it sees and
 * cannot reach; null, there is nobody like that, and what it was at is called off.
 * `mayStart`: whether it is free to begin.
 */
export function stepScoutDiscs(
	s: Pick<Scout, 'id' | 'position' | 'heading' | 'discs' | 'mind'>,
	quarry: Vec3 | null,
	mayStart: boolean,
	sight: RoamWorld,
	dtMs: number
): { readonly discs?: ScoutGun; readonly fires?: ScoutFires } {
	const t = SCOUT_DISCS;
	const was = s.discs ?? { gun: discGun(), restMs: 0 };
	const at = quarry && { ...quarry, y: quarry.y + t.at };
	const firing = was.gun.heldMs !== null;
	const barrels = notchesAt(s);
	let restMs = Math.max(0, was.restMs - dtMs);
	const pull =
		!firing && mayStart && restMs <= 0 && !!at && lined(s, at) && clears(sight, barrels, at);
	const { gun, pairs } = stepDiscGun(was.gun, { pull, up: !!at }, dtMs);
	if (firing && gun.heldMs === null) restMs = was.gun.gone || pairs ? t.restMs : t.offMs;
	return {
		...(gun.heldMs !== null || restMs > 0 ? { discs: { gun, restMs } } : {}),
		...(pairs && at
			? { fires: { shot: `${s.id}.${s.mind.ms}`, barrels, at, who: 'scout' as const } }
			: {})
	};
}

/** Near enough, and faced. */
function lined({ position: p, heading }: Pick<Scout, 'position' | 'heading'>, at: Vec3): boolean {
	const [x, z] = [at.x - p.x, at.z - p.z];
	if (Math.hypot(x, z) > SCOUT_DISCS.far) return false;
	const off = Math.atan2(x, z) - heading;
	return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < SCOUT_DISCS.arc;
}
/** Whether a disc from either notch could get there, by a window if need be: it does not start on a blank wall. */
const clears = (sight: RoamWorld, notches: readonly Vec3[], at: Vec3): boolean =>
	notches.some((from) => sightLine(sight, from, at) !== 'blocked');
