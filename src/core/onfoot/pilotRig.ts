/**
 * The pilot's body on foot (#421): David's helmeted pilot
 * (assets/source/pilot) has a rig and no clips, so its joints are posed here,
 * from the same run cycle the stand-in swung its limbs by (./pilot `stride`,
 * `gait`), with the crouch (#416, down on one knee), the crouch-walk (#521)
 * and the jump.
 *
 * Engine-free. Everything is in the model's own frame, as glTF has it: metres,
 * +y up, the pilot facing +z, its left side on +x, every joint's rest
 * rotation the identity. A rotation is a Hamilton quaternion, as glTF's. The
 * render (render/city/pilotView) hands each joint's rotation to its node and
 * the hips their lift; the loader's root turns it all into the scene's frame.
 *
 * The feet stay on the floor by construction: with every joint turned, the
 * lowest of the soles, toes, heels and knees is found and the hips are moved
 * so it touches y = 0. Off the ground (`air`) they hang from the hips instead.
 *
 * The cycles step the way the pilot moves against the way it faces
 * (`travel`): backing up, the planted foot goes forward under the body;
 * sideways, the feet step out and close, never crossing. The crouch-walk's
 * swing is sized to ./pilot `crouchStrideLength`, so its planted foot keeps
 * pace with the ground rather than skating.
 */
import { approach, clamp, multiply, rotateVector, smoothstep, type Quat, type Vec3 } from '../math';

/** The rig's joints, in the model's skin order. */
export const PILOT_JOINTS = [
	'hips',
	'spine',
	'chest',
	'neck',
	'head',
	'upper_arm_L',
	'lower_arm_L',
	'hand_L',
	'upper_arm_R',
	'lower_arm_R',
	'hand_R',
	'upper_leg_L',
	'lower_leg_L',
	'foot_L',
	'upper_leg_R',
	'lower_leg_R',
	'foot_R',
	'fingers_1_L',
	'fingers_2_L',
	'thumb_L',
	'fingers_1_R',
	'fingers_2_R',
	'thumb_R'
] as const;

export type PilotJoint = (typeof PILOT_JOINTS)[number];

/**
 * Each joint's parent and its rest offset from it (m), as the model has them
 * (assets/source/pilot/pilot.glb; pilotRig.test.ts reads the shipped file and
 * holds this to it). The hips hang from the model's root.
 */
export const PILOT_REST: Readonly<Record<PilotJoint, { parent: PilotJoint | null; at: Vec3 }>> = {
	hips: { parent: null, at: { x: 0, y: 0.98, z: 0 } },
	spine: { parent: 'hips', at: { x: 0, y: 0.1, z: 0 } },
	chest: { parent: 'spine', at: { x: 0, y: 0.14, z: 0 } },
	neck: { parent: 'chest', at: { x: 0, y: 0.25, z: 0 } },
	head: { parent: 'neck', at: { x: 0, y: 0.06, z: 0 } },
	upper_arm_L: { parent: 'chest', at: { x: 0.19, y: 0.2, z: 0 } },
	lower_arm_L: { parent: 'upper_arm_L', at: { x: 0.28, y: 0, z: 0 } },
	hand_L: { parent: 'lower_arm_L', at: { x: 0.26, y: 0, z: 0 } },
	upper_arm_R: { parent: 'chest', at: { x: -0.19, y: 0.2, z: 0 } },
	lower_arm_R: { parent: 'upper_arm_R', at: { x: -0.28, y: 0, z: 0 } },
	hand_R: { parent: 'lower_arm_R', at: { x: -0.26, y: 0, z: 0 } },
	upper_leg_L: { parent: 'hips', at: { x: 0.095, y: -0.06, z: 0 } },
	lower_leg_L: { parent: 'upper_leg_L', at: { x: 0, y: -0.4, z: 0 } },
	foot_L: { parent: 'lower_leg_L', at: { x: 0, y: -0.44, z: 0 } },
	upper_leg_R: { parent: 'hips', at: { x: -0.095, y: -0.06, z: 0 } },
	lower_leg_R: { parent: 'upper_leg_R', at: { x: 0, y: -0.4, z: 0 } },
	foot_R: { parent: 'lower_leg_R', at: { x: 0, y: -0.44, z: 0 } },
	fingers_1_L: { parent: 'hand_L', at: { x: 0.102, y: -0.006, z: 0.002 } },
	fingers_2_L: { parent: 'fingers_1_L', at: { x: 0.034, y: -0.003, z: 0 } },
	thumb_L: { parent: 'hand_L', at: { x: 0.018, y: -0.01, z: 0.04 } },
	fingers_1_R: { parent: 'hand_R', at: { x: -0.102, y: -0.006, z: 0.002 } },
	fingers_2_R: { parent: 'fingers_1_R', at: { x: -0.034, y: -0.003, z: 0 } },
	thumb_R: { parent: 'hand_R', at: { x: -0.018, y: -0.01, z: 0.04 } }
};

