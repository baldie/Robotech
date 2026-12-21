/**
 * Battloid grapples a foe and throws it (#2313 slice 2, bringing back #703).
 * David, Dec 20: "if you're able to get into a grapple, you have to press the
 * button a number of times, and then if you overpower the monster, then you
 * can throw it into a building or throw it some distance away."
 *
 * In Battloid on its feet, a foe on the street within arm's reach in front,
 * the Use button reads **Grab**. The press locks on: the Battloid plants its
 * feet (it may still turn, to aim the throw) and the player mashes Use. Enough
 * presses inside the window overpower it: it is thrown where the Battloid
 * faces, flies, and lands hard. Into a building's wall it stops there and takes
 * the heavier slam; out in the open it flies the full way. Either way it is
 * stunned where it lands, its guns quiet. A grunt dies of it; the officer and
 * the intruder come out badly hurt. Run out of time and it breaks free and
 * shoves the Battloid back a step. The boss (and the siege walker) can't be
 * overpowered: the grab shoves you off at once. Other foes keep shooting.
 *
 * The player's side of it is the machine's (`ModeState.grip`); the foe's is
 * on its own record (`Lead.grappled`), stepped in its own step. Behind the
 * Experimental toggle `?grapple=on` (off by default, #255). Every number is
 * a taste guess (pacing), logged in Taste.md. Engine-free.
 */
import { clamp, type Vec3 } from '../math';
import type { Role } from '../waves/waves';

export interface GrappleTuning {
	/** The foe's centre within this (m, level) of the Battloid's pivot. */
	readonly arm: number;
	/** And within this (m) above or below it: on the street, not flying past. */
	readonly rise: number;
	/** Within this many degrees of the nose: the one in front (as the reach). */
	readonly facing: number;
	/** Presses to overpower each role. A role not listed can't be overpowered: it shoves you off. */
	readonly presses: Partial<Readonly<Record<Role, number>>>;
	/** Ms the player has to get them in. */
	readonly windowMs: number;
	/** How far (m) a throw carries out in the open, and how long (ms) it flies. */
	readonly range: number;
	readonly flightMs: number;
	/** How high (m) the arc rises over its ends. */
	readonly arc: number;
	/** Ms it lies stunned where it lands, guns quiet. */
	readonly stunMs: number;
	/** How far (m) a foe breaking free, or one that can't be held, shoves the Battloid back. */
	readonly shove: number;
	/**
	 * The slam, as a share of its full health: out in the open, and into a
	 * wall. A grunt (`tactical`) always dies of it.
	 */
	readonly slam: { readonly open: number; readonly wall: number };
	/** A wall this close (m) in front of the thrown foe stops it short there. */
	readonly wallStop: number;
}

export const defaultGrappleTuning: GrappleTuning = {
	arm: 17,
	rise: 10,
	facing: 45,
	presses: { tactical: 5, officer: 10, armour: 10 },
	windowMs: 3000,
	range: 45,
	flightMs: 900,
	arc: 9,
	stunMs: 2500,
	shove: 4,
	slam: { open: 0.55, wall: 0.75 },
	wallStop: 2
};

/** The Battloid's grip on a foe (`ModeState.grip`): whose, how long, how many presses of how many. */
export interface Grip {
	/** The foe's stable id (body/foes `idOf`). */
	readonly foe: number;
	readonly ms: number;
	readonly presses: number;
	readonly need: number;
}

/** What has hold of a foe (`Lead.grappled`): in the Battloid's hands, flying, or stunned where it landed. */
export type Grappled =
	| { readonly phase: 'held' }
	| {
			readonly phase: 'flying';
			readonly from: Vec3;
			readonly to: Vec3;
			readonly ms: number;
			/** It stops at a wall (`to` is on its face): the heavier slam. */
			readonly wall: boolean;
	  }
	| {
			readonly phase: 'stunned';
			readonly ms: number;
			readonly wall: boolean;
			/** It came down this step: the slam is still to land (core/run `thrownLanded`). */
			readonly landed?: true;
	  };

