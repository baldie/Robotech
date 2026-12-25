/**
 * The pilot's hand blaster (#2896, the Earth town; the design is #2734 and
 * #2746): a small gun for getting in somewhere and picking a moment, not for
 * winning a fight. David: mostly to get an Invid's attention, and "to break
 * crates and to shoot open windows, shoot open glass so they can jump through."
 *
 * - **One shot a press.** Holding the button fires nothing more.
 * - **It heats as the Veritech's gun does** ("we can just kind of keep that
 *   model"): core/meters' charge, refill and overheat lock, with numbers of its own.
 *   It costs no protoculture.
 * - **It aims down the middle of the shoulder camera**, from the hip, whatever
 *   the other hand holds.
 * - **Each shot is a small ping** (`RunStep.blaster.ping`): where it was fired
 *   and how far it can be felt. Who feels it is theirs to say (#2898).
 *
 * Its round stops on what the pilot walks into (./world): walls, floors,
 * furniture, cars, trees, crates. A broken window lets it through.
 *
 * Engine-free, on the run's fixed steps, loaded with the on-foot code. Every
 * number is a pacing guess, not yet seen by David.
 */
import type { Vec3 } from '../math';
import type { GunCue, GunMeter } from '../meters/meters';
import type { FootSurroundings } from './exit';
import type { PaneIndex } from './openWindows';
import type { Pilot, PilotTuning } from './pilot';

export const BLASTER = {
	/** Its charge (core/meters): this many shots, then it locks until it has cooled whole. */
	gun: {
		base: 6,
		roundsPerTick: 1,
		refillDelayMs: 600,
		refillPerSecond: 2,
		locks: true as boolean
	},
	/** Ms between two shots, however fast the button is pressed. */
	gapMs: 220,
	/** Metres: past this a round is spent. */
	range: 80,
	/** Metres a second its bolt flies. */
	speed: 160,
	/**
	 * Metres round the pilot a shot can be felt (#2898): one fan page has a Scout
	 * sense a rifle at a quarter of a Cyclone's 120 m (Canon.md, on #2746).
	 */
	ping: 30,
	/** Where the bolt leaves the hand, from the pilot's head (m). */
	muzzle: { right: 0.25, down: 0.3, ahead: 0.6 }
} as const;

export type BlasterTuning = typeof BLASTER;

/** The blaster in the run (`Run.blaster`): absent until the first press. */
export interface Blaster extends GunMeter {
	/** Ms until it may fire again. */
	readonly waitMs: number;
	/** Shots fired so far. */
	readonly fired: number;
}

/** One shot: where its bolt goes and what it meets. */
export interface BlasterShot {
	/** The muzzle, where the bolt is drawn from. */
	readonly from: Vec3;
	readonly to: Vec3;
	readonly travelMs: number;
	readonly lands: 'world' | 'none';
	/** The intact pane it breaks. Absent: something else, or nothing. */
	readonly pane?: string;
}

export function createBlaster(t: BlasterTuning = BLASTER): Blaster {
	return { gun: { level: t.gun.base, max: t.gun.base }, gunIdleMs: null, waitMs: 0, fired: 0 };
}

/** One fixed step of it: whether a `press` fires, and its heat. `ready`: the pilot has a hand for it. */
export function stepBlaster(
	b: Blaster,
	press: boolean,
	ready: boolean,
	dtMs: number,
	t: BlasterTuning = BLASTER
): { readonly blaster: Blaster; readonly fires: boolean; readonly cue: GunCue } {
	void press;
	void ready;
	void dtMs;
	void t;
	return { blaster: b, fires: false, cue: null };
}

/** The round `pilot` fires now, through `world` and its windows, `broken` ones open. */
export function traceBlaster(
	pilot: Pilot,
	tuning: PilotTuning,
	world: FootSurroundings,
	windows: PaneIndex | null,
	broken: ReadonlySet<string> | null,
	t: BlasterTuning = BLASTER
): BlasterShot {
	void tuning;
	void world;
	void windows;
	void broken;
	void t;
	return { from: pilot.position, to: pilot.position, travelMs: 0, lands: 'none' };
}