/** Where the boot touches the floor, in the foot joint's frame (m): heel and toe, under the sole. */
const SOLE = { y: -0.08, heel: -0.12, toe: 0.2 } as const;
/** A knee pad's reach below the knee joint (m): what touches down kneeling. */
const KNEE = 0.06;

/** What the body is doing, from the pilot (./pilot) and the stage's easing. */
export interface PilotBodyInput {
	/** Footfalls so far, fractional: the cycle's phase. */
	readonly stride: number;
	/** 0 standing .. 1 at a jog and over. */
	readonly gait: number;
	/** 0 standing .. 1 crouched, down on one knee (#416). */
	readonly crouch: number;
	/** 0 on the ground .. 1 in the air (#416), eased by the stage. */
	readonly air: number;
	/** m/s up: a rising jump tucks, a fall reaches for the ground. */
	readonly vy: number;
	/**
	 * 0 still .. 1 moving on the ground (#521), eased by the stage from the
	 * ground speed: crouched, it kneels still and crouch-walks moving. Absent,
	 * it is read from the gait.
	 */
	readonly moving?: number;
	/**
	 * Which way it moves against the way it faces (radians, `travelOf`): 0
	 * ahead, pi/2 to its left, pi behind. Absent reads as ahead.
	 */
	readonly travel?: number;
}

/**
 * The way the ground velocity (`vx`, `vz`, m/s, the scene's frame) points
 * against the heading `facing` (./pilot): 0 ahead, pi/2 to the left, pi
 * behind. Below a walk's slowest it reads as ahead.
 */
export function travelOf(vx: number, vz: number, facing: number): number {
	if (Math.hypot(vx, vz) < 0.2) return 0;
	const along = vx * Math.sin(facing) + vz * Math.cos(facing);
	// The left is against ./pilot rightOf: (cos, -sin) of the heading.
	const left = -(vx * Math.cos(facing) - vz * Math.sin(facing));
	return Math.atan2(left, along);
}

/** How much of each pose the body is in: they sum to one. */
export interface PoseWeights {
	/** On its feet, still or at the run cycle. */
	readonly stand: number;
	/** Crouched and still: down on one knee (#416). */
	readonly kneel: number;
	/** Crouched and moving (#521): low, knees bent, short quick steps. */
	readonly crouchWalk: number;
	/** Off the ground (#416). */
	readonly air: number;
}

/**
 * Without the stage's `moving`: the gait where a crouch starts to walk, and
 * where it walks outright, about 0.15 and 0.9 m/s (gait is pace over the jog,
 * ./pilot). Under it, it kneels.
 */
const CROUCH_MOVES = { from: 0.03, full: 0.17 } as const;

/**
 * Moving is ground speed over `pace` (m/s); the body goes into or out of the
 * crouch-walk over about three `ease` (s): a kneel to a walk is a long way
 * for the legs, and a frame or two of it would be a pop.
 */
