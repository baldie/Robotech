/**
 * The Veritech on its feet carries its own weight (#4078; David, 2026-12-30, on
 * each: "Yes", and on the legs "Definitely yes"): a Battloid tips forward as it
 * sets off, rocks back as it stops and leans into a strafe, its legs step the
 * way it goes, and a Guardian skimming on its thrusters dips its nose as it
 * speeds up, lifts it as it brakes and trails its legs. No arm swings: "it's
 * more soldier-like to keep your upper torso and arms kind of ready for battle".
 *
 * View only: worked out from how it moves, on the sim clock, for the player's
 * own (main.ts) and for other players' (mp/remoteCraftGait) alike. The model
 * leans whole, over its soles, so nothing in it moves against its pivot and the
 * merged draws hold (craftPose); an aim is solved in the leaned frame, so the
 * barrel still points where the player does.
 */
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Gait } from '../core/guardian/guardian';
import { defaultGuardianTuning, type GuardianTuning, type ModeState } from '../core/guardian/mode';
import { approach, clamp } from '../core/math';
import type { FootAt } from './battloidMoves';

const DEG = Math.PI / 180;

/** Taste guesses (silhouettes), not yet seen by David. */
export const WEIGHT = {
	/** Seconds the body's own speed lags the feet's: the gap between the two is what tips it. */
	lag: 0.25,
	/** Battloid: radians it tips at most as it speeds up or slows, how much speed (m/s) in hand does most of it, and what it keeps at a steady walk. */
	battloid: { tip: 5 * DEG, side: 2 * DEG, per: 5, walk: 1.5 * DEG, strafe: 2.5 * DEG },
	/** Guardian on its thrusters: the nose, and the legs back at the hip and on from there at the knee. */
	guardian: { tip: 10 * DEG, per: 6, cruise: 3 * DEG, hip: 0.55, knee: 0.15 },
	/** Seconds the legs take to come round to a new way of going. */
	way: 0.12,
	/** Seconds the lean takes to come and go when it leaves its feet, kneels or needs its hands. */
	ease: 0.15,
	/** Seconds that take the edge off a lean as it starts. */
	soft: 0.07,
	/** Seconds to settle onto the thrusters, and off them. */
	skim: 0.2,
	/** m/s still in hand at which a Guardian that let go of boost is braking, not yet walking. */
	braking: 2,
	/** A sideways step: radians each leg goes out and in, about this far out. In, the feet stop short of each other. */
	step: 0.2,
	apart: 0.05,
	/** The foot that travels comes up, sideways and backward: turns at the hip and the knee. */
	lift: { hip: 0.6, knee: 0.93 },
	/** How much of the walk's drop onto each footfall a sideways step keeps: its legs spread less. */
	bob: 0.3
} as const;

/** How the machine moves this frame, its speeds along and across the way its body faces. */
export interface WeightCue {
	/** m/s, + ahead. */
	readonly ahead: number;
	/** m/s, + right. */
	readonly side: number;
	/** 0..1: how much of the walk shows. */
	readonly walk: number;
	/** 0 Guardian .. 1 Battloid. */
	readonly stand: number;
	/** Its feet are on something. */
	readonly grounded: boolean;
	/** The foot thrusters are held. */
	readonly boost: boolean;
	/** Transforming to or from a Fighter, kneeling, or a hand on something: it does not lean. */
	readonly busy: boolean;
	readonly dtMs: number;
}

export interface Weight {
	/** The speed its body has caught up with, m/s. */
	readonly slow: { readonly ahead: number; readonly side: number };
	/** Which way its legs go: a unit of length once settled. */
	readonly way: { readonly ahead: number; readonly side: number };
	/** 0..1: how much of a Battloid's lean shows. */
	readonly lean: number;
	/** 0..1: how far onto its thrusters a Guardian is. */
	readonly skim: number;
	/** Radians, + nose down, and + to the right. */
	readonly pitch: number;
	readonly roll: number;
	/** Metres under the pivot it leans about: a Battloid's soles. */
	readonly about: number;
}

