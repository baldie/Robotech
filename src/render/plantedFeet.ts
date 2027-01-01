/**
 * The Veritech's feet planted while it changes between Guardian and Battloid on
 * the ground (#4347). Core raises and lowers the pivot evenly as it stands, but the
 * clip swings the legs down in its first third, so the feet went three metres into
 * the street. On the ground each foot now keeps its own place on the street, and the
 * leg bends to it (./transform `pose`); in the air the clip has the legs alone.
 *
 * View only, off how it stands, for the player's own (main.ts) and for other
 * players' (mp/remoteCraftGait) alike.
 */
import { approach, clamp, smoothstep } from '../core/math';

export const PLANTED = {
	/** Seconds the legs take to find the street as it lands, and to leave it. */
	ease: 0.08,
	/** How far it has stood up by the time even a walking one keeps its feet on the street. */
	stand: 0.08,
	/** Less of a walk than this is none: the merged draws wait on a pose that holds. */
	least: 1e-3
} as const;

export interface PlantCue {
	/** Its feet are on something. */
	readonly grounded: boolean;
	/** 0 Fighter .. 1 Guardian. */
	readonly progress: number;
	/** 0 Guardian .. 1 Battloid. */
	readonly stand: number;
	/** The foot thrusters are held: a Guardian skims on them, its feet on nothing. */
	readonly boost: boolean;
	readonly dtMs: number;
}

/** How much (0..1) of the ground its legs have found, a frame on; `was` null is the first frame, which starts there. */
export function stepPlanted(was: number | null, cue: PlantCue): number {
	const { grounded, progress, stand, boost, dtMs } = cue;
	const to = grounded && progress >= 1 && !(boost && stand <= 0) ? 1 : 0;
	if (was === null) return to;
	if (!(dtMs > 0)) return was;
	const next = approach(was, to, dtMs, PLANTED.ease);
	return Math.abs(to - next) < 5e-3 ? to : next;
}

/**
 * How firmly (0..1) each foot keeps its place, its legs having `found` the ground: a
 * Guardian that walks or skims (`moving`, 0..1) has its legs to itself, until it stands up.
 * Stood up it is none: the clip's Battloid stands there itself.
 */
export function plantedAmount(found: number, moving: number, stand: number): number {
	if (stand >= 1) return 0;
	const free = moving < PLANTED.least ? 0 : clamp(moving, 0, 1);
	return found * (1 - free * (1 - smoothstep(0, PLANTED.stand, stand)));
}