export const MOVING = { pace: 0.3, ease: 0.07 } as const;

/** The stage's `moving` (PilotBodyInput) eased a frame on, from the ground velocity (m/s). */
export function easeMoving(moving: number, vx: number, vz: number, dtMs: number): number {
	return approach(moving, Math.hypot(vx, vz) > MOVING.pace ? 1 : 0, dtMs, MOVING.ease);
}

/** The pose for crouch, pace and air: stand, kneel, crouch-walk or jump, and the blends between. */
export function poseWeights(input: PilotBodyInput): PoseWeights {
	const air = clamp(input.air, 0, 1);
	const crouch = clamp(input.crouch, 0, 1);
	const moving = clamp(
		input.moving ?? smoothstep(CROUCH_MOVES.from, CROUCH_MOVES.full, input.gait),
		0,
		1
	);
	const ground = 1 - air;
	return {
		stand: ground * (1 - crouch),
		kneel: ground * crouch * (1 - moving),
		crouchWalk: ground * crouch * moving,
		air
	};
}

export interface PilotBodyPose {
	/** Each driven joint's rotation from rest, in its parent's frame. Joints absent stay at rest. */
	readonly joints: Readonly<Partial<Record<PilotJoint, Quat>>>;
	/** Metres the hips move from rest, in the model's frame: down to keep a foot on the floor. */
	readonly lift: Vec3;
}

const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 };
const about = (axis: 'x' | 'y' | 'z', angle: number): Quat => {
	const s = Math.sin(angle / 2);
	return {
		x: axis === 'x' ? s : 0,
		y: axis === 'y' ? s : 0,
		z: axis === 'z' ? s : 0,
		w: Math.cos(angle / 2)
	};
};

/**
 * The pose as angles (radians), before they become rotations: each a
 * number the three poses (run, kneel, air) blend between.
 *
 * Signs, in the model's frame: a thigh swings forward (+z) as its angle
 * grows, a knee and an elbow bend as theirs do, a foot tips its toes down as
 * its angle grows, the spine leans forward, `drop` lowers an arm from the
 * T-pose, `swing` carries a hanging arm forward, `curl` closes the fingers.
 */
interface Angles {
	lean: number;
	twist: number;
	thighL: number;
	thighR: number;
	/** A thigh swung out to its own side (+x is the left's out, -x the right's), stepping sideways. */
	splayL: number;
	splayR: number;
	kneeL: number;
	kneeR: number;
	ankleL: number;
	ankleR: number;
	drop: number;
	swingL: number;
	swingR: number;
	elbow: number;
	curl: number;
	nod: number;
}

/**
 * The legs' swing toward `travel` at phase `c` (cos of the cycle): along the
 * body the thighs swing against each other; across it they spread and close.
 * The left foot is planted while the cycle's sine is positive, the right
 * while it is negative, and a planted foot sweeps the other way to the travel.
 */
function swing(c: number, travel: number, along: number, across: number) {
	const f = Math.cos(travel);
	const l = Math.sin(travel);
	// Across: the leading foot lands out to its side, the trailing one closes on it.
	const spread = (across * (Math.abs(l) + l * c)) / 2;
	return {
		thighL: along * f * c,
		thighR: -along * f * c,
		splayL: spread,
		splayR: -spread,
		f
	};
}

