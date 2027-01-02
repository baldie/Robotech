/**
 * Invid raids on the Alpha Fighter's hangar (#4369, "Alpha and hives"): leave
 * Protoculture unguarded at home and a party of Invid Scouts comes to break in
 * and carry it back to the hive.
 *
 * David, 2026-12-31: the Invid "need to be able to come in and take what they
 * please if it's not guarded" — "it's just protoculture like any other
 * protoculture in town." They can smash the door; they never destroy a parked
 * jet, one repair stage down at most.
 *
 * Here are the constants, state types and pure helpers; what a run does each
 * tick is ./hangarRaidStep's. Engine-free, plain data, nothing random. Every
 * number is Scout's pick or the builder's guess (taste:pacing), not yet seen
 * by David.
 */
import type { Vec3 } from '../math';
import { ALPHA_HANGAR, hangarPlan, type AlphaHangar, type HangarPlace } from './alphaHangar';
import { spotFrom, within } from './garage';
import { cansOf, HIVE, type Hive } from './hive';
import type { Spot } from './openGround';

export const HANGAR_RAID = {
	/** Minimum canisters on the bench before the Invid bother raiding it ("only with something worth taking"). */
	minCans: 3,
	/** Every alive player must be at least this far from the hangar (m) for it to count as unguarded. */
	away: 160,
	/** How long (ms) it stays unguarded with enough stored before a raid kicks off. */
	unguardedMs: 6_000,
	/** Warning window (ms) before the door goes (Scout: "about 30 seconds"). */
	warnMs: 30_000,
	/** How many Scout thieves come in one raid (each carries at most one canister). */
	thieves: 3,
	/** How far out from the hangar doorway (m) they spawn, and how wide they spread across it (m). */
	spawnDist: 65,
	spawnSpread: 8,
	/** How close (m) to the doorway a thief must be to bash and smash the door. */
	doorReach: 8,
	/** How close (m) to the bench to take a canister, and how long (ms) grabbing takes. */
	grabReach: 5.5,
	grabMs: 600,
	/** How close (m) to the Alpha's nose to swipe it when nothing is left to steal, and how long (ms). */
	jetReach: 5.5,
	jetMs: 900,
	/** Ground speeds (m/s): closing on the hangar, and running back to the hive with a canister. */
	approachSpeed: 5.8,
	fleeSpeed: 6.5,
	/** An unladen thief that spots a player this near (m) fights them instead of walking past. */
	fightDist: 28,
	/** Distance (m) within which the hangar's doors slide open for a player when not under attack. */
	doorOpenDist: 24,
	/** ...and under attack, only for one this near its walls (m): far enough that a jet's nose never meets them shut. */
	doorClear: 10,
	/** Distance (m) from the hive's middle at which a thief banks its stolen canister into the hive. */
	bankDist: 38,
	/** Safety ceiling (ms) so a stuck thief can never keep a raid open forever. */
	maxRaidMs: 240_000
} as const;

export type HangarRaidTuning = typeof HANGAR_RAID;

/** One raid in progress on the hangar, stored on `AlphaHangar.raid` (world-owned). */
export interface HangarRaid {
	/** Wave index (0-based) this raid belongs to: at most one raid per wave. */
	readonly wave: number;
	/** `warn`: closing in / hammering at the door; `breach`: door smashed, stealing or fleeing. */
	readonly phase: 'warn' | 'breach';
	/** Run clock (ms) when the raid began. */
	readonly startedAt: number;
	/** Run clock (ms) when the door can go (or went). */
	readonly breachAt: number;
	/** Set once a parked jet has been knocked down one stage in this visit: never more than once. */
	readonly damagedJet?: true;
	/** Canisters taken off the bench so far in this raid. */
	readonly stolen: number;
	/** Canisters carried all the way back into the hive in this raid. */
	readonly banked: number;
}

/** Per-Scout raid state on `Scout.thief`. */
export interface HangarThief {
	readonly phase: 'approach' | 'breach' | 'flee' | 'leave';
	/** Carrying a stolen canister in plain sight. */
	readonly carries?: true;
	/** Ms spent bashing at the door, grabbing at the bench, or swiping at the jet. */
	readonly workMs?: number;
}

/** Visual state of the hangar's sliding doors. */
export type HangarDoorState = 'open' | 'shut' | 'smashed';

/** What the HUD shows during a hangar raid; null when calm. */
export interface HangarRaidAlert {
	readonly phase: 'warn' | 'breach';
	/** Whole milliseconds left before the door goes (`warn`); 0 during `breach`. */
	readonly leftMs: number;
	readonly stolen: number;
}

/** The middle of the hangar's doorway on the ground. */
export function hangarDoorAt(at: HangarPlace): Vec3 {
	const { x, z } = spotFrom(at, 0, ALPHA_HANGAR.deep / 2);
	return { x, y: 0, z };
}