export const UPRIGHT: Weight = {
	slow: { ahead: 0, side: 0 },
	way: { ahead: 1, side: 0 },
	lean: 0,
	skim: 0,
	pitch: 0,
	roll: 0,
	about: 0
};

/** `now` toward `to`, and there exactly once close: the merges wait on a pose that holds. */
const settle = (now: number, to: number, dtMs: number, tau: number) => {
	const next = approach(now, to, dtMs, tau);
	return Math.abs(to - next) < 1e-3 ? to : next;
};

/** The weight a frame on. */
export function stepWeight(
	was: Weight,
	cue: WeightCue,
	tuning: GuardianTuning = defaultGuardianTuning
): Weight {
	const { ahead, side, stand, dtMs } = cue;
	if (!(dtMs > 0)) return was;
	const speed = Math.hypot(ahead, side);
	const slow = {
		ahead: approach(was.slow.ahead, ahead, dtMs, WEIGHT.lag),
		side: approach(was.slow.side, side, dtMs, WEIGHT.lag)
	};
	// Turning on the spot, or standing, its legs are set to step ahead. As a walk fades out they keep its way.
	const fading = cue.walk > 0.02 && cue.walk < 0.97;
	const to =
		speed > 0.5 ? { ahead: ahead / speed, side: side / speed } : fading ? was.way : UPRIGHT.way;
	const way = {
		ahead: settle(was.way.ahead, to.ahead, dtMs, WEIGHT.way),
		side: settle(was.way.side, to.side, dtMs, WEIGHT.way)
	};
	const lean = settle(was.lean, cue.grounded && !cue.busy ? 1 : 0, dtMs, WEIGHT.ease);
	const skimming =
		!cue.busy &&
		stand <= 0 &&
		(cue.boost || (was.skim > 0.3 && Math.hypot(slow.ahead, slow.side) - speed > WEIGHT.braking));
	const skim = settle(was.skim, skimming ? 1 : 0, dtMs, WEIGHT.skim);
	const b = WEIGHT.battloid;
	const g = WEIGHT.guardian;
	const up = lean * stand;
	const down = skim * (1 - stand);
	const share = (v: number, full: number) => clamp(v / full, -1, 1);
	const gain = ahead - slow.ahead;
	const pitch =
		up * (b.tip * Math.tanh(gain / b.per) + b.walk * share(ahead, tuning.battloid.walkSpeed)) +
		down * (g.tip * Math.tanh(gain / g.per) + g.cruise * share(ahead, tuning.dashSpeed));
	// Only a Battloid, and only a lean: a Guardian never rolls.
	const roll =
		up *
		(b.side * Math.tanh((side - slow.side) / b.per) +
			b.strafe * share(side, tuning.battloid.strafeSpeed));
	return {
		slow,
		way,
		lean,
		skim,
		pitch: settle(was.pitch, pitch, dtMs, WEIGHT.soft),
		roll: settle(was.roll, roll, dtMs, WEIGHT.soft),
		about: tuning.battloid.footHeight * stand
	};
}

/** The walk as it is drawn: core's gait, turned the way the machine goes, and how the body carries it. */
export interface CarriedGait extends Gait {
	/** Both legs out from under the body, radians: negative, in. */
	readonly out?: number;
	/** How far (0..1) each foot is off the street. */
	readonly lift?: { readonly right: number; readonly left: number };
	/** 0..1: a Guardian's legs trailing. */
	readonly trail?: number;
	/** `sink`: metres the whole of it is down (#4079). */
	readonly lean?: Pick<Weight, 'pitch' | 'roll' | 'about'> & { readonly sink?: number };
	/** A Battloid's knees bent (#4079, ./battloidMoves): metres its hips are down over its feet, and each foot off its place. */
	readonly bend?: { readonly sink: number; readonly right: FootAt; readonly left: FootAt };
	/** 0..1: how firmly each foot keeps its place on the street (#4347, ./plantedFeet). */
	readonly planted?: number;
	/** Destroyed (#4079): 0..1 down on its knee, and radians its head hangs. */
	readonly fall?: { readonly knee: number; readonly nod: number };
}