/** The run cycle (./pilot): one leg forward per footfall, the arms against the legs. */
function running(stride: number, gait: number, travel: number): Angles {
	const phase = Math.PI * stride;
	const c = Math.cos(phase);
	const s = Math.sin(phase);
	const g = clamp(gait, 0, 1);
	const legs = swing(c, travel, 0.55 * g, 0.35 * g);
	const thighL = 0.08 * g + legs.thighL;
	const thighR = 0.08 * g + legs.thighR;
	// The knee folds as its leg comes through, and is near straight as it reaches.
	const kneeL = g * (0.18 + 0.95 * Math.max(0, -s));
	const kneeR = g * (0.18 + 0.95 * Math.max(0, s));
	return {
		lean: 0.16 * g,
		twist: 0.14 * g * c * Math.cos(travel),
		thighL,
		thighR,
		splayL: legs.splayL,
		splayR: legs.splayR,
		kneeL,
		kneeR,
		// Near flat (an ankle of thigh - knee keeps the sole level).
		ankleL: 0.85 * (thighL - kneeL),
		ankleR: 0.85 * (thighR - kneeR),
		drop: 1.22,
		swingL: -0.5 * g * c * legs.f,
		swingR: 0.5 * g * c * legs.f,
		elbow: 0.3 + 0.95 * g,
		curl: 0.4 + 0.5 * g,
		nod: -0.12 * g
	};
}

/**
 * The crouch-walk's legs (#521), in metres from each hip joint: the ankle
 * held `drop` under it, `ahead` forward of it; the planted foot moves a whole
 * `stride` per footfall (./pilot crouchStrideLength, which pilotRig.test.ts
 * holds this to) and the swing foot comes through `lift` clear of the floor.
 */
export const CROUCH_WALK = {
	drop: 0.48,
	ahead: 0.04,
	stride: 0.6,
	lift: 0.08,
	bob: 0.015
} as const;

const THIGH = -PILOT_REST.lower_leg_L.at.y;
const SHIN = -PILOT_REST.foot_L.at.y;

/**
 * The leg's angles that put its ankle at (`x` out to the left, `down`, `z`
 * ahead) from the hip joint: the splay swings the leg's plane out, then the
 * thigh and knee reach along it, the knee forward. The sole is kept level.
 */
function reach(x: number, down: number, z: number) {
	const splay = Math.atan2(x, down);
	const h = Math.hypot(x, down);
	const d = clamp(Math.hypot(h, z), Math.abs(THIGH - SHIN) + 1e-6, THIGH + SHIN - 1e-6);
	const knee = Math.acos(clamp((d * d - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN), -1, 1));
	const inner = Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
	const thigh = Math.atan2(z, h) + inner;
	return { splay, thigh, knee, ankle: thigh - knee };
}

/**
 * Where a foot is along its track at `stride` (footfalls, the foot planted
 * from 0 to 1 and swinging from 1 to 2, repeating): +1 forward .. -1 back.
 * Planted, it goes back at an even rate, so it keeps pace with a body moving
 * at an even speed and never skates; swinging, it comes through on a cubic
 * that leaves and lands at the planted rate, so lift-off and touch-down
 * never jerk. With how far up the swing has it, 0 planted.
 */
export function footTrack(stride: number): { along: number; up: number } {
	const p = stride - 2 * Math.floor(stride / 2);
	if (p < 1) return { along: 1 - 2 * p, up: 0 };
	const q = p - 1;
	return { along: -1 + 2 * (-4 * q * q * q + 6 * q * q - q), up: Math.sin(Math.PI * q) };
}

/**
 * Crouched and moving (#521): low, leaning in, both feet under the body,
 * short quick steps, the arms in close. Each foot follows its track
 * (`footTrack`) along the travel: planted, it goes back under the body as
 * the body goes on; swinging, it comes through lifted. The hips dip `bob` at
 * each footfall. Sideways, the leading foot steps out and the trailing one
 * closes, so the feet never cross.
 */
