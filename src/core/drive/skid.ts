/**
 * Skidding into armour (#3372, standard on Earth since #3731): Transform at speed no longer
 * waits for the brakes. The Cyclone folds round its rider while it runs on, its
 * boots come down on the road, and it skids to a stop on them, its guns its own
 * from the first moment of it.
 *
 * It is one mark on the armour's record (`Armour.skid`), set as the change starts
 * and gone once the skid is over. Through the change it is still on its wheels
 * and rides as they do (./drive), coasting; on its feet, ./armourStep moves it by
 * its own legs, with this as its speed. Nothing slower than `ARMOUR.standUnder`
 * skids: that is today's change.
 *
 * Every number is a guess (taste:pacing), to change by playing it.
 */
import { clamp } from '../math';

export interface SkidTuning {
	/** How hard its boots take the speed off (m/s²). */
	readonly brake: number;
	/** It is over once it goes no faster than this (m/s): the legs' own friction has the rest. */
	readonly until: number;
	/** How far a full stick turns it (radians a second). */
	readonly turn: number;
	/** And the share of the bars it has while it still changes. */
	readonly bars: number;
	/** Something that takes this much of its speed at once (m/s) is heard as a crash. */
	readonly bump: number;
}

export const SKID: SkidTuning = {
	// 22 m and 0.8 s from flat out; 8 m from the plain throttle's top.
	brake: 60,
	until: 4,
	turn: 0.9,
	bars: 0.5,
	bump: 3
};

/** `?skid=off` (standard on Earth since #3731; #3372): `sim`. Off, it brakes before it stands up. */
export function pickSkid(search: string): boolean {
	return new URLSearchParams(search).get('skid')?.trim().toLowerCase() !== 'off';
}

interface Flat {
	readonly x: number;
	readonly z: number;
}

/** The velocity `v` one step of `dt` seconds on. `want`: where the stick points, over the ground, no longer than 1. */
export function skidStep(v: Flat, want: Flat, dt: number, t: SkidTuning = SKID): Flat {
	const speed = Math.hypot(v.x, v.z);
	if (speed < 1e-6) return { x: 0, z: 0 };
	const [x, z] = [v.x / speed, v.z / speed];
	// + is to its right, seen from above: the way a heading turns.
	const by = clamp(want.x * z - want.z * x, -1, 1) * t.turn * dt;
	const [sin, cos] = [Math.sin(by), Math.cos(by)];
	const left = Math.max(0, speed - t.brake * dt);
	return { x: (x * cos + z * sin) * left, z: (z * cos - x * sin) * left };
}

/** Whether it is over at `v`: slowed to `until`, or to the `pace` (m/s) the stick asks for that way, so it runs out of it. */
export function skidOver(v: Flat, want: Flat, pace: number, t: SkidTuning = SKID): boolean {
	const speed = Math.hypot(v.x, v.z);
	return speed <= t.until || speed <= ((v.x * want.x + v.z * want.z) / speed) * pace;
}
