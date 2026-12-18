/**
 * The green Queadluun-Rau's body and limbs follow its thrust (#2045).
 *
 * David, 2026-12-18: "it doesn't need to walk it can stay in the air the
 * whole time, but the legs need to move around based on the thrusts. right
 * now it seems to be tilted forward at 45 degrees and it just stays that way".
 *
 * The power armour's model (`public/assets/meltrandi`, the craft `queadluun`)
 * is one scan with no joints. render/rauRig cuts it at load into a body and,
 * each side, an upper arm, a forearm, a thigh, a shank and a foot, by where
 * each vertex sits (`rauPartOf`), the pods' way (#653, render/podRig), and
 * turns those parts about their joints. Nothing here moves the foe: its AI,
 * targets and paths are as they were. This is only how it carries itself.
 *
 * - **Its thrust, from its record.** Each fixed step reads the foe's own
 *   velocity change (where it is, where it was a step back, and its last
 *   velocity, kept here) in its own frame: forward and to its right. The
 *   push it needs is its acceleration plus a share of its speed (it holds a
 *   cruise against the air), the input its thrusters burn on
 *   (core/exhaust/foeThrust). A critically damped spring eases the pose
 *   toward it, so nothing snaps.
 * - **Its attitude.** Near upright at a hover, it pitches forward into
 *   thrust and leans back to brake, and banks into turns and strafes. The
 *   old fixed 70° pitch (craft.ts `alignment`) goes while this is on.
 * - **Its limbs.** The legs trail back under forward thrust and swing
 *   forward to brake, swing out opposite a strafe, and hang loose at a hover
 *   with a slow drift of their own; the arms balance against them, held
 *   steady on the gun while it fires.
 *
 * Deterministic: the drift's phases come from the foe's id, its clock is the
 * sim's. Engine-free; render/rauRig draws it, reading only `rauLook`.
 *
 * Taste call (pacing, silhouettes): every angle and rate is a guess, not yet
 * seen by David (Taste.md).
 */
import { clamp, dot, rotateVector, type Quat, type Vec3 } from '../math';

/** The parts, in bone order: the body, then each side (right, +x, first). */
export const RAU_PARTS = [
	'body',
	'upperArmR',
	'forearmR',
	'thighR',
	'shankR',
	'footR',
	'upperArmL',
	'forearmL',
	'thighL',
	'shankL',
	'footL'
] as const;

export type RauPart = (typeof RAU_PARTS)[number];

/** A side's first part, after the body: right (+x) at 1, left at 6. */
export const SIDE_START = [1, 6] as const;
/** Offsets in a side: its upper arm, forearm, thigh, shank, foot. */
export const UPPER_ARM = 0;
export const FOREARM = 1;
export const THIGH = 2;
export const SHANK = 3;
export const FOOT = 4;

/**
 * Where the scan's limbs meet, measured on the model as Babylon loads it
 * (x mirrored from the glTF, as muzzles.ts reads it): standing upright,
 * facing +z, soles at y = -8.4, arms out and forearms reaching forward to the
 * guns. Each joint is the mean of the vertices in a thin slice where its two
 * parts meet; the right (+x) side's, the left mirrors it (the scan is near
 * symmetric). The cuts: a leg below `hipY`, its shank below the knee and its
 * foot below the ankle; an arm out past `armX` under `armTop` (above it, the
 * shoulder armour stays the body's), its forearm out past the elbow.
 */
export const RAU_RIG = {
	hip: { x: 1.5, y: 0.2, z: -0.4 },
	knee: { x: 1.7, y: -3.6, z: -1.2 },
	ankle: { x: 2.2, y: -6.6, z: -1.0 },
	shoulder: { x: 4.4, y: 3.8, z: -0.6 },
	elbow: { x: 6.0, y: 2.9, z: 0.8 },
	/** A leg below this, m. */
	hipY: 0.2,
	/** An arm out past this, m, under `armTop`. */
	armX: 4.3,
	armTop: 4.4
} as const;