function crouchWalking(stride: number, travel: number): Angles {
	const c = Math.cos(Math.PI * stride);
	const w = CROUCH_WALK;
	const f = Math.cos(travel);
	const l = Math.sin(travel);
	// The left is planted from an even footfall, the right from an odd one.
	const L = footTrack(stride);
	const R = footTrack(stride + 1);
	// Across, the feet spread and close: each foot only ever out to its own side.
	const outL = (w.stride * (Math.abs(l) + l * L.along)) / 2;
	const outR = (w.stride * (Math.abs(l) - l * R.along)) / 2;
	const down = w.drop - w.bob * (1 - Math.max(L.up, R.up));
	const left = reach(outL, down - w.lift * L.up, w.ahead + (w.stride / 2) * f * L.along);
	const right = reach(-outR, down - w.lift * R.up, w.ahead + (w.stride / 2) * f * R.along);
	return {
		lean: 0.6,
		// No twist: the hips' turn would drag the planted foot round.
		twist: 0,
		thighL: left.thigh,
		thighR: right.thigh,
		splayL: left.splay,
		splayR: right.splay,
		kneeL: left.knee,
		kneeR: right.knee,
		ankleL: left.ankle,
		ankleR: right.ankle,
		drop: 1.25,
		swingL: -0.15 * c * f,
		swingR: 0.15 * c * f,
		elbow: 1.1,
		curl: 0.7,
		nod: -0.25
	};
}

/**
 * Crouched (#416): down on the right knee, the left foot planted ahead, leaning
 * in over it. The hips come down until the knee and the front foot touch.
 */
const KNEEL: Angles = {
	lean: 0.38,
	twist: 0,
	thighL: 1.7,
	thighR: -0.25,
	splayL: 0,
	splayR: 0,
	kneeL: 2.05,
	kneeR: 1.75,
	// The front sole flat; the back foot up on its toes.
	ankleL: -0.35,
	ankleR: -0.5,
	drop: 1.28,
	swingL: -0.35,
	swingR: 0.1,
	elbow: 1.0,
	curl: 0.7,
	nod: -0.3
};

/** In the air (#416): the knees tucked, one ahead, the arms out a little for balance. */
const AIRBORNE: Angles = {
	lean: 0.1,
	twist: 0,
	thighL: 0.85,
	thighR: 0.15,
	splayL: 0,
	splayR: 0,
	kneeL: 1.25,
	kneeR: 0.95,
	ankleL: 0.35,
	ankleR: 0.5,
	drop: 0.95,
	swingL: -0.35,
	swingR: 0.25,
	elbow: 0.7,
	curl: 0.6,
	nod: 0
};

/** A fall reaches for the ground: the legs half out of the tuck. */
const LANDING: Angles = {
	...AIRBORNE,
	thighL: 0.45,
	thighR: 0.05,
	kneeL: 0.6,
	kneeR: 0.4,
	ankleL: 0.15,
	ankleR: 0.2
};

function mixAngles(a: Angles, b: Angles, t: number): Angles {
	const out = { ...a };
	for (const k of Object.keys(a) as (keyof Angles)[]) out[k] = a[k] + (b[k] - a[k]) * t;
	return out;
}

/** The poses summed by weight (the weights summing to one). */
function blend(parts: readonly (readonly [Angles, number])[]): Angles {
	const out = { ...parts[0]![0] };
	for (const k of Object.keys(out) as (keyof Angles)[]) {
		let v = 0;
		for (const [a, w] of parts) v += a[k] * w;
		out[k] = v;
	}
	return out;
}

