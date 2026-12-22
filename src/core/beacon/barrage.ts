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
 *   and, for every pilot wherever they are, a HUD alert that names the danger
 *   (ui/hud/barrageAlert); it turns red while the pilot is in the zone
 *   (`inZone`, #1727) and points the way out. It is never shorter than
 *   `warnMs` (`warned` holds the volley back if need be).
 * - **Then it hurts:** its rounds and the buildings it brings down hurt any
 *   player there (`caughtIn`, `fellHarms`): the one exception to "no friendly
 *   fire" (spec section 7.4). Players' own fire still passes through teammates.
 *
 * The window lives on the run record as the strike's own clock (`fireAt`, and
 * the rounds once they leave); everything here reads it. Engine-free, seeded
 * by the strike, plain data out: `BarrageView` crosses the wire in `RunStep`.
 * Every number is a guess (taste:pacing), not yet seen by David.
 */
import { pilotKiller, type DeathTuning } from '../death/death';
import type { Vec3 } from '../math';
import type { Occluders } from '../world/occlusion';
import { cutFlight, type CutTuning } from './cutscene';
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

/**
 * `?barragewarn=off` (#1618, #1727): the warning's kill switch, `sim` (the
 * volley held to the warning) and `view` (the ring, the siren, the alert).
 * On by default since David's verdict on card #1694; any other word, or none, leaves it on.
 */
export function barrageWarn(search: string): BarrageTuning | null {
	const word = new URLSearchParams(search).get('barragewarn')?.trim().toLowerCase();
	return word === 'off' ? null : BARRAGE;
}

/**
 * When the strike's first round can land: the volley leaving (`fireAt`) plus
 * its quickest round's flight (a missile, `spacingMs` behind the first shell,
 * or the shell; the cut's rounds `flight` times as long in the air). Once it
 * has left, its first round's landing. Infinity for a strike that held fire.
 */
export function firstLandAt(s: Strike, t: BeaconTuning = BEACON, c?: CutTuning | null): number {
	if (s.held) return Infinity;
	if (s.rounds.length) return Math.min(...s.rounds.map((r) => r.landAt));
	const f = s.cut && c ? cutFlight(t, c) : t;
	return s.fireAt + Math.min(f.shellMs, f.spacingMs + f.missileMs);
}

/**
 * The planted beacon with its volley held back, if need be, so its first
 * round lands no sooner than `warnMs` after the plant. Today's timings
 * already give more (the walk-out about 14 s, the cut about 12 s).
 */
export function warned(
	b: Beacon,
	w: BarrageTuning = BARRAGE,
	t: BeaconTuning = BEACON,
	c?: CutTuning | null
): Beacon {
	const s = b.strike;
	if (b.phase !== 'planted' || !s || !b.planted || s.rounds.length) return b;
	const short = b.planted.clock + w.warnMs - firstLandAt(s, t, c);
	return short > 0 ? { ...b, strike: { ...s, fireAt: s.fireAt + short } } : b;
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
	b: Beacon | null | undefined,
	clock: number,
	w: BarrageTuning = BARRAGE,
	t: BeaconTuning = BEACON,
	c?: CutTuning | null
): BarrageZone | null {
	const s = b?.strike;
	if (!b || b.phase !== 'planted' || !s || !b.planted) return null;
	// Held fire (#1282): nothing is coming, and the warning ends where it would have fired.
	const land = s.held ? Math.min(clock, s.fireAt) : firstLandAt(s, t, c);
	const left = Math.max(0, land - clock);
	return { at: b.planted.at, radius: w.radius, warn: left > 0, left };
}

/** A pilot in the zone (#1727): how far out, the way out, and the building they are in, if any. */
export interface InZone {
	/** Metres on plan to the ring's edge, straight out. */
	readonly clear: number;
	/** The heading out of the ring on plan (radians about +y, 0 = +z): away from the beacon. */
	readonly away: number;
	/** The building the pilot is inside (under a roof part); null outdoors, on a roof, or in a machine. */
	readonly building: number | null;
}

/**
 * The pilot at `pilot` in `zone`: anywhere within its ring on plan (on the
 * ring's edge counts), whatever they are in and at any height (#1727, David:
 * "turn red whenever they're in the blast zone"). Past the ring: null.
 * `building` is the roof part they stand under (its footprint, from its floor
 * to `headroom` under its top), for the view and the checks; it never changes
 * whether they are in.
 */
export function inZone(
	zone: BarrageZone | null,
	pilot: Vec3 | null,
	roofs: readonly RoofPart[],
	w: BarrageTuning = BARRAGE
): InZone | null {
	if (!zone || !pilot) return null;
	const dx = pilot.x - zone.at.x,
		dz = pilot.z - zone.at.z;
	const d = Math.hypot(dx, dz);
	if (d > zone.radius) return null;
	const inside = roofs.find(
		(r) =>
			pilot.x >= r.x0 &&
			pilot.x <= r.x1 &&
			pilot.z >= r.z0 &&
			pilot.z <= r.z1 &&
			pilot.y >= r.y0 - w.headroom &&
			pilot.y < r.y1 - w.headroom
	);
	return {
		clear: zone.radius - d,
		away: d > 1e-6 ? Math.atan2(dx, dz) : 0,
		building: inside?.building ?? null
	};
}

/**
 * Where the pilot is, for the zone (#1727): out of the machine (on foot, on
 * the tram, or at the wheel, where `foot` is seated in the car and follows
 * it) their soles; in the machine, its position.
 */
export function pilotAt(run: {
	readonly foot: { readonly position: Vec3 } | null;
	readonly craft: { readonly position: Vec3 };
}): Vec3 {
	return run.foot?.position ?? run.craft.position;
}

/** What a step says about the barrage (`RunStep.barrage`): plain data for the wire. */
export interface BarrageView extends BarrageZone {
	/** The warning began this step: the beacon was planted. */
	readonly siren?: true;
	/** The pilot is in the zone now (#1727): the alert goes red. Null: out of it. */
	readonly inZone: InZone | null;
}

/**
 * The step's view of the barrage: the zone after the step, the siren's edge,
 * and whether the pilot (`pilot`: wherever they are, on foot, at the wheel or
 * in the machine) is in the zone.
 */
export function barrageView(
	before: Beacon | null | undefined,
	after: Beacon | null | undefined,
	clock: number,
	pilot: Vec3 | null,
	roofs: readonly RoofPart[],
	w: BarrageTuning = BARRAGE,
	t: BeaconTuning = BEACON,
	c?: CutTuning | null
): BarrageView | null {
	const zone = barrageZone(after, clock, w, t, c);
	if (!zone) return null;
	const siren = zone.warn && before?.phase !== 'planted';
	return {
		...zone,
		...(siren ? { siren: true as const } : {}),
		inZone: inZone(zone, pilot, roofs, w)
	};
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
	landed: readonly Vec3[],
	players: readonly PlayerAt[],
	death: DeathTuning,
	occluders?: Occluders | null
): number[] {
	if (!landed.length) return [];
	return players.flatMap((p) =>
		p.soles && pilotKiller([], landed, p.soles, death, occluders) ? [p.id] : []
	);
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
export function fellHarms(by: FelledBy, who: number): boolean {
	return by.kind !== 'player' || by.id === who;
}
