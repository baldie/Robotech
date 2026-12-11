/**
 * Battloid grapples a battle pod (#703, slice 4 of #689). David: "Battloid
 * mode is the full expression of having transformed ... grappling with an
 * intruder". Up close, a Regult on its legs in front of a Battloid on its
 * feet, the one context button (G, the pad's B, the on-screen button) reads
 * **Grapple**. One press plays the whole wrestle:
 *
 * 1. **Grip**: the free left hand goes to the pod's body; the pod stops dead,
 *    turned to face the machine that has it.
 * 2. **Shove**: the Battloid drives it back a few metres; it rocks back on its legs.
 * 3. **Hold**: pinned there, straining.
 * 4. **Sweep**: a kick knocks its legs out from under it, and it goes over
 *    backward onto its egg, legs in the air. The fall costs it some health
 *    (never the last of it: the guns finish it).
 *
 * Down, it lies there kicking for `downMs`, then rights itself over `upMs`.
 * Held, down or getting up, it **can't act**: core/run steps a gripped pod
 * here (`stepGripped`) instead of by its rules or its learned mind (#616), so
 * neither ever sees it until it is on its feet again, and then it has you.
 *
 * Moving, firing, or no longer a Battloid on its feet cancels the grapple
 * cleanly: a pod not yet down is let go, and settles back onto its legs (the
 * `up` phase, from wherever the shove had it). A pod already down stays down.
 *
 * Behind Options > Experimental (`?grapple=on`, #255) until David has played
 * it. Every number is a taste guess (pacing, silhouettes), logged in Taste.md.
 * Engine-free.
 */
import type { Box } from '../collision/proxy';
import { isDown } from '../combat/damage';
import type { Lead } from '../guide/lead';
import type { InputIntent } from '../input/intent';
import { smoothstep, type Vec3 } from '../math';
import { canKneel, moving } from './cover';
import type { ModeState } from './mode';
import type { ReachTuning } from './reach';

export interface GrappleTuning {
	/** How near (m, level) the pod's body centre must be to the pivot to be grabbed: an arm, a lean and its own radius. */
	readonly range: number;
	/** Within this many degrees of the nose: the one in front is what Use takes (David). */
	readonly facing: number;
	/** Its soles within this many metres of the Battloid's, up or down: on the same street. */
	readonly level: number;
	/** The pod's body, a ball this wide (m): where the hand lands short of its centre. */
	readonly radius: number;
	/** Ms: the hand out to it, the shove, the hold, and the sweep that takes its legs. */
	readonly gripMs: number;
	readonly shoveMs: number;
	readonly holdMs: number;
	readonly sweepMs: number;
	/** Metres the shove drives it back, and further back as it falls. */
	readonly push: number;
	readonly fallBack: number;
	/** Radians it rocks back under the shove, and lies back once down (a right angle is flat). */
	readonly rock: number;
	readonly lie: number;
	/** Down, its body's centre this high (m) over the street: the egg on the ground. */
	readonly rest: number;
	/** Its legs knocked out: each thigh swung up this far (rad), each shank this far. */
	readonly legsUp: number;
	readonly kneesBent: number;
	/** Down, its legs kick this far (rad) this often (Hz). */
	readonly kick: number;
	readonly kickHz: number;
	/** Ms it lies there, then ms it takes to get back on its legs. */
	readonly downMs: number;
	readonly upMs: number;
	/** What the fall takes off it, in hits of 1 (core/combat/damage): never the last. */
	readonly fall: number;
	/** The Battloid's kick that takes its legs: the right leg's swing forward (rad, core/guardian Gait). */
	readonly sweepKick: number;
}

export const defaultGrappleTuning: GrappleTuning = {
	range: 15,
	facing: 40,
	level: 3,
	radius: 4.2,
	gripMs: 350,
	shoveMs: 450,
	holdMs: 500,
	sweepMs: 650,
	push: 3,
	fallBack: 2.5,
	rock: 0.3,
	lie: 1.45,
	rest: 4.5,
	legsUp: 1.5,
	kneesBent: 0.5,
	kick: 0.35,
	kickHz: 1.6,
	downMs: 3500,
	upMs: 1100,
	fall: 2,
	sweepKick: 0.7
};