/** The joints' rotations from the angles. */
function rotations(a: Angles): Partial<Record<PilotJoint, Quat>> {
	// Down from the T-pose first, then swung forward about the shoulder's x.
	const armL = multiply(about('x', -a.swingL), about('z', -a.drop));
	const armR = multiply(about('x', -a.swingR), about('z', a.drop));
	return {
		hips: about('y', -0.5 * a.twist),
		spine: about('x', a.lean * 0.6),
		chest: multiply(about('y', a.twist), about('x', a.lean * 0.4)),
		neck: about('x', a.nod * 0.5 - a.lean * 0.4),
		head: about('x', a.nod * 0.5 - a.lean * 0.3),
		upper_leg_L: multiply(about('z', a.splayL), about('x', -a.thighL)),
		upper_leg_R: multiply(about('z', a.splayR), about('x', -a.thighR)),
		lower_leg_L: about('x', a.kneeL),
		lower_leg_R: about('x', a.kneeR),
		// Rolled back against the thigh's splay, so a side-step keeps the sole flat.
		foot_L: multiply(about('x', a.ankleL), about('z', -a.splayL)),
		foot_R: multiply(about('x', a.ankleR), about('z', -a.splayR)),
		upper_arm_L: armL,
		upper_arm_R: armR,
		// The forearm along the upper arm's x: about its y, it folds forward.
		lower_arm_L: about('y', -a.elbow),
		lower_arm_R: about('y', a.elbow),
		hand_L: about('z', -0.15),
		hand_R: about('z', 0.15),
		fingers_1_L: about('z', -a.curl),
		fingers_2_L: about('z', -a.curl * 1.2),
		thumb_L: about('y', -a.curl * 0.6),
		fingers_1_R: about('z', a.curl),
		fingers_2_R: about('z', a.curl * 1.2),
		thumb_R: about('y', a.curl * 0.6)
	};
}

/** Every joint's place (m) and its turn from rest, in the model's frame. */
function solve(pose: PilotBodyPose) {
	const at = {} as Record<PilotJoint, Vec3>;
	const turn = {} as Record<PilotJoint, Quat>;
	for (const name of PILOT_JOINTS) {
		const { parent, at: rest } = PILOT_REST[name];
		const own = pose.joints[name] ?? IDENTITY;
		if (!parent) {
			at[name] = { x: rest.x + pose.lift.x, y: rest.y + pose.lift.y, z: rest.z + pose.lift.z };
			turn[name] = own;
			continue;
		}
		const p = at[parent];
		const r = rotateVector(turn[parent], rest);
		at[name] = { x: p.x + r.x, y: p.y + r.y, z: p.z + r.z };
		turn[name] = multiply(turn[parent], own);
	}
	return { at, turn };
}

/** Every joint's place in the model's frame (m), with the hips lifted by `lift`. */
export function jointPositions(pose: PilotBodyPose): Record<PilotJoint, Vec3> {
	return solve(pose).at;
}

/** The points of the body that can rest on the floor (m, model frame). */
export function contactPoints(pose: PilotBodyPose): Vec3[] {
	const { at, turn: turns } = solve(pose);
	const points: Vec3[] = [];
	for (const side of ['L', 'R'] as const) {
		const foot = at[`foot_${side}`];
		const q = turns[`foot_${side}`];
		for (const z of [SOLE.heel, SOLE.toe]) {
			const r = rotateVector(q, { x: 0, y: SOLE.y, z });
			points.push({ x: foot.x + r.x, y: foot.y + r.y, z: foot.z + r.z });
		}
		const knee = at[`lower_leg_${side}`];
		points.push({ x: knee.x, y: knee.y - KNEE, z: knee.z });
	}
	return points;
}

/**
 * The pose for this frame. On the ground the lowest contact touches y = 0;
 * in the air the hips keep their height and the legs tuck under them.
 */
export function pilotBody(input: PilotBodyInput): PilotBodyPose {
	const air = clamp(input.air, 0, 1);
	const w = poseWeights(input);
	const travel = input.travel ?? 0;
	const parts: [Angles, number][] = [[running(input.stride, input.gait, travel), w.stand]];
	if (w.kneel > 0) parts.push([KNEEL, w.kneel]);
	if (w.crouchWalk > 0) parts.push([crouchWalking(input.stride, travel), w.crouchWalk]);
	if (w.air > 0) {
		const rising = clamp(input.vy / 4, 0, 1);
		parts.push([mixAngles(LANDING, AIRBORNE, rising), w.air]);
	}
	const joints = rotations(blend(parts));
	const lowest = Math.min(...contactPoints({ joints, lift: { x: 0, y: 0, z: 0 } }).map((p) => p.y));
	return { joints, lift: { x: 0, y: -lowest * (1 - air), z: 0 } };
}
