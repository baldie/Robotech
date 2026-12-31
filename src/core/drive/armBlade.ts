/**
 * The arm blade (#3817; on for everyone since #4298): gliding flat out in the Cyclone's
 * armour (#3393), Fire with an Invid near in front swings the blade on its right forearm
 * instead of firing the gun on its left. One swing kills one Scout, and it never slows down
 * for it. Then the arm needs half a second, so a bunch can still get it. It reaches further
 * than a Scout's claw (David on #4140: "so it is less dangerous to use").
 *
 * Every number is a guess (taste:pacing), to change by playing it.
 */
import type { Box } from '../collision/proxy';
import { scoutShapes, scoutUp, type Scout } from '../earth/scout';
import { add, clamp, length, rotateVector, sub, type Vec3 } from '../math';

export interface ArmBladeTuning {
	/** From its chest to the nearest of the Invid's body (m). The one number for how far it cuts: the slash is drawn out to it. */
	readonly reach: number;
	/** Past `beside` (m) it cuts only within `arc` (radians) of straight ahead: further off to the side, Fire shoots. */
	readonly beside: number;
	readonly arc: number;
	/** How far up its chest is (m). */
	readonly chest: number;
	/** It glides at least this fast (m/s) to swing. */
	readonly from: number;
	/** Ms from one swing to the next; and the gun is quiet for the first `swingMs` of them. */
	readonly gapMs: number;
	readonly swingMs: number;
	/** What a cut takes off an Invid bigger than a Scout, and what it always leaves of one: a cut never kills one. A Scout, or a Soldier, dies of it. */
	readonly cut: number;
	readonly leaves: number;
}

export const ARM_BLADE: ArmBladeTuning = {
	// To a Scout's middle, 4.8 to 5.1: a metre and more past where its claw comes down (3.3, and
	// 0.5 of slack). It was 2, which was as far as the claw (#4298).
	reach: 3.2,
	beside: 2,
	arc: Math.PI / 3,
	chest: 1.2,
	// Its jog: only a sprint is quicker.
	from: 10,
	gapMs: 500,
	swingMs: 200,
	// Half of what a missile does.
	cut: 3,
	leaves: 0.1
};

/** A swing under way, or the arm not ready for the next (`Armour.slash`): ms since it began. */
export interface Slash {
	readonly ms: number;
}

/** What a swing would cut, and where on it. */
export interface BladeTarget {
	readonly scout: Scout;
	readonly at: Vec3;
}

/** The nearest point of `b` to `p`. */
function nearestOn(b: Box, p: Vec3): Vec3 {
	const { x, y, z, w } = b.orientation;
	const off = rotateVector({ x: -x, y: -y, z: -z, w }, sub(p, b.center));
	const { half } = b;
	const on = {
		x: clamp(off.x, -half.x, half.x),
		y: clamp(off.y, -half.y, half.y),
		z: clamp(off.z, -half.z, half.z)
	};
	return add(b.center, rotateVector(b.orientation, on));
}

/** The nearest Invid the blade reaches from `feet`, in front of `yaw`, with nothing between (`open`); null for none. */
export function bladeTarget(
	feet: Vec3,
	yaw: number,
	scouts: readonly Scout[],
	t: ArmBladeTuning,
	open: (from: Vec3, to: Vec3) => boolean
): BladeTarget | null {
	const from = { x: feet.x, y: feet.y + t.chest, z: feet.z };
	const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
	let best: BladeTarget | null = null;
	let near = t.reach;
	for (const scout of scouts) {
		if (!scoutUp(scout)) continue;
		// None of one that is under the ground.
		for (const b of scoutShapes(scout)) {
			const at = nearestOn(b, from);
			const off = sub(at, from);
			const far = length(off);
			const least = far > t.beside ? far * Math.cos(t.arc) : 0;
			if (far > near || off.x * sin + off.z * cos < least || !open(from, at)) continue;
			[best, near] = [{ scout, at }, far];
		}
	}
	return best;
}

/** `slash` a step on; undefined once the arm is ready again. */
export function stepSlash(
	slash: Slash | undefined,
	dtMs: number,
	t: ArmBladeTuning
): Slash | undefined {
	const ms = (slash?.ms ?? Infinity) + dtMs;
	return ms < t.gapMs - 1e-6 ? { ms } : undefined;
}