/** A spot `out` metres in front of the doorway and `right` metres across it. */
export const doorBefore = (at: HangarPlace, out: number, right = 0): Spot =>
	spotFrom(at, right, ALPHA_HANGAR.deep / 2 + out);

/** Clear floor spot inside the hangar beside the bench where a Scout fits comfortably. */
export const benchStand = (at: HangarPlace, along = 0): Spot => spotFrom(at, -3, 8.9 + along);

/** Clear floor spot inside the hangar in front of the Alpha's nose (matches alphaHangar.checks). */
export const jetStand = (at: HangarPlace): Spot => spotFrom(at, 0, ALPHA_HANGAR.alpha + 5.13 + 2.6);

/**
 * Visual state of the hangar's doors:
 * - `open` while covered (cloth still on), when a player is near with no warning active, or is right at them with one;
 * - `smashed` once a raid has broken them down;
 * - `shut` while uncovered and left behind, or while raiders are hammering on them during the warning.
 */
export function hangarDoorState(
	h: Pick<AlphaHangar, 'uncoveredAt' | 'raid' | 'doorSmashedAt'> | undefined,
	nearPlayer: boolean,
	atDoors: boolean
): HangarDoorState {
	if (!h || h.uncoveredAt === undefined) return 'open';
	if (h.doorSmashedAt !== undefined) return 'smashed';
	if (h.raid?.phase === 'warn') return atDoors ? 'open' : 'shut';
	return nearPlayer ? 'open' : 'shut';
}

/** Whether a player or jet at `p` is in the hangar or so near that its shut doors must be out of the way. */
export const atHangarDoors = (at: HangarPlace, p: Vec3): boolean =>
	p.y < ALPHA_HANGAR.eaves && within(hangarPlan(at), p.x, p.z, HANGAR_RAID.doorClear);

/** Whether raiders with nothing left to steal may still swipe the jet: in its stall, nobody in it, once a visit, never below stage 0. */
export const jetAtRisk = (h: Pick<AlphaHangar, 'jet' | 'stage' | 'raid'>): boolean =>
	!h.raid?.damagedJet && h.stage > 0 && (!h.jet || (!!h.jet.home && h.jet.by === undefined));

/** HUD view of an active hangar raid; null when none is underway. */
export function hangarRaidAlert(
	h: Pick<AlphaHangar, 'raid'> | undefined,
	clock: number
): HangarRaidAlert | null {
	const raid = h?.raid;
	if (!raid) return null;
	return {
		phase: raid.phase,
		leftMs: raid.phase === 'warn' ? Math.max(0, raid.breachAt - clock) : 0,
		stolen: raid.stolen
	};
}

/**
 * World position of the stolen canister held in a fleeing thief's claws, interpolated by `alpha`
 * between steps so it rides smoothly in plain sight. Null if not carrying one.
 */
export function thiefCanAt(
	s: {
		readonly position: Vec3;
		readonly heading: number;
		readonly before: { readonly position: Vec3; readonly heading: number };
		readonly walked: number;
		readonly thief?: HangarThief;
		readonly health: { readonly left: number };
	},
	alpha: number
): { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number } | null {
	if (!s.thief?.carries || s.health.left <= 0) return null;
	const a = s.before.position;
	const b = s.position;
	const px = a.x + (b.x - a.x) * alpha;
	const py = a.y + (b.y - a.y) * alpha;
	const pz = a.z + (b.z - a.z) * alpha;
	const turn = s.heading - s.before.heading;
	const yaw = s.before.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha;
	const bob = Math.sin(s.walked * 1.4) * 0.06;
	// Held clear out in front of the Scout's shell between its claws so it reads in plain sight from any angle.
	const ahead = 2.05;
	return {
		x: px + Math.sin(yaw) * ahead,
		y: py + 1.28 + bob,
		z: pz + Math.cos(yaw) * ahead,
		yaw
	};
}

const TURN = 2 * Math.PI;
/** Inner-ring radius (m) for extra stolen canisters banked into an already-full hive. */
const EXTRA_RING = 22;

/**
 * Spot inside `hive` for canister `slot`: the normal heaps for `0..HIVE.cans.many - 1`,
 * and an inner ring away from the big doorway for extra stolen canisters banked into a full hive.
 */
export function hiveCanAt(hive: Pick<Hive, 'x' | 'z' | 'turn'>, slot: number): Spot {
	if (slot < HIVE.cans.many) return cansOf(hive)[slot]!;
	const extra = slot - HIVE.cans.many;
	const ring = Math.floor(extra / 12);
	const a = hive.turn + Math.PI * 0.25 + ((extra % 12) / 12) * TURN * 0.85;
	const r = Math.max(10, EXTRA_RING - ring * 3.5);
	return { x: hive.x + Math.sin(a) * r, z: hive.z + Math.cos(a) * r };
}