/**
 * `gait` at the walk's phase `stride`, `amount` (0..1) of it showing, as
 * `weight` carries it. Straight ahead, a Battloid's legs are core's own; a
 * Guardian's always are.
 */
export function carriedGait(
	gait: Gait,
	stride: number,
	amount: number,
	stand: number,
	weight: Weight
): CarriedGait {
	const lean = weight.pitch === 0 && weight.roll === 0 ? undefined : weight;
	const trail = weight.skim * (1 - stand);
	const body = { ...(lean && { lean }), ...(trail > 0 && { trail }) };
	const turned = 1 - weight.way.ahead;
	if (amount <= 0 || stand <= 0 || (turned === 0 && weight.way.side === 0))
		return { ...gait, ...body };
	const { side } = weight.way;
	const phase = Math.PI * stride;
	const along = 1 - stand * turned;
	const k = amount * stand;
	// A positive swing carries the foot back, so the right foot travels while the sine is up.
	const s = Math.sin(phase);
	const up = k * Math.min(1, turned) * s * s;
	return {
		right: gait.right * along,
		left: gait.left * along,
		bob: gait.bob * (1 - stand * Math.min(1, Math.abs(side)) * (1 - WEIGHT.bob)),
		// The two feet are half a cycle apart, so going sideways they part and meet.
		out: k * (WEIGHT.apart * Math.abs(side) - WEIGHT.step * side * Math.cos(phase)),
		lift: { right: s > 0 ? up : 0, left: s < 0 ? up : 0 },
		...body
	};
}

/** What the player's own machine does this frame, `turn` radians to the right of its heading as drawn (#397). */
export function weightCue(
	mode: ModeState,
	speed: number,
	boost: boolean,
	turn: number,
	dtMs: number
): WeightCue {
	const side = mode.side ?? 0;
	const cos = Math.cos(turn);
	const sin = Math.sin(turn);
	return {
		ahead: speed * cos + side * sin,
		side: side * cos - speed * sin,
		walk: mode.gait,
		stand: mode.stand,
		grounded: mode.grounded,
		boost,
		busy:
			mode.form === 'fighter' ||
			mode.progress < 1 ||
			(mode.crouch ?? 0) > 0 ||
			!!(mode.reach || mode.grip || mode.carry || mode.threw),
		dtMs
	};
}

const tipQ = new Quaternion();
const rollQ = new Quaternion();
const at = new Vector3();

/** Leans the model's `node`, which turns it by `alignment` under its pivot, over the point it leans about. */
export function leanOver(
	node: TransformNode,
	alignment: { readonly x: number; readonly y: number; readonly z: number; readonly w: number },
	lean: CarriedGait['lean']
): void {
	const q = node.rotationQuaternion!;
	q.set(alignment.x, alignment.y, alignment.z, alignment.w);
	node.position.setAll(0);
	if (!lean) return;
	// The flight frame: nose +z, right +x.
	Quaternion.RotationAxisToRef(Vector3.Right(), lean.pitch, tipQ);
	Quaternion.RotationAxisToRef(Vector3.Forward(), -lean.roll, rollQ);
	rollQ.multiplyInPlace(tipQ);
	rollQ.multiplyToRef(q, q);
	at.copyFromFloats(0, -lean.about, 0).rotateByQuaternionToRef(rollQ, at);
	node.position.copyFromFloats(-at.x, -lean.about - at.y - (lean.sink ?? 0), -at.z);
}

/** `?weight=off` (#4078): `view`, the kill switch: upright, and walking ahead whichever way it goes, as before. */
export function pickWeight(search: string): boolean {
	const raw = new URLSearchParams(search).get('weight')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