/** `?grapple=on` (#703): the Experimental switch's word. Off unless it says on. */
export function pickGrapple(search: string): boolean {
	const raw = new URLSearchParams(search).get('grapple')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/** The whole wrestle, press to the pod on its back, ms. */
export const grappleMs = (t: GrappleTuning): number => t.gripMs + t.shoveMs + t.holdMs + t.sweepMs;

/** A grapple under way, on the player's side: which foe (core/run foesOf's index) and ms since the press. */
export interface GrappleState {
	readonly foe: number;
	readonly ms: number;
}

/**
 * A pod in a Battloid's hands, on its back, or getting up (on the Lead).
 * `held` is timed by the player's grapple (the same ms); `down` and `up` by
 * the pod's own step.
 */
export interface Grip {
	readonly phase: 'held' | 'down' | 'up';
	readonly ms: number;
	/** The street under it when it was grabbed (m). */
	readonly street: number;
	/** Its body's centre when grabbed; the shove and the fall go from here. */
	readonly at: Vec3;
	/** Level, unit: from the Battloid to it, the way it is shoved and falls. */
	readonly toward: { readonly x: number; readonly z: number };
	/** Its body's centre over its soles standing (its walker's `stand`). */
	readonly stand: number;
	/** Getting up: the pose it gets up from. */
	readonly from?: GripPose;
}

/** Where a gripped pod's body is and how it lies. */
export interface GripPose {
	/** Metres back along `toward` from where it was grabbed. */
	readonly push: number;
	/** Metres its body has dropped from standing. */
	readonly drop: number;
	/** Radians tipped back (0 upright, `lie` on its back). */
	readonly tilt: number;
	/** 0..1: how far its legs are knocked out from under it. */
	readonly out: number;
}

const UPRIGHT: GripPose = { push: 0, drop: 0, tilt: 0, out: 0 };

/** Held, down or getting up: it can't act. */
export const gripped = (lead: Lead | null | undefined): boolean => !!lead?.grip;

/** What the context button grapples now: which foe, and how far its body's near side is (m, level). */
export interface GrappleOffer {
	readonly foe: number;
	readonly gap: number;
}

/**
 * Whether anything solid stands between `a` and `b` on plan, between `low`
 * and `high` over the street: a wall between the hands and the pod.
 */
function blocked(boxes: readonly Box[], a: Vec3, b: Vec3, low: number, high: number): boolean {
	const dx = b.x - a.x;
	const dz = b.z - a.z;
	for (const box of boxes) {
		const c = box.center;
		const h = box.half;
		// Level boxes only matter here; a turned one is taken at its widest.
		const r = Math.hypot(h.x, h.z);
		const rx = box.orientation.y === 0 ? h.x : r;
		const rz = box.orientation.y === 0 ? h.z : r;
		if (c.y + h.y < low || c.y - h.y > high) continue;
		let t0 = 0;
		let t1 = 1;
		const slab = (p: number, d: number, lo: number, hi: number): boolean => {
			if (Math.abs(d) < 1e-9) return p >= lo && p <= hi;
			let u0 = (lo - p) / d;
			let u1 = (hi - p) / d;
			if (u0 > u1) [u0, u1] = [u1, u0];
			t0 = Math.max(t0, u0);
			t1 = Math.min(t1, u1);
			return t0 <= t1;
		};
		if (slab(a.x, dx, c.x - rx, c.x + rx) && slab(a.z, dz, c.z - rz, c.z + rz)) return true;
	}
	return false;
}

/**
 * The context button's grapple offer (#703) for a machine whose pivot is at
 * `at`, soles at `soles`, facing `forward`: of `foes` (core/run foesOf, null
 * for one out of the fight), the grabbable one (`can`: a Regult on its legs)
 * most nearly in front (facing wins; the nearer of two as nearly in front),
 * within `range` and the facing cone, on the same street, with nothing in
 * `boxes` between. Null when it is not a Battloid on its feet, is in cover,
 * reaching or already grappling.
 */
export function grappleOffer(
	mode: ModeState | null,
	at: Vec3,
	soles: number,
	forward: Vec3,
	foes: readonly (Lead | null)[],
	can: (foe: Lead) => boolean,
	boxes: readonly Box[],
	tuning: GrappleTuning | null | undefined
): GrappleOffer | null {
	if (!tuning || !canKneel(mode) || mode!.cover || mode!.reach || mode!.grapple) return null;
	const flat = Math.hypot(forward.x, forward.z);
	if (flat < 1e-6) return null;
	const fx = forward.x / flat;
	const fz = forward.z / flat;
	const cos = Math.cos((tuning.facing * Math.PI) / 180);
	let best: GrappleOffer | null = null;
	let bestCos = -Infinity;
	let bestD = Infinity;
	foes.forEach((foe, i) => {
		if (!foe || foe.grip || isDown(foe.health) || !foe.walker?.grounded || !can(foe)) return;
		const street = foe.position.y - foe.walker.stand;
		if (Math.abs(street - soles) > tuning.level) return;
		const dx = foe.position.x - at.x;
		const dz = foe.position.z - at.z;
		const d = Math.hypot(dx, dz);
		if (d > tuning.range) return;
		const c = d < 1e-6 ? 1 : (dx * fx + dz * fz) / d;
		if (c < cos) return;
		// The hands go in at its body's height: a wall in the way stops them.
		const hand = { x: foe.position.x, y: foe.position.y, z: foe.position.z };
		if (blocked(boxes, at, hand, soles + 2, foe.position.y)) return;
		if (c > bestCos + 0.02 || (Math.abs(c - bestCos) <= 0.02 && d < bestD)) {
			best = { foe: i, gap: Math.max(0, d - tuning.radius) };
			bestCos = c;
			bestD = d;
		}
	});
	return best;
}

/** The mode with no grapple under way. */
function withoutGrapple(mode: ModeState): ModeState {
	const out: { -readonly [K in keyof ModeState]: ModeState[K] } = { ...mode };
	delete out.grapple;
	return out;
}

/** What a step of the grapple did. */
export interface GrappleStep {
	readonly mode: ModeState;
	/** It took hold this step: the press. */
	readonly grabbed: number | null;
	/** The sweep landed it on its back this step. */
	readonly felled: number | null;
	/** Cut short before it went down: let go of this foe. */
	readonly released: number | null;
}

/**
 * The grapple after a step's input (#703): a press with an offer takes hold;
 * moving, firing, no longer a Battloid on its feet, or the foe no longer
 * holdable (`holdable(foe)`: down, gone) cuts it short; it is over, the pod on
 * its back, `grappleMs` in.
 */
export function stepGrapple(
	mode: ModeState,
	input: {
		readonly press: GrappleOffer | null;
		readonly firing: boolean;
		readonly intent: InputIntent;
		readonly holdable: (foe: number) => boolean;
	},
	dtMs: number,
	tuning: GrappleTuning
): GrappleStep {
	let g = mode.grapple ?? null;
	let grabbed: number | null = null;
	if (!g && input.press && canKneel(mode) && !mode.cover && !mode.reach) {
		g = { foe: input.press.foe, ms: 0 };
		grabbed = g.foe;
	}
	if (!g) return { mode, grabbed: null, felled: null, released: null };
	if (moving(input.intent) || input.firing || !canKneel(mode) || mode.cover || mode.reach) {
		return { mode: withoutGrapple(mode), grabbed: null, felled: null, released: g.foe };
	}
	if (!input.holdable(g.foe)) {
		return { mode: withoutGrapple(mode), grabbed: null, felled: null, released: null };
	}
	const ms = grabbed !== null ? 0 : g.ms + dtMs;
	if (ms >= grappleMs(tuning)) {
		return { mode: withoutGrapple(mode), grabbed, felled: g.foe, released: null };
	}
	return { mode: { ...mode, grapple: { ...g, ms } }, grabbed, felled: null, released: null };
}

const ease = (a: number, b: number, x: number): number => smoothstep(a, b, x);

/** The pod in the Battloid's hands, `ms` after the press: gripped, shoved, held, swept. */
export function heldPose(ms: number, t: GrappleTuning): GripPose {
	const shoved = t.gripMs;
	const holding = shoved + t.shoveMs;
	const sweeping = holding + t.holdMs;
	const k = ease(shoved, holding, ms);
	// Straining in the hold: a small judder back and forth.
	const strain =
		ms > holding && ms < sweeping ? Math.sin(((ms - holding) / 1000) * 2 * Math.PI * 7) * 0.03 : 0;
	if (ms <= sweeping) return { push: t.push * k, drop: 0, tilt: t.rock * k + strain, out: 0 };
	// The sweep: its legs go first, then it falls, faster as it goes.
	const s = Math.min(1, (ms - sweeping) / t.sweepMs);
	const out = smoothstep(0, 0.5, s);
	const fall = s * s;
	return {
		push: t.push + t.fallBack * fall,
		drop: 0,
		tilt: t.rock + (t.lie - t.rock) * fall,
		out
	};
}

/** On its back: legs knocked out, body down. The drop is filled in by gripPose (it is per pod). */
function downPose(t: GrappleTuning): GripPose {
	return { push: t.push + t.fallBack, drop: 0, tilt: t.lie, out: 1 };
}

/** How far its body has dropped (m) at `tilt`, for a pod standing `stand` over its soles. */
const dropAt = (tilt: number, grip: Grip, t: GrappleTuning): number =>
	Math.max(0, grip.stand - t.rest) * Math.min(1, tilt / t.lie) ** 1.5;

/** A gripped pod's pose now (#703): in the hands, on its back, or getting up. */
export function gripPose(grip: Grip, t: GrappleTuning): GripPose {
	let p: GripPose;
	if (grip.phase === 'held') p = heldPose(grip.ms, t);
	else if (grip.phase === 'down') p = downPose(t);
	else {
		const from = grip.from ?? UPRIGHT;
		const k = ease(0, t.upMs, grip.ms);
		p = {
			push: from.push,
			drop: 0,
			tilt: from.tilt * (1 - k),
			out: from.out * (1 - k)
		};
	}
	return { ...p, drop: dropAt(p.tilt, grip, t) };
}

/** Its body's centre for `pose`. */
export function gripBody(grip: Grip, pose: GripPose): Vec3 {
	return {
		x: grip.at.x + grip.toward.x * pose.push,
		y: grip.street + grip.stand - pose.drop,
		z: grip.at.z + grip.toward.z * pose.push
	};
}

/** A Quat that turns +z to face level direction (x, z). */
function facingQuat(x: number, z: number) {
	const yaw = Math.atan2(x, z);
	return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

/**
 * A pod taken hold of by a Battloid whose pivot is at `by` (#703): stopped
 * dead, turned to face it. `held` from here, timed by the player's grapple.
 */
export function startGrip(foe: Lead, by: Vec3): Lead {
	const stand = foe.walker?.stand ?? 0;
	const dx = foe.position.x - by.x;
	const dz = foe.position.z - by.z;
	const d = Math.hypot(dx, dz);
	const toward = d > 1e-6 ? { x: dx / d, z: dz / d } : { x: 0, z: 1 };
	return {
		...foe,
		before: foe.position,
		moving: false,
		orientation: facingQuat(-toward.x, -toward.z),
		grip: {
			phase: 'held',
			ms: 0,
			street: foe.position.y - stand,
			at: foe.position,
			toward,
			stand
		}
	};
}

/** A held pod, `ms` into the grapple: where the shove has it. */
export function holdGrip(foe: Lead, ms: number, t: GrappleTuning): Lead {
	const grip = foe.grip;
	if (!grip || grip.phase !== 'held') return foe;
	const next = { ...grip, ms };
	return {
		...foe,
		before: foe.position,
		moving: false,
		position: gripBody(next, gripPose(next, t)),
		grip: next
	};
}

/** Let go before it went down: it settles back onto its legs from where the shove had it. */
export function releaseGrip(foe: Lead, t: GrappleTuning): Lead {
	const grip = foe.grip;
	if (!grip || grip.phase !== 'held') return foe;
	return { ...foe, grip: { ...grip, phase: 'up', ms: 0, from: gripPose(grip, t) } };
}

/** The sweep landed (#703): on its back, and the fall costs it `fall`, never the last of it. */
export function fellGrip(foe: Lead, t: GrappleTuning): Lead {
	const grip = foe.grip;
	if (!grip) return foe;
	const down: Grip = { ...grip, phase: 'down', ms: 0 };
	const left = Math.max(Math.min(1, foe.health.left), foe.health.left - t.fall);
	return {
		...foe,
		before: foe.position,
		position: gripBody(down, gripPose(down, t)),
		moving: false,
		health: left === foe.health.left ? foe.health : { ...foe.health, left },
		grip: down
	};
}

/**
 * One step of a gripped pod (#703), in place of its rules or its mind: held,
 * it stays where the hands have it; down, it lies there kicking; then it gets
 * up, and on its legs again (`risen`) it is itself, its grip gone.
 */
export function stepGripped(
	foe: Lead,
	dtMs: number,
	t: GrappleTuning
): { lead: Lead; risen: boolean } {
	const grip = foe.grip;
	if (!grip) return { lead: foe, risen: false };
	if (grip.phase === 'held') return { lead: { ...foe, moving: false }, risen: false };
	const ms = grip.ms + dtMs;
	let next: Grip;
	if (grip.phase === 'down') {
		next = ms >= t.downMs ? { ...grip, phase: 'up', ms: 0, from: downPose(t) } : { ...grip, ms };
	} else if (ms >= t.upMs) {
		const pose = gripPose({ ...grip, ms: t.upMs }, t);
		const lead: Lead = {
			...foe,
			before: foe.position,
			moving: false,
			position: gripBody(grip, pose)
		};
		delete (lead as { grip?: Grip | null }).grip;
		return { lead, risen: true };
	} else next = { ...grip, ms };
	return {
		lead: {
			...foe,
			before: foe.position,
			moving: false,
			position: gripBody(next, gripPose(next, t)),
			grip: next
		},
		risen: false
	};
}

/** How far out the Battloid's left arm is (#703), 0 at its side .. 1 on the pod: out, held through the shove and the hold, let go as it falls. */
export function grappleArm(ms: number, t: GrappleTuning): number {
	const sweeping = t.gripMs + t.shoveMs + t.holdMs;
	if (ms <= sweeping) return ease(0, t.gripMs, ms);
	return 1 - ease(sweeping, sweeping + t.sweepMs * 0.7, ms);
}

/** Where the left hand goes on a pod whose body is at `body`, for a machine at `at`: the near side of its body. */
export function grappleHand(body: Vec3, at: Vec3, t: GrappleTuning): Vec3 {
	const dx = body.x - at.x;
	const dz = body.z - at.z;
	const d = Math.hypot(dx, dz);
	if (d < 1e-6) return body;
	const k = Math.min(t.radius * 0.8, d) / d;
	return { x: body.x - dx * k, y: body.y - 1, z: body.z - dz * k };
}

/**
 * How far the body leans in after the hand (#703), metres along the nose: what
 * the arm alone falls short of `hand` by, up to the reach's `lean`, eased
 * with the arm (`arm`, 0..1). The shoulder and the arm are the reach's (#701).
 */
export function grappleLean(
	hand: Vec3,
	at: Vec3,
	soles: number,
	forward: Vec3,
	arm: number,
	reach: ReachTuning
): number {
	const flat = Math.hypot(forward.x, forward.z);
	if (flat < 1e-6 || arm <= 0) return 0;
	const ahead = ((hand.x - at.x) * forward.x + (hand.z - at.z) * forward.z) / flat;
	const s = reach.shoulder;
	const drop = soles + s.stand - hand.y;
	const out = s.ahead + Math.sqrt(Math.max(0, reach.armLength ** 2 - drop ** 2));
	return Math.min(Math.max(ahead - out, 0), reach.lean) * arm;
}

/** The Battloid's right leg kicks forward in the sweep (#703): its swing, rad, on top of the walk. */
export function grappleKick(ms: number, t: GrappleTuning): number {
	const sweeping = t.gripMs + t.shoveMs + t.holdMs;
	if (ms < sweeping - 150 || ms > sweeping + t.sweepMs) return 0;
	// Drawn back a beat, then the sweep forward, then home.
	const k = (ms - (sweeping - 150)) / (t.sweepMs + 150);
	return (
		t.sweepKick * Math.sin(k * Math.PI * 2 - 0.6) * (k < 0.15 ? 0.4 : 1) * Math.sin(k * Math.PI)
	);
}

/**
 * A gripped pod's legs (#703), on top of its stance `turns` (core/foes/podGait
 * PodPose, `[thighA, shankA, footA, thighB, shankB, footB]`): knocked out
 * from under it, up in the air, kicking while it lies there. Writes into `turns`.
 */
export function gripLegs(turns: number[], grip: Grip, t: GrappleTuning): void {
	const pose = gripPose(grip, t);
	const out = pose.out;
	if (out <= 0) return;
	const down = grip.phase === 'down' ? Math.min(1, grip.ms / 300) : 0;
	const secs = grip.ms / 1000;
	for (const side of [0, 1] as const) {
		const at = side * 3;
		const kick = down * t.kick * Math.sin(secs * 2 * Math.PI * t.kickHz + side * Math.PI);
		turns[at] = turns[at]! * (1 - out) + (t.legsUp + kick) * out;
		turns[at + 1] = turns[at + 1]! * (1 - out) + (t.kneesBent - kick * 0.8) * out;
		turns[at + 2] = turns[at + 2]! * (1 - out) + 0.3 * out;
	}
}