export type RauRig = typeof RAU_RIG;

/** The bone (an index into RAU_PARTS) a vertex at (x, y) on the model belongs to: the cuts need no depth. */
export function rauPartOf(x: number, y: number, rig: RauRig = RAU_RIG): number {
	const side = x >= 0 ? SIDE_START[0] : SIDE_START[1];
	const ax = Math.abs(x);
	if (y < rig.hipY) {
		if (y < rig.ankle.y) return side + FOOT;
		if (y < rig.knee.y) return side + SHANK;
		return side + THIGH;
	}
	if (ax >= rig.armX && y < rig.armTop) return side + (ax >= rig.elbow.x ? FOREARM : UPPER_ARM);
	return 0;
}

/** Each vertex's part, for `positions` (x, y, z runs) on the model as loaded. */
export function rauParts(positions: ArrayLike<number>, rig: RauRig = RAU_RIG): Uint8Array {
	const n = Math.floor(positions.length / 3);
	const out = new Uint8Array(n);
	for (let i = 0; i < n; i++) out[i] = rauPartOf(positions[i * 3]!, positions[i * 3 + 1]!, rig);
	return out;
}

/** A side's joints (0 right, 1 left), x mirrored for the left. */
export function rauJoints(side: 0 | 1, rig: RauRig = RAU_RIG) {
	const m = side === 0 ? 1 : -1;
	const at = (p: Vec3): Vec3 => ({ x: p.x * m, y: p.y, z: p.z });
	return {
		shoulder: at(rig.shoulder),
		elbow: at(rig.elbow),
		hip: at(rig.hip),
		knee: at(rig.knee),
		ankle: at(rig.ankle)
	};
}

/** How it carries itself. Taste call (pacing, silhouettes): every number a guess. */
export const RAU_MOTION = {
	/** M/s of speed through the air that reads as a full push, and its share of one (the rest is acceleration). */
	speed: 40,
	cruise: 0.5,
	/** M/s² that reads as a full push. */
	accel: 14,
	/** The spring toward its push: rad/s (about 0.6 s to settle), and its top rate, push a second. */
	rate: 5,
	top: 2.5,
	/** ...and toward its aim when it fires. */
	aimRate: 9,
	/** Rad, nose down: its lean at a hover, and how much further full forward and full braking take it. */
	hover: 0.15,
	forward: 0.85,
	back: 0.45,
	/** Rad: its bank at a full strafe or turn. */
	bank: 0.5,
	legs: {
		/** Rad back at full forward push, and forward at full braking. */
		trail: 0.6,
		swing: 0.45,
		/** Rad out, opposite a full strafe; and their splay at a hover. */
		spread: 0.3,
		splay: 0.05,
		/** Knees: bent this much at a hover, more under forward push and braking. */
		knee: 0.12,
		kneeTrail: 0.35,
		kneeBrake: 0.15,
		/** Feet: toes down at a hover, more under forward push. */
		foot: 0.06,
		footTrail: 0.3
	},
	arms: {
		/** Rad: the arms forward against the legs at full push, back at full braking. */
		balance: 0.35,
		/** Rad: against the bank of a full strafe, the low side's arm lifted. */
		spread: 0.22,
		/** Rad: the forearms up under forward push. */
		elbow: 0.3
	},
	/** The idle drift: rad at a hover (fading under push), and its periods, ms. */
	drift: 0.07,
	periods: [2900, 3700, 4300] as const
};

export type RauMotion = typeof RAU_MOTION;