/** `?grapple=on` (#2313): the Experimental toggle. Off unless it says on. */
export function pickGrapple(search: string): boolean {
	const raw = new URLSearchParams(search).get('grapple')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/** A foe the grab could take: where it is and what it is. */
export interface GrabCandidate {
	readonly id: number;
	readonly slot: number;
	readonly position: Vec3;
	readonly role: Role;
}

/** What the Use would grab now: the foe, and how many presses (null: it can't be held, it shoves you off). */
export interface GrabOffer {
	readonly id: number;
	readonly slot: number;
	readonly need: number | null;
}

/**
 * The foe in front within arm's reach the grab takes: nearest of those in the
 * cone, or null. `at` is the Battloid's pivot and `heading` its facing
 * (radians, 0 along +z, as `atan2(x, z)`).
 */
export function grabOffer(
	at: Vec3,
	heading: number,
	foes: readonly GrabCandidate[],
	tuning: GrappleTuning
): GrabOffer | null {
	let best: GrabOffer | null = null;
	let bestD = Infinity;
	const cone = Math.cos((tuning.facing * Math.PI) / 180);
	const fx = Math.sin(heading);
	const fz = Math.cos(heading);
	for (const f of foes) {
		const dx = f.position.x - at.x;
		const dz = f.position.z - at.z;
		const d = Math.hypot(dx, dz);
		if (d > tuning.arm || Math.abs(f.position.y - at.y) > tuning.rise) continue;
		if (d > 1e-6 && (dx * fx + dz * fz) / d < cone) continue;
		if (d >= bestD) continue;
		bestD = d;
		best = { id: f.id, slot: f.slot, need: tuning.presses[f.role] ?? null };
	}
	return best;
}

/**
 * One step of the wrestle: a press counts, the clock runs. `won` the step the
 * last press lands; `lost` the step the window runs out short.
 */
export function stepGrip(
	grip: Grip,
	press: boolean,
	dtMs: number,
	tuning: GrappleTuning
): { readonly grip: Grip | null; readonly outcome: 'won' | 'lost' | null } {
	const presses = grip.presses + (press ? 1 : 0);
	if (presses >= grip.need) return { grip: null, outcome: 'won' };
	const ms = grip.ms + dtMs;
	if (ms >= tuning.windowMs) return { grip: null, outcome: 'lost' };
	return { grip: { ...grip, ms, presses }, outcome: null };
}

/**
 * The throw: from where the foe is, `range` m along `heading`, short of the
 * first wall a `wall(from, to)` finds (its distance in m from `from`, or null
 * for clear).
 */
export function throwFrom(
	from: Vec3,
	heading: number,
	tuning: GrappleTuning,
	wall: ((from: Vec3, to: Vec3) => number | null) | null
): Grappled {
	const fx = Math.sin(heading);
	const fz = Math.cos(heading);
	const far = { x: from.x + fx * tuning.range, y: from.y, z: from.z + fz * tuning.range };
	const hit = wall ? wall(from, far) : null;
	const reach = hit === null ? tuning.range : clamp(hit - tuning.wallStop, 0, tuning.range);
	const to = { x: from.x + fx * reach, y: from.y, z: from.z + fz * reach };
	return { phase: 'flying', from, to, ms: 0, wall: hit !== null };
}

/** Where a flying foe is `ms` into its flight: along the line, up the arc and down. */
export function flightAt(g: Extract<Grappled, { phase: 'flying' }>, tuning: GrappleTuning): Vec3 {
	const u = clamp(g.ms / tuning.flightMs, 0, 1);
	const lift = 4 * tuning.arc * u * (1 - u);
	return {
		x: g.from.x + (g.to.x - g.from.x) * u,
		y: g.from.y + (g.to.y - g.from.y) * u + lift,
		z: g.from.z + (g.to.z - g.from.z) * u
	};
}

/**
 * A grappled foe's own step: held, it stays where it is; flying, it goes on
 * along its arc and comes down `landed`; stunned, the clock runs out and it
 * is free (null). `position`: where it is now.
 */
export function stepGrappled(
	g: Grappled,
	at: Vec3,
	dtMs: number,
	tuning: GrappleTuning
): { readonly grappled: Grappled | null; readonly position: Vec3 } {
	if (g.phase === 'held') return { grappled: g, position: at };
	if (g.phase === 'flying') {
		const ms = g.ms + dtMs;
		if (ms >= tuning.flightMs)
			return { grappled: { phase: 'stunned', ms: 0, wall: g.wall, landed: true }, position: g.to };
		const next = { ...g, ms };
		return { grappled: next, position: flightAt(next, tuning) };
	}
	const ms = g.ms + dtMs;
	if (ms >= tuning.stunMs) return { grappled: null, position: at };
	return { grappled: { phase: 'stunned', ms, wall: g.wall }, position: at };
}

/** The slam's damage on landing: a grunt's whole health; else its share of `max`, by where it landed. */
export function slamDamage(role: Role, max: number, wall: boolean, tuning: GrappleTuning): number {
	if (role === 'tactical') return max;
	return max * (wall ? tuning.slam.wall : tuning.slam.open);
}

/** The Battloid shoved back from a foe: `shove` m straight back from `heading`, level. */
export function shovedBack(at: Vec3, heading: number, tuning: GrappleTuning): Vec3 {
	return {
		x: at.x - Math.sin(heading) * tuning.shove,
		y: at.y,
		z: at.z - Math.cos(heading) * tuning.shove
	};
}
