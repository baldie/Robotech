/**
 * Skidding into armour (#3372, Experimental): Transform at speed no longer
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

/** `?skid=on` (Options > Experimental > Skid into armour, #3372): `sim`. Off, it brakes before it stands up. */
export function pickSkid(_search: string): boolean {
	return false;
}

interface Flat {
	readonly x: number;
	readonly z: number;
}

/** The velocity `v` one step of `dt` seconds on. `want`: where the stick points, over the ground, no longer than 1. */
export function skidStep(v: Flat, _want: Flat, _dt: number, _t: SkidTuning = SKID): Flat {
	return v;
}

/** Whether it is over at `v`: slowed to `until`, or to the `pace` (m/s) the stick asks for that way, so it runs out of it. */
export function skidOver(_v: Flat, _want: Flat, _pace: number, _t: SkidTuning = SKID): boolean {
	return true;
}