/** A foe's push and pose in the making (#2045): on its record, stepped on the fixed tick. */
export interface RauPose {
	/** Its velocity last step, m/s, in the world. */
	readonly v: Vec3;
	/** Its push, -1 to 1: forward (+) or braking, and to its right (+) or left; and their rates, a second. */
	readonly push: { readonly f: number; readonly s: number };
	readonly rate: { readonly f: number; readonly s: number };
	/** How steady its gun arm is held, 0 to 1: 1 while it fires. */
	readonly aim: number;
	/** The same a step back, to draw it between steps. */
	readonly was: { readonly f: number; readonly s: number; readonly aim: number };
	/** Ms on its own clock, for the drift. */
	readonly ms: number;
	/** Its drift's phases (from its id), so a wave does not hang in step. */
	readonly seed: number;
}

/** What a step of its pose reads off the foe's record. */
export interface RauSense {
	readonly position: Vec3;
	readonly before: Vec3;
	readonly orientation: Quat;
	/** It is firing this step (a burst under way). */
	readonly firing: boolean;
}

/** A fresh pose at a hover: its velocity this step's, so the first push is not a jolt. */
function fresh(v: Vec3, salt: number): RauPose {
	return {
		v,
		push: { f: 0, s: 0 },
		rate: { f: 0, s: 0 },
		aim: 0,
		was: { f: 0, s: 0, aim: 0 },
		ms: 0,
		seed: (Math.imul(salt | 0, 2654435761) >>> 0) / 4294967296
	};
}

/** A critically damped spring toward `goal`, no faster than `top`. */
function spring(at: number, rate: number, goal: number, w: number, top: number, dt: number) {
	let r = rate + (w * w * (goal - at) - 2 * w * rate) * dt;
	r = clamp(r, -top, top);
	return { at: clamp(at + r * dt, -1, 1), rate: r };
}

/**
 * One fixed step of its pose. `pose` null: it starts at a hover, its drift
 * seeded by `salt` (the foe's id). Reads only the foe's own record.
 */
export function stepRauPose(
	pose: RauPose | null | undefined,
	sense: RauSense,
	dtMs: number,
	t: RauMotion = RAU_MOTION,
	salt = 0
): RauPose {
	const dt = dtMs / 1000;
	const v =
		dt > 0
			? {
					x: (sense.position.x - sense.before.x) / dt,
					y: (sense.position.y - sense.before.y) / dt,
					z: (sense.position.z - sense.before.z) / dt
				}
			: { x: 0, y: 0, z: 0 };
	const p = pose ?? fresh(v, salt);
	const a =
		dt > 0
			? { x: (v.x - p.v.x) / dt, y: (v.y - p.v.y) / dt, z: (v.z - p.v.z) / dt }
			: { x: 0, y: 0, z: 0 };
	// Its own frame: forward (+z) and right (+x).
	const fwd = rotateVector(sense.orientation, { x: 0, y: 0, z: 1 });
	const right = rotateVector(sense.orientation, { x: 1, y: 0, z: 0 });
	const want = (axis: Vec3) =>
		clamp((dot(v, axis) / t.speed) * t.cruise + dot(a, axis) / t.accel, -1, 1);
	const f = spring(p.push.f, p.rate.f, want(fwd), t.rate, t.top, dt);
	const s = spring(p.push.s, p.rate.s, want(right), t.rate, t.top, dt);
	const k = 1 - Math.exp(-t.aimRate * dt);
	const aim = p.aim + ((sense.firing ? 1 : 0) - p.aim) * k;
	return {
		v,
		push: { f: f.at, s: s.at },
		rate: { f: f.rate, s: s.rate },
		aim,
		was: { f: p.push.f, s: p.push.s, aim: p.aim },
		ms: p.ms + dtMs,
		seed: p.seed
	};
}

/** A part's turn about its joint, rad: `pitch` about the model's x (+ swings what hangs below it back), then `roll` about its z. */
export interface PartTurn {
	pitch: number;
	roll: number;
}

