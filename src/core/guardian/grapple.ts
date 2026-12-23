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
 * stunned where it lands, its guns quiet, and hurt (halved in #2475: a fresh
 * grunt lives through one throw). Run out of time and it breaks free and
 * shoves the Battloid back a step.
 *
 * #2355 (slice 2, part 2): while held the foe stays in the Battloid's hands,
 * in front of it as it turns, so the throw always goes ahead and never back
 * through it. Into a building it lands on the face (`face`) and the building
 * takes a slam (core/run `slammed`, the city's hit on the tick). A thrown foe
 * that flies into another foe knocks both down: it stops there, both are
 * stunned, and the other takes its own share of a slam. The boss (and the siege walker) can't be
 * overpowered: the grab shoves you off at once. Other foes keep shooting.
 *
 * The player's side of it is the machine's (`ModeState.grip`); the foe's is
 * on its own record (`Lead.grappled`), stepped in its own step. Ships
 * standard since #2476 (David: "keep grapple"); `?grapple=off` is the kill
 * switch, for the car carried too (./carry). Verdicts and guesses on the
 * numbers (pacing) are logged in Taste.md. Engine-free.
 *
 * #2418 makes the hold a struggle: the ring round the Use's cap is the meter
 * (`Grip.fill`). It starts part full; each press (an edge: holding counts
 * once) fills it a share, and it drains on the sim clock as the foe fights
 * back. Full, the throw; drained, or still short when the window shuts, the
 * foe wins and the two are pushed apart past arm's reach (`brokeApart`), so
 * the player has to close in again. While gripping the Battloid neither walks
 * nor fires. One grip per foe: a held foe is never offered again (its own
 * record, `Lead.grappled`, is the lock). The strain of both bodies against
 * each other is the view's, read from the grip (`gripStrain`).
 *
 * #2475: the Use also gets the pilot out, so for `exitQuietMs` after a grapple
 * it never does (`Run.exitQuietUntil`): the end of the mash is dropped, and
 * getting out takes a fresh press. However it ends (#2680): a throw, the foe
 * breaking free or going down, or the shove off one that can't be held.
 *
 * #2466: in a shared world the first press the server steps has the foe, and
 * its record says whose hands it is in (`Grappled` `by`). A teammate's press in
 * front of it is spent: it adds nothing to the ring, takes nothing, and never
 * gets their pilot out, nor does the end of their mash (the same quiet).
 */
import { clamp, type Vec3 } from '../math';
import type { PlayerId } from '../players/id';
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
	/** Ms the player has at most to fill the ring (#2418): short at the end, the foe wins. */
	readonly windowMs: number;
	/** How full (0..1) the ring starts on the grab (#2418). */
	readonly start: number;
	/** How fast (per second, 0..1) the ring drains as the foe fights back (#2418). Empty, it wins. */
	readonly drain: number;
	/** How far (m) past arm's reach a foe that wins pushes the two apart (#2418). */
	readonly clear: number;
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
	 * The slam, as a share of its full hull, its shield left out (#2712,
	 * core/run `blowBase`): out in the open, and into a wall; a grunt (`tactical`) takes `grunt` of its health and its shield's
	 * capacity together, wherever it lands.
	 */
	readonly slam: { readonly open: number; readonly wall: number; readonly grunt: number };
	/** A wall this close (m) in front of the thrown foe stops it short there. */
	readonly wallStop: number;
	/** How hard (0..1, a slam's strength in core/city/ruin) a thrown foe hits a building's face. */
	readonly wallHit: number;
	/**
	 * A thrown foe flying within this (m, level; within `rise` up or down) of
	 * another knocks it down (#2355): both stunned, the other takes `bowled`
	 * of its full hull (as `slam`).
	 */
	readonly bowl: number;
	readonly bowled: number;
	/** Ms the hands take to close on the foe once it is grabbed (the look, #2355). */
	readonly handMs: number;
	/** Ms after a grapple ends, won or not, in which a press of the Use never gets the pilot out (#2475, #2680). */
	readonly exitQuietMs: number;
}

export const defaultGrappleTuning: GrappleTuning = {
	arm: 17,
	rise: 10,
	facing: 45,
	presses: { tactical: 5, officer: 10, armour: 10 },
	windowMs: 8000,
	start: 0.35,
	drain: 0.3,
	clear: 3,
	range: 45,
	flightMs: 900,
	arc: 9,
	stunMs: 2500,
	shove: 4,
	slam: { open: 0.275, wall: 0.375, grunt: 0.5 },
	wallStop: 2,
	wallHit: 1,
	bowl: 8,
	bowled: 0.15,
	handMs: 200,
	exitQuietMs: 1000
};

/** The Battloid's grip on a foe (`ModeState.grip`): whose, how long, how many presses of how many. */
export interface Grip {
	/** The foe's stable id (body/foes `idOf`). */
	readonly foe: number;
	readonly ms: number;
	readonly presses: number;
	readonly need: number;
	/**
	 * The ring (#2418): how far (0..1) the player is to overpowering it. Each
	 * press adds `1 / need`, the foe drains it at `drain` a second.
	 */
	readonly fill: number;
	/** How far (m, level) in front it holds the foe (#2355): where it took it. Absent: where it stands. */
	readonly reach?: number;
}

/** What has hold of a foe (`Lead.grappled`): in the Battloid's hands, flying, or stunned where it landed. */
export type Grappled =
	| {
			readonly phase: 'held';
			/** In whose hands (#2466); absent: a player alone. */
			readonly by?: PlayerId;
	  }
	| {
			readonly phase: 'flying';
			readonly from: Vec3;
			readonly to: Vec3;
			readonly ms: number;
			/** It stops at a wall (`to` is short of its face): the heavier slam. */
			readonly wall: boolean;
			/** Where it meets the wall's face (#2355): the building's hit. */
			readonly face?: Vec3;
			/** Who threw it (#2428): the slam is theirs. */
			readonly by?: PlayerId;
	  }
	| {
			readonly phase: 'stunned';
			readonly ms: number;
			readonly wall: boolean;
			/** It came down this step: the slam is still to land (core/run `thrownLanded`). */
			readonly landed?: true;
	  };

/**
 * `?grapple=off` (#2313, #2476) the kill switch: the grapple, and the car
 * carried (./carry), are on unless it says off. A `sim` switch: it changes
 * the rules.
 */
export function pickGrapple(search: string): boolean {
	const raw = new URLSearchParams(search).get('grapple')?.trim().toLowerCase();
	return raw !== 'off' && raw !== '0' && raw !== 'false';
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

/** A new grip on foe `foe` needing `need` presses (#2418: the ring starts at `start`). */
export function newGrip(foe: number, need: number, reach: number, tuning: GrappleTuning): Grip {
	return { foe, ms: 0, presses: 0, need, fill: clamp(tuning.start, 0, 1), reach };
}

/**
 * One step of the wrestle (#2418): a press fills the ring by `1 / need`, the
 * foe drains it by `drain` a second. `won` the step it fills; `lost` the step
 * it drains empty, or the window runs out short.
 */
export function stepGrip(
	grip: Grip,
	press: boolean,
	dtMs: number,
	tuning: GrappleTuning
): { readonly grip: Grip | null; readonly outcome: 'won' | 'lost' | null } {
	const presses = grip.presses + (press ? 1 : 0);
	const pressed = grip.fill + (press ? 1 / Math.max(1, grip.need) : 0);
	if (pressed >= 1 - 1e-9) return { grip: null, outcome: 'won' };
	const fill = pressed - (tuning.drain * dtMs) / 1000;
	const ms = grip.ms + dtMs;
	if (fill <= 0 || ms >= tuning.windowMs) return { grip: null, outcome: 'lost' };
	return { grip: { ...grip, ms, presses, fill }, outcome: null };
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
): Extract<Grappled, { phase: 'flying' }> {
	const fx = Math.sin(heading);
	const fz = Math.cos(heading);
	const far = { x: from.x + fx * tuning.range, y: from.y, z: from.z + fz * tuning.range };
	const hit = wall ? wall(from, far) : null;
	const reach = hit === null ? tuning.range : clamp(hit - tuning.wallStop, 0, tuning.range);
	const to = { x: from.x + fx * reach, y: from.y, z: from.z + fz * reach };
	if (hit === null) return { phase: 'flying', from, to, ms: 0, wall: false };
	const face = { x: from.x + fx * hit, y: from.y, z: from.z + fz * hit };
	return { phase: 'flying', from, to, ms: 0, wall: true, face };
}

/**
 * Where the Battloid holds a foe (#2355): `reach` m in front of its pivot `at`
 * along `heading`, at the foe's own height `y`, or short of a wall the
 * `wall(from, to)` finds there, so it swings round in front as the Battloid
 * turns and the throw always goes ahead.
 */
export function heldAt(
	at: Vec3,
	heading: number,
	reach: number,
	y: number,
	wall: ((from: Vec3, to: Vec3) => number | null) | null
): Vec3 {
	const fx = Math.sin(heading);
	const fz = Math.cos(heading);
	const far = { x: at.x + fx * reach, y, z: at.z + fz * reach };
	const hit = wall ? wall({ x: at.x, y, z: at.z }, far) : null;
	const d = hit === null ? reach : clamp(hit - 1, 0, reach);
	return { x: at.x + fx * d, y, z: at.z + fz * d };
}

/** How far out (0..1) the Battloid's hands are on the foe (#2355, the look): closing as the grip starts. */
export function gripHands(grip: Grip, tuning: GrappleTuning): number {
	return clamp(grip.ms / tuning.handMs, 0, 1);
}

/** A foe in the thrown one's way: where it is. */
export interface Skittle {
	readonly slot: number;
	readonly position: Vec3;
}

/**
 * The first foe a thrown one at `at` flies into (#2355): within `bowl` m of
 * it, level, and `rise` up or down; nearest first. Null: a clear way.
 */
export function bowledInto(
	at: Vec3,
	others: readonly Skittle[],
	tuning: GrappleTuning
): Skittle | null {
	let best: Skittle | null = null;
	let bestD = Infinity;
	for (const o of others) {
		const d = Math.hypot(o.position.x - at.x, o.position.z - at.z);
		if (d > tuning.bowl || d >= bestD) continue;
		if (Math.abs(o.position.y - at.y) > tuning.rise) continue;
		best = o;
		bestD = d;
	}
	return best;
}

/** Where a foe flying on `g` comes down when it is stopped mid-flight (#2355): on its line, off the arc. */
export function groundAt(g: Extract<Grappled, { phase: 'flying' }>, tuning: GrappleTuning): Vec3 {
	const u = clamp(g.ms / tuning.flightMs, 0, 1);
	return {
		x: g.from.x + (g.to.x - g.from.x) * u,
		y: g.from.y + (g.to.y - g.from.y) * u,
		z: g.from.z + (g.to.z - g.from.z) * u
	};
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

/**
 * The slam's damage on landing: a grunt's share of `whole`; else a share of
 * `max`, by where it landed. `whole` is all it has whatever it wears
 * (#2355: its shield's whole capacity on top of its health); absent, `max`.
 */
export function slamDamage(
	role: Role,
	max: number,
	wall: boolean,
	tuning: GrappleTuning,
	whole: number = max
): number {
	if (role === 'tactical') return Math.max(max, whole) * tuning.slam.grunt;
	return max * (wall ? tuning.slam.wall : tuning.slam.open);
}

/**
 * How far (m, level) the two must part when the foe wins (#2418): out past
 * arm's reach (`arm + clear`) from where they are `gap` m apart, and never
 * less than the shove.
 */
export function brokeApart(gap: number, tuning: GrappleTuning): number {
	return Math.max(tuning.shove, tuning.arm + tuning.clear - gap);
}

/** The Battloid shoved back from a foe: `shove` m straight back from `heading`, level. */
export function shovedBack(at: Vec3, heading: number, tuning: GrappleTuning): Vec3 {
	return {
		x: at.x - Math.sin(heading) * tuning.shove,
		y: at.y,
		z: at.z - Math.cos(heading) * tuning.shove
	};
}

/**
 * How the grapple feels (#2355, the view's numbers; render only reads them):
 * the camera's kick for each of the grapple's moments, and for a slam close
 * by, falling to none at `far` m. The strain's footfall at `strain` (0..1).
 * Taste guesses, logged in Taste.md (audio, pacing).
 */
export const GRAPPLE_FELT = {
	shake: { grab: 0.25, strain: 0.06, throw: 0.3, broke: 0.35, shoved: 0.35 },
	slam: 0.9,
	bowled: 0.6,
	far: 150,
	strain: 0.3
} as const;

/** The camera's kick for a slam `d` m off (#2355): full close by, none past `far`. */
export function slamShake(d: number, bowled: boolean): number {
	const k = clamp(1 - d / GRAPPLE_FELT.far, 0, 1);
	return (bowled ? GRAPPLE_FELT.bowled : GRAPPLE_FELT.slam) * k;
}

/**
 * The two straining against each other while the grip lasts (#2418, the
 * view's numbers; render only reads them): taste guesses, logged in Taste.md
 * (pacing). `push`: how far (m) both lean along the Battloid's facing at a
 * full or empty ring; `shake` (m) and `twist` (radians) at their hardest,
 * with the shake's and the twist's beats (Hz).
 */
export const GRAPPLE_STRAIN = {
	push: 1.6,
	shake: 0.22,
	twist: 0.12,
	shakeHz: [6.5, 10.3],
	twistHz: 1.4
} as const;

/** How the pair strains `ms` into the grip: offsets for each, along and across the Battloid's facing. */
export interface Strain {
	/** Both bodies move this far (m) along the Battloid's facing: ahead while it is winning, back while the foe is. */
	readonly push: number;
	/** The Battloid's sideways shake (m, across its facing); the foe's is the other way. */
	readonly shake: number;
	/** The Battloid's twist (radians about up); the foe's is the other way. */
	readonly twist: number;
}

/**
 * The strain of a grip `ms` in (#2418): pushback from who is winning (the
 * ring's fill), shaking and twisting hardest when it is even. Pure of the
 * grip and its time, so it looks the same twice. `ease` (0..1) scales the
 * motion (0: none, for reduced motion).
 */
export function gripStrain(grip: Grip, ms: number, tuning: GrappleTuning, ease = 1): Strain {
	const s = GRAPPLE_STRAIN;
	const hands = gripHands({ ...grip, ms }, tuning);
	const lead = clamp(grip.fill, 0, 1) * 2 - 1;
	const effort = hands * (1 - 0.5 * Math.abs(lead)) * clamp(ease, 0, 1);
	const t = ms / 1000;
	const beat =
		0.65 * Math.sin(2 * Math.PI * s.shakeHz[0] * t) +
		0.35 * Math.sin(2 * Math.PI * s.shakeHz[1] * t + 1.3);
	return {
		push: s.push * lead * hands * clamp(ease, 0, 1),
		shake: s.shake * effort * beat,
		twist: s.twist * effort * Math.sin(2 * Math.PI * s.twistHz * t)
	};
}
