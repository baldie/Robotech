/**
 * Something set down by hand on foot (#4083, core/onfoot/handJobs): how it goes
 * from the fist to where core has put it. The targeting beacon's is here, whoever
 * plants it; a mine's is ./handItems'. Render only reads.
 */
import { carriedBeacon } from '../../core/depot/carry';
import { add, scale, smoothstep, sub, type Vec3 } from '../../core/math';
import { DOWN_MS } from '../../core/onfoot/handJobs';
import type { HeldPose } from './heldPose';

/** 0 .. 1: it leaves the hand for its own place over the last of `DOWN_MS`... */
export const lets = (ms: number) => smoothstep(DOWN_MS - 80, DOWN_MS, ms);
/** ...and is turned to stand as it will over the first. */
export const turns = (ms: number) => smoothstep(20, DOWN_MS - 80, ms);
export const mix = (a: Vec3, b: Vec3, k: number): Vec3 => add(a, scale(sub(b, a), k));

/** The beacon just planted at `at`, on its way there in the hand of whoever plants it. */
export function beaconFrom(
	at: Vec3,
	by: { readonly grip: Vec3; readonly facing: number; readonly ms: number } | null | undefined
): HeldPose {
	if (!by || by.ms >= DOWN_MS) return { ...at, yaw: 0 };
	const held = carriedBeacon({ ...by.grip, facing: by.facing, grip: by.grip }, turns(by.ms));
	return { ...held, ...mix(held, at, lets(by.ms)) };
}