/**
 * What the render reads (#2045): its body's attitude, and each part's turn
 * about its joint, `alpha` of the way through the step.
 *
 * - `pitch`, rad: the body's lean from upright about its x, nose down (+).
 * - `roll`, rad: its bank about its forward; + rolls its head to its left
 *   (-x), so a push to the right banks it at minus.
 * - `parts[i]` for each of RAU_PARTS: thighs, upper arms in the body's frame,
 *   shanks under their thighs, feet under their shanks, forearms under their
 *   upper arms. The body's is none (its attitude is `pitch` and `roll`).
 */
export interface RauLook {
	readonly pitch: number;
	readonly roll: number;
	readonly parts: readonly PartTurn[];
}

/** Its body's attitude for a push `f` forward and `s` to its right: `RauLook`'s pitch and roll. */
function attitudeOf(f: number, s: number, t: RauMotion) {
	return { pitch: t.hover + (f >= 0 ? t.forward * f : t.back * f), roll: -t.bank * s };
}

/** Its body's attitude at the end of the step (`RauLook`'s pitch and roll, alpha 1): what its guns follow. */
export function rauAttitude(pose: RauPose, t: RauMotion = RAU_MOTION) {
	return attitudeOf(pose.push.f, pose.push.s, t);
}

/** Its look `alpha` of the way through a step of `dtMs`. */
export function rauLook(
	pose: RauPose,
	alpha = 1,
	t: RauMotion = RAU_MOTION,
	dtMs = 1000 / 60
): RauLook {
	const lerp = (a: number, b: number) => a + (b - a) * alpha;
	const f = lerp(pose.was.f, pose.push.f);
	const s = lerp(pose.was.s, pose.push.s);
	const aim = lerp(pose.was.aim, pose.aim);
	const ms = pose.ms - dtMs * (1 - alpha);
	const ahead = Math.max(0, f);
	const brake = Math.max(0, -f);
	const { pitch, roll } = attitudeOf(f, s, t);
	// It hangs loosest at a hover: the drift fades as the push grows.
	const loose = t.drift * (1 - 0.7 * Math.min(1, Math.abs(f) + Math.abs(s)));
	const drift = (j: number) => {
		const period = t.periods[j % t.periods.length]!;
		return (
			loose * Math.sin((2 * Math.PI * ms) / period + 2 * Math.PI * ((pose.seed * (j + 3)) % 1))
		);
	};
	const parts: PartTurn[] = RAU_PARTS.map(() => ({ pitch: 0, roll: 0 }));
	const L = t.legs;
	const A = t.arms;
	for (const side of [0, 1] as const) {
		const at = SIDE_START[side];
		const out = side === 0 ? 1 : -1;
		const j = side * 5;
		// The legs: back under push, forward to brake, out opposite a strafe (+ roll swings a leg toward +x).
		const thigh = parts[at + THIGH]!;
		thigh.pitch = L.trail * ahead - L.swing * brake + drift(j);
		thigh.roll = -L.spread * s + out * L.splay + 0.5 * drift(j + 1);
		parts[at + SHANK]!.pitch =
			L.knee + L.kneeTrail * ahead + L.kneeBrake * brake + 0.5 * drift(j + 2);
		parts[at + FOOT]!.pitch = L.foot + L.footTrail * ahead;
		// The arms balance against them and the bank (+ roll lifts the right arm, drops the left);
		// the gun arm held steady while it fires.
		const free = 1 - aim;
		const arm = parts[at + UPPER_ARM]!;
		arm.pitch = (-A.balance * f + 0.6 * drift(j + 3)) * free;
		arm.roll = (A.spread * s + 0.4 * drift(j + 4)) * free;
		parts[at + FOREARM]!.pitch = -A.elbow * ahead * free;
	}
	return { pitch, roll, parts };
}

/**
 * The green Rau's rig (#2045), standard. A `view` switch: `?raurig=off` (or
 * `0`, `false`) brings back the rigid scan at its old fixed pitch. Its pose
 * is stepped in core either way; only the drawing reads this.
 */
export function pickRauRig(search: string): boolean {
	const raw = new URLSearchParams(search).get('raurig')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
