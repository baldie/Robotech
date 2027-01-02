/**
 * The followed body fades as the camera comes in on it (#1090). David, on
 * foot by a wall: the frame was the pilot's helmet, seen from inside. Walls
 * and ceilings pull the boom in (chase.ts clipBoom #864, onfoot/camera
 * boomClear, hull.ts keepInHull #954); when they bring the eye close, the body
 * it follows fades out, and it is fully hidden before the near plane can
 * reach any part of it. It comes back as the eye moves out.
 *
 * A body is its bounds: a box (the craft, in every form) or an upright
 * cylinder (the pilot). The gap is the eye's distance to them, zero inside.
 * Hidden once the gap is within the lens's clearance (hull.ts lensClearance:
 * the distance to the near plane's farthest corner at the widest screen) and
 * a pad; fully shown a band further out. Only the drawn model fades: the
 * shadow and the HUD stay (render/bodyFade).
 *
 * Engine-free. The bands are taste guesses (pacing, ship-and-log).
 */
import { arrivalOver } from '../arrival/arrival';
import type { Run } from '../run';
import { approach, type Vec3 } from '../math';
import { lensClearance } from './hull';

/** A body's bounds as a box, world axes. */
export interface BoxBounds {
	readonly min: Vec3;
	readonly max: Vec3;
}

/** A body's bounds as an upright cylinder: its feet's centre, radius and height. */
export interface CylinderBounds {
	readonly base: Vec3;
	readonly radius: number;
	readonly height: number;
}

export interface BodyFadeTuning {
	/** Metres past the lens's clearance the body is still hidden. */
	readonly pad: number;
	/** Metres over which it fades back in beyond that. */
	readonly band: number;
	/** Seconds it takes to come back in time (a time constant), so a jump out does not pop. Fading out is never delayed. */
	readonly returnSeconds: number;
}

export const BODY_FADE = {
	/** The pilot (1.75 m): the shoulder seat is 3.2 m back, about 2.7 m off these bounds. */
	pilot: { pad: 0.1, band: 0.5, returnSeconds: 0.08 },
	/** The Veritech (#1090, #4579): tight pad and 1.5 m band so backed against a wall it stays visible without showing its inside. */
	craft: { pad: 0.2, band: 1.5, returnSeconds: 0.08 }
} as const satisfies Record<string, BodyFadeTuning>;

/** The pilot's bounds (m): wide enough for the arms' swing and a carried kit, a little over the head. */
export const PILOT_BOUNDS = { radius: 0.4, over: 0.1 } as const;

/** The pilot's cylinder standing at `feet`, `height` tall (onfoot/pilot heightAt). */
export function pilotBounds(feet: Vec3, height: number): CylinderBounds {
	return { base: feet, radius: PILOT_BOUNDS.radius, height: height + PILOT_BOUNDS.over };
}

/** Metres from `p` to the box, 0 inside. */
export function boxGap(p: Vec3, b: BoxBounds): number {
	const dx = Math.max(b.min.x - p.x, 0, p.x - b.max.x);
	const dy = Math.max(b.min.y - p.y, 0, p.y - b.max.y);
	const dz = Math.max(b.min.z - p.z, 0, p.z - b.max.z);
	return Math.hypot(dx, dy, dz);
}

/** Metres from `p` to the cylinder, 0 inside. */
export function cylinderGap(p: Vec3, c: CylinderBounds): number {
	const across = Math.max(0, Math.hypot(p.x - c.base.x, p.z - c.base.z) - c.radius);
	const dy = Math.max(c.base.y - p.y, 0, p.y - (c.base.y + c.height));
	return Math.hypot(across, dy);
}

/** The gap (m) within which the body is fully hidden: the near plane's reach and the pad. */
export function hiddenWithin(near: number, fov: number, t: BodyFadeTuning): number {
	return lensClearance(near, fov, undefined, t.pad);
}

/**
 * How much of the body draws for an eye `gap` metres off its bounds, 1 all
 * of it .. 0 none. `near` is the lens's near plane (m), `fov` its narrower
 * side's field of view (radians). Smooth through the band.
 */
export function bodyFade(gap: number, near: number, fov: number, t: BodyFadeTuning): number {
	const hidden = hiddenWithin(near, fov, t);
	if (gap <= hidden) return 0;
	if (gap >= hidden + t.band) return 1;
	const k = (gap - hidden) / t.band;
	return k * k * (3 - 2 * k);
}

/**
 * This frame's fade from last frame's (`held`, null after a cut) and the
 * one the eye's place asks for: down at once, so the near plane never meets
 * the body even for a frame; back up quickly, eased, so it does not pop in.
 */
export function easeFade(
	held: number | null,
	want: number,
	dtMs: number,
	t: BodyFadeTuning
): number {
	if (held === null || want <= held) return want;
	const next = approach(held, want, dtMs, t.returnSeconds);
	return want - next < 0.002 ? want : next;
}

/**
 * Whether the eye drawn follows the machine, so walls that bring it close fade
 * the craft (#1090): the chase view drawing (`chase`), and not the launch's
 * deck move nor the way down into the city, whose shots are composed.
 * A run that came in keeps its arrival in `'flight'` to the end, so this asks
 * `arrivalOver`, as the camera clip does (#1478, #3088).
 */
export function craftFades(chase: boolean, run: Pick<Run, 'intro' | 'arrival'>): boolean {
	return chase && !run.intro && arrivalOver(run.arrival);
}
