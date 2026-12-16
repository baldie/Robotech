/* eslint-disable @typescript-eslint/no-unused-vars -- typed stubs for the test-first commit (#1618) */
/**
 * The Destroid barrage's warning (#1618). David, 2026-12-15, on a call: in a
 * shared world the beacon's barrage brings down buildings other players could
 * be inside, so it warns everyone first, then "it should probably hurt them
 * because if they're in a building and the building comes down, that's
 * definitely going to hurt them."
 *
 * - **The zone** is the beacon's marks (#927): `radius` on plan round the
 *   planted beacon, shown as a red ring to everyone (render/city/barrageRing).
 * - **The warning** runs from the plant to the first round landing
 *   (`firstLandAt`): an air-raid siren heard round the zone (ui/barrageSiren)
 *   and, for a pilot inside a building in the zone (`indoorAlert`), a HUD alert
 *   that names the danger and points the way out (ui/hud/barrageAlert). It is
 *   never shorter than `warnMs` (`warned` holds the volley back if need be).
 * - **Then it hurts:** its rounds and the buildings it brings down hurt any
 *   player there (`caughtIn`, `fellHarms`): the one exception to "no friendly
 *   fire" (spec section 7.4). Players' own fire still passes through teammates.
 *
 * The window lives on the run record as the strike's own clock (`fireAt`, and
 * the rounds once they leave); everything here reads it. Engine-free, seeded
 * by the strike, plain data out: `BarrageView` crosses the wire in `RunStep`.
 * Every number is a guess (taste:pacing), not yet seen by David.
 */
import type { DeathTuning } from '../death/death';
import type { Vec3 } from '../math';
import type { Occluders } from '../world/occlusion';
import type { CutTuning } from './cutscene';
import { BEACON, type Beacon, type BeaconTuning, type RoofPart, type Strike } from './beacon';

export const BARRAGE = {
	/** The siren sounds at least this long (ms) from the plant before the first round can land. */
	warnMs: 5000,
	/** The red ring round the beacon on plan (m): the area #927 marks Zentraedi in. */
	radius: BEACON.markRadius,
	/** Under a part's top by at least this (m), the pilot is inside it: not out on its roof. */
	headroom: 0.5
} as const;

export type BarrageTuning = { readonly [K in keyof typeof BARRAGE]: number };

/** `?barragewarn=`: off (today), the SDF-1's alarm as recorded, or slowed to a wail. */
export type BarrageWarnPick = 'off' | 'alarm' | 'wail';

/**
 * `?barragewarn=alarm|wail` (Options > Experimental > Barrage warning; #1618):
 * the warning in single player. `sim` (the volley held to the warning) and
 * `view` (which siren): any word but `off` turns it on.
 */
export function pickBarrageWarn(_search: string): BarrageWarnPick {
	return 'off';
}

/** The barrage's warning tuning for the rules, null with the warning off. */
export function barrageWarn(_search: string): BarrageTuning | null {
	return null;
}

/**
 * When the strike's first round can land: the volley leaving (`fireAt`) plus
 * its quickest round's flight (a missile, `spacingMs` behind the first shell,
 * or the shell; the cut's rounds `flight` times as long in the air). Once it
 * has left, its first round's landing. Infinity for a strike that held fire.
 */
export function firstLandAt(_s: Strike, _t: BeaconTuning = BEACON, _c?: CutTuning | null): number {
	return 0;
}

/**
 * The planted beacon with its volley held back, if need be, so its first
 * round lands no sooner than `warnMs` after the plant. Today's timings
 * already give more (the walk-out about 14 s, the cut about 12 s).
 */
export function warned(
	b: Beacon,
	_w: BarrageTuning = BARRAGE,
	_t: BeaconTuning = BEACON,
	_c?: CutTuning | null
): Beacon {
	return b;
}

/** The barrage's zone now: where, how wide, and whether it is still only a warning. */
export interface BarrageZone {
	/** The planted beacon: the ring's middle. */
	readonly at: Vec3;
	readonly radius: number;
	/** True from the plant until the first round lands: the siren sounds. */
	readonly warn: boolean;
	/** Ms until the first round lands; 0 once it has. */
	readonly left: number;
}

/** The zone while the strike is on (planted, not yet spent); null otherwise. */
export function barrageZone(
	_b: Beacon | null | undefined,
	_clock: number,
	_w: BarrageTuning = BARRAGE,
	_t: BeaconTuning = BEACON,
	_c?: CutTuning | null
): BarrageZone | null {
	return null;
}

/** A pilot inside a building in the zone: which, and the way out of the ring. */
export interface IndoorAlert {
	readonly building: number;
	/** Metres on plan to the ring's edge, straight out. */
	readonly clear: number;
	/** The heading out of the ring on plan (radians about +y, 0 = +z): away from the beacon. */
	readonly away: number;
}

/**
 * The pilot's soles at `pilot` inside a building in `zone`: under a roof part
 * (its footprint, from its floor to `headroom` under its top). Out on a roof,
 * on the street or past the ring: null. They cannot see the ring from in there.
 */
export function indoorAlert(
	_zone: BarrageZone | null,
	_pilot: Vec3 | null,
	_roofs: readonly RoofPart[],
	_w: BarrageTuning = BARRAGE
): IndoorAlert | null {
	return null;
}

/** What a step says about the barrage (`RunStep.barrage`): plain data for the wire. */
export interface BarrageView extends BarrageZone {
	/** The warning began this step: the beacon was planted. */
	readonly siren?: true;
	/** The pilot is inside a building in the zone. */
	readonly alert: IndoorAlert | null;
}

/** The step's view of the barrage: the zone after the step, the siren's edge, the pilot's alert. */
export function barrageView(
	_before: Beacon | null | undefined,
	_after: Beacon | null | undefined,
	_clock: number,
	_pilot: Vec3 | null,
	_roofs: readonly RoofPart[],
	_w: BarrageTuning = BARRAGE,
	_t: BeaconTuning = BEACON,
	_c?: CutTuning | null
): BarrageView | null {
	return null;
}

/** A player on foot in a shared world: their id and soles (null in a machine). */
export interface PlayerAt {
	readonly id: number;
	readonly soles: Vec3 | null;
}

/**
 * The players on foot the barrage's rounds landing at `landed` kill (spec
 * section 7.4, #1618): every one in a round's reach, whoever planted it, as a
 * foe's shell does (core/death `pilotKiller`). The planter's roof never takes
 * a round (core/beacon `keepOff`), so they are safe up there.
 */
export function caughtIn(
	_landed: readonly Vec3[],
	_players: readonly PlayerAt[],
	_death: DeathTuning,
	_occluders?: Occluders | null
): number[] {
	return [];
}

/** What brought a building down: a foe, the beacon's barrage, or player `id`'s own fire. */
export type FelledBy =
	| { readonly kind: 'foe' }
	| { readonly kind: 'barrage' }
	| { readonly kind: 'player'; readonly id: number };

/**
 * Whether a building coming down harms player `who` under it (spec section
 * 7.4): one a foe or the barrage brings down is the world's hazard and harms
 * everyone; one a player's fire brings down harms only that player.
 */
export function fellHarms(_by: FelledBy, _who: number): boolean {
	return false;
}
