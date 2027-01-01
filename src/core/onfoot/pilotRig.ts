/**
 * The pilot's body on foot (#421): David's helmeted pilot
 * (assets/source/pilot) has a rig and no clips, so its joints are posed here,
 * from the cycle ./pilot counts (`stride`, `gait`), with the crouch (#416, down on one knee), the crouch-walk (#521)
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
 * so it touches y = 0, or rides `gap` over it in a run's flight. Off the
 * ground (`air`) they hang from the hips instead.
 *
 * The cycles step the way the pilot moves against the way it faces
 * (`travel`): backing up, the planted foot goes forward under the body;
 * sideways, the feet step out and close, never crossing. The walk, the run
 * (#541) and the crouch-walk (#521) place each foot on a track sized to ./pilot
 * `strideLengthAt`, so the planted foot keeps pace with the ground rather
 * than skating, at any pace.
 */
import {
	add,
	approach,
	clamp,
	cross,
	dot,
	length,
	multiply,
	normalizeQuat,
	rotateVector,
	scale,
	slerp,
	smoothstep,
	sub,
	type Quat,
	type Vec3
} from '../math';
import type { Landed } from './tossed';
import type { FootPoses } from './footPoses';
import type { Working } from './handJobs';
import type { Reacting } from './reactions';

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
	 * ground speed: crouched, it kneels still and crouch-walks moving; standing,
	 * its steps open as it moves and close as it stops (#541). Absent, it is
	 * read from the gait.
	 */
	readonly moving?: number;
	/**
	 * Which way it moves against the way it faces (radians, `travelOf`): 0
	 * ahead, pi/2 to its left, pi behind. Absent reads as ahead.
	 */
	readonly travel?: number;
	/**
	 * The ground speed (m/s), eased by the stage (`easePace`): how far the body
	 * leans in from the hips on its feet (#659, `leanAt`). Absent, it is read
	 * from the gait (a jog's pace at 1); 0 stands it upright at any gait, as
	 * `?pilotlean=off` does.
	 */
	readonly pace?: number;
	/**
	 * 0 empty-handed .. 1 carrying the repair kit in the right hand (#862):
	 * that arm hangs nearly straight with the weight, out a little to clear the
	 * box, its swing damped and its fingers closed on the handle. Absent reads
	 * as 0, as `?carrypose=off` has it.
	 */
	readonly carry?: number;
	/**
	 * The breathing idle (#1001), from the stage's `stepBreath`: `phase` in
	 * breaths so far, `idle` 0 moving .. 1 stood still a moment. The chest and
	 * shoulders rise and the head bobs with each breath, by `idle` and only on
	 * its feet (not kneeling, crouch-walking or in the air). Absent reads as
	 * none, as `?breath=off` has it.
	 */
	readonly breath?: { readonly phase: number; readonly idle: number };
	/**
	 * 0 .. 1 into the MIA guard (#1102, `GUARD`), eased by the stage: both
	 * forearms up and crossed before the helmet, the body braced. At 1 it is
	 * the whole pose, whatever else the input says, so it holds dead still.
	 * Absent reads as 0.
	 */
	readonly guard?: number;
	/**
	 * 0 .. 1 into the suit's radar button (#1158, `BUTTON_POSE`), from the
	 * press's beats (./suitRadar suitPressAt): the right hand on the left
	 * cuff, the head down to it. An upper-body layer: the legs, the hips and
	 * the spine go on as they were, so it walks, runs and kneels with it.
	 * Absent reads as 0.
	 */
	readonly press?: number;
	/**
	 * The hand blaster held out (#2896, `BLASTER_POSE`): `k` 0 .. 1 into it, the
	 * look's `pitch` (radians, up positive) the arm points along, and which arm:
	 * the right, or the left with the right hand full. An upper-body layer, as
	 * the radar button's. Absent reads as none.
	 */
	readonly aim?: { readonly k: number; readonly pitch: number; readonly side: 'L' | 'R' };
	/**
	 * The shooting stance (#4081, `GUN_STANCE`): `k` 0 .. 1 into it, the look's
	 * `pitch`, and the hand the gun is in. Its own, not `aim`'s, so the body
	 * eases out of it when the gun changes hands or is put away at once; the
	 * hands meet on the gun only while `aim` has it in that hand. Absent: the
	 * gun arm alone, from the hip.
	 */
	readonly brace?: { readonly k: number; readonly pitch: number; readonly side: 'L' | 'R' };
	/**
	 * 0 .. 1 into the slide off the Cyclone (#4042, `SLIDE_POSE`), eased by the
	 * stage: low on the ground, the hand without the gun (`aim.side`) down on
	 * it. Under the guard and the radar button. Absent reads as none.
	 */
	readonly slide?: number;
	/** 0 .. 1 into lying where a throw left them (#4073, `SPRAWL`), eased by the stage, and on which side. Absent: not. */
	readonly lying?: { readonly k: number; readonly side: Landed };
	/** The tuck and roll off the Cyclone (#4093, ./tumble): `k` 0 .. 1 into the ball, `turn` radians over, + forward. Absent: not. */
	readonly tumble?: { readonly k: number; readonly turn: number };
	/**
	 * The lean the way it goes, the look round and the brake (#4080,
	 * ./footPoses), on its feet only: the guard, the crouch, the jump, the
	 * slide and the radar button win over them. Absent: none, and the lean is
	 * `pace`'s, forward whichever way it goes.
	 */
	readonly poses?: FootPoses;
	/**
	 * What the body does for a claw, a window, a big drop or a blast (#4082,
	 * ./reactions, `REACTION_POSE`). The MIA guard, a throw, the slide and the
	 * roll win over all of it, and a gun held out keeps its arm. Absent: none.
	 */
	readonly reacts?: Reacting;
	/**
	 * 0 .. 1 into the crouch a landing out of the Veritech is taken in (#4490,
	 * `ABSORB_POSE`): on its feet only, and under all that wins over a reaction. Absent: none.
	 */
	readonly absorb?: number;
	/**
	 * What the hands are at (#4083, ./handJobs, `HAND_POSE`), over the legs and the
	 * crouch as they are. All that wins over the reactions wins over it, and so do
	 * the radar button, a claw and a gun held out. Absent: nothing.
	 */
	readonly work?: readonly Working[];
	/**
	 * Sat in a car (#1333, `SEATED`): the driver's hands on the wheel, the
	 * passenger's on the knees. The whole pose, whatever else the input says;
	 * the hips rest at `SEATED.hips` over the model's floor, the soles on it.
	 * Absent: on its feet as ever.
	 */
	readonly seat?: 'driver' | 'passenger';
	/**
	 * Where the steering wheel's centre is, from the model's floor under the
	 * hips (#2461, core/drive seatSpot): the driver's fists close on its rim
	 * (`wheelArms`). Absent: held out before the chest (`SEATED.wheel`).
	 */
	readonly wheel?: WheelSpot;
	/**
	 * In a saddle (#2894, `ASTRIDE`), with `seat`: the hips this far over the
	 * model's floor (m), a knee either side, the boots on the pegs, the fists on
	 * the bars at `wheel`. Absent: in a car's seat.
	 */
	readonly astride?: number;
}

/** A steering wheel's centre (#2461): m over the seated pose's floor, and ahead of its hips. */
export interface WheelSpot {
	readonly up: number;
	readonly ahead: number;
}

/**
 * The breathing idle (#1001), a pacing guess (Taste.md): one breath every
 * `period` s; `pause` s stood still before it eases in over about three
 * `easeIn` s, gone over about three `easeOut` s the moment the pilot moves.
 * At the top of a breath the chest tips back `chest` rad, the arms rise
 * `shoulder` rad from where they hang, and the head bobs `head` rad. Tiny on
 * purpose: the camera follows the body's position, never these joints, so the
 * aim and reticle never move.
 */
export const BREATH = {
	period: 3.6,
	pause: 0.6,
	easeIn: 0.25,
	easeOut: 0.05,
	/** m/s: slower than this on the ground counts as still. */
	still: 0.1,
	chest: 0.035,
	shoulder: 0.045,
	head: 0.025
} as const;

export interface BreathState {
	/** Breaths so far, fractional. */
	readonly phase: number;
	/** Seconds stood still. */
	readonly still: number;
	/** 0 moving .. 1 breathing. */
	readonly idle: number;
}

export const BREATH_START: BreathState = { phase: 0, still: 0, idle: 0 };

/**
 * The breath a frame on (#1001). Still means on the ground, under
 * `BREATH.still` m/s and not crouched; the stage calls it whatever the place
 * (street, interior, roof, lift car), so every on-foot state breathes alike.
 */
export function stepBreath(s: BreathState, still: boolean, dtMs: number): BreathState {
	const dt = Math.max(0, dtMs) / 1000;
	const phase = (s.phase + dt / BREATH.period) % 1;
	if (!still) return { phase, still: 0, idle: approach(s.idle, 0, dtMs, BREATH.easeOut) };
	const held = s.still + dt;
	const idle = held >= BREATH.pause ? approach(s.idle, 1, dtMs, BREATH.easeIn) : s.idle;
	return { phase, still: held, idle };
}

/** Whether the pilot counts as stood still for `stepBreath`. */
export function isStill(
	grounded: boolean,
	vx: number,
	vz: number,
	crouch: number | undefined
): boolean {
	return grounded && Math.hypot(vx, vz) < BREATH.still && (crouch ?? 0) < 0.5;
}

/** The breathing idle (#1001) is standard; `?breath=off` is the debug kill switch. */
export function pickBreath(search: string): boolean {
	const raw = new URLSearchParams(search).get('breath')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** 0 out .. 1 at the top of a breath, at `phase` breaths, eased in and out. */
export function breathAt(phase: number): number {
	return 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
}

/**
 * The MIA guard (#1102, David: "a final poze of the player with their arms up
 * blocking their head"), a silhouettes/pacing guess (Taste.md): braced against
 * the hit, the body leans back `lean` rad from the hips, the head tucks
 * `nod`, the knees give (`thigh` forward, `knee` bent, the soles kept flat).
 * Each arm is rolled `roll` about its own length, lifted forward `swing` from
 * hanging and turned `turn` about the up axis (out, so the elbow sits before
 * the shoulder), so the forearm, folded by its `elbow`, rises slanting over to
 * the other side: the two cross before the visor, the fists over the
 * shoulders, the left forearm in front (it folds less, so it stands off
 * further). Fitted to the rig's bones, not eyeballed: fists about 0.15 m over
 * the shoulders and 0.25 m before the head. The stage blends in over `blendMs`.
 */
export const GUARD = {
	blendMs: 280,
	lean: -0.14,
	nod: 0.55,
	thigh: 0.32,
	knee: 0.55,
	swing: 1.4,
	turn: -0.2,
	roll: 0.8,
	elbow: { L: 1.3, R: 1.5 },
	curl: 1.3
} as const;

/** None of #4080's turns: every pose but `standing`. */
const SQUARE = { roll: 0, chestYaw: 0, headYaw: 0, yawL: 0, yawR: 0 } as const;

/** The guard's angles: the legs, spine and head as the other poses have them. */
const GUARD_ANGLES = {
	pitch: 0,
	lean: GUARD.lean,
	twist: 0,
	thighL: GUARD.thigh,
	thighR: GUARD.thigh,
	splayL: 0,
	splayR: 0,
	kneeL: GUARD.knee,
	kneeR: GUARD.knee,
	// Soles flat on the floor: the foot turns back what the shin leans.
	ankleL: GUARD.thigh - GUARD.knee,
	ankleR: GUARD.thigh - GUARD.knee,
	drop: Math.PI / 2,
	swingL: GUARD.swing,
	swingR: GUARD.swing,
	elbow: GUARD.elbow.L,
	curl: GUARD.curl,
	nod: GUARD.nod,
	gap: 0,
	breath: 0,
	...SQUARE
};

/** The guard's arms (#1102): rolled and lifted so the forearms cross before the helmet. */
function guardArms(): Partial<Record<PilotJoint, Quat>> {
	const g = GUARD;
	// Rolled about its length, down from the T-pose, lifted forward, turned.
	const armL = multiply(
		about('y', g.turn),
		multiply(about('x', -g.swing), multiply(about('z', -Math.PI / 2), about('x', g.roll)))
	);
	const armR = multiply(
		about('y', -g.turn),
		multiply(about('x', -g.swing), multiply(about('z', Math.PI / 2), about('x', g.roll)))
	);
	return {
		upper_arm_L: armL,
		upper_arm_R: armR,
		lower_arm_L: about('y', -g.elbow.L),
		lower_arm_R: about('y', g.elbow.R),
		hand_L: about('z', -0.15),
		hand_R: about('z', 0.15)
	};
}

/**
 * The suit's radar button (#1158, David's reference: the right index finger
 * on a red button at the left forearm's cuff, that forearm across the body,
 * the helmet down to it). Each arm is posed as the guard's are: rolled `roll`
 * about its own length, down `drop` from the T-pose, lifted forward `swing`,
 * turned `turn` about the up axis, the forearm folded by `elbow`, the hand
 * turned `wrist` (about y, then z). The left hangs from the shoulder, its
 * forearm forward and in at the belly, the cuff's face up toward the helmet;
 * the right forearm comes across the chest and the fist's knuckles meet the
 * button. Fitted to David's TRELLIS pilot's bones and skin (`BUTTON_AT`, its
 * forearm and fist), not eyeballed; the forearms clear each other and the
 * chest. The head nods `nod` and turns `look` (toward the left) to it, and
 * the chest bends `hunch` over it, all on top of whatever the body is doing.
 */
export const BUTTON_POSE = {
	L: { turn: 0.38, swing: 0.36, drop: 1.645, roll: 0.88, elbow: 1.02, wrist: [0, 0] },
	R: { turn: 0.51, swing: 0.97, drop: 1.99, roll: 1.71, elbow: 1.16, wrist: [0.25, 0.59] },
	nod: 0.5,
	look: 0.28,
	hunch: 0.08,
	/** The left fist closed; the right's fingers out, the knuckles on the button. */
	curl: { L: 1.3, R: 0.15 }
} as const;

/**
 * The red button on David's TRELLIS pilot (#1158), in the left forearm's
 * frame (m): 0.21 m down it from the elbow, on its front face in the T-pose,
 * found from the texture's red on the skin bound to that bone. And how far the
 * right fist reaches past its wrist joint (m), the knuckles' end of the skin.
 */
export const BUTTON_AT = { button: { x: 0.21, y: 0.0125, z: 0.06 }, fist: 0.09 } as const;

/** The button's arms (#1158): the joints the layer turns, as rotations from rest. */
function buttonArms(): Partial<Record<PilotJoint, Quat>> {
	const { L, R, curl } = BUTTON_POSE;
	const armL = multiply(
		about('y', L.turn),
		multiply(about('x', -L.swing), multiply(about('z', -L.drop), about('x', L.roll)))
	);
	const armR = multiply(
		about('y', -R.turn),
		multiply(about('x', -R.swing), multiply(about('z', R.drop), about('x', R.roll)))
	);
	return {
		upper_arm_L: armL,
		lower_arm_L: about('y', -L.elbow),
		hand_L: multiply(about('y', L.wrist[0]), about('z', L.wrist[1])),
		upper_arm_R: armR,
		lower_arm_R: about('y', R.elbow),
		hand_R: multiply(about('y', R.wrist[0]), about('z', R.wrist[1])),
		fingers_1_L: about('z', -curl.L),
		fingers_2_L: about('z', -curl.L * 1.2),
		thumb_L: about('y', -curl.L * 0.6),
		fingers_1_R: about('z', curl.R),
		fingers_2_R: about('z', curl.R * 1.2),
		thumb_R: about('y', curl.R * 0.6)
	};
}

/**
 * The hand blaster held out (#2896), a silhouettes guess (Taste.md), not yet
 * seen by David: from the hip rather than the eye, so the forearm lies along
 * the look and the elbow hangs `elbow` rad under it; the fist closed on the
 * grip, the thumb up. The chest's own lean and twist are taken back out, so
 * the arm points the same whatever the body is doing.
 */
export const BLASTER_POSE = { elbow: 0.75, curl: 1.25 } as const;

/** The turn undone. */
const back = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

/** `side`'s arm or hand from the T-pose to straight ahead, thumb up, tipped up by `p`. */
const pointing = (side: 'L' | 'R', p: number): Quat =>
	multiply(
		about('x', -p),
		multiply(about('y', ((side === 'R' ? 1 : -1) * Math.PI) / 2), about('x', -Math.PI / 2))
	);

/** The blaster arm's joints (#2896), over a body whose chest is turned `chest` in the model's frame. */
function blasterArm(
	pitch: number,
	side: 'L' | 'R',
	chest: Quat,
	/** How far the elbow hangs under the look (rad). */
	elbow: number = BLASTER_POSE.elbow
): Partial<Record<PilotJoint, Quat>> {
	const s = side === 'R' ? 1 : -1;
	const ahead = (p: number) => pointing(side, p);
	const upper = ahead(pitch - elbow);
	const { curl } = BLASTER_POSE;
	const arm = {
		[`upper_arm_${side}`]: multiply(back(chest), upper),
		[`lower_arm_${side}`]: multiply(back(upper), ahead(pitch)),
		[`hand_${side}`]: IDENTITY,
		[`fingers_1_${side}`]: about('z', s * curl),
		[`fingers_2_${side}`]: about('z', s * curl * 1.2),
		[`thumb_${side}`]: about('y', s * curl * 0.5)
	};
	return arm as Partial<Record<PilotJoint, Quat>>;
}

/**
 * The shooting stance (#4081), a silhouettes guess, not yet seen by David; that
 * there is one is his ("Yes", 2026-12-30): firing "brings the other hand up to
 * steady the blaster, turns the shoulders side-on and bends the knees". The
 * chest turns `yaw` rad, the gun's shoulder back; the gun comes up from the hip
 * to the shoulders' height, its wrist `grip` (m: over to its own side of the
 * middle, over the chest's joint, and out from there), and the other fist closes
 * on it at `cup` (m from the gun's fist: in from the free side, down, and on
 * along the barrel), turned `inward` rad. The hands climb `climb` of the look's
 * pitch and the gun points along all of it, so looking steeply up keeps them
 * clear of the helmet; the helmet goes `nod` of it.
 *
 * Stood still, the feet part (`front`, `rear`: m out and ahead of each hip), the
 * gun side's behind and toed out, and the hips come down to `down` m over the
 * ankles. Moving, kneeling and in the air the legs do as they did.
 */
export const GUN_STANCE = {
	yaw: 0.55,
	lean: 0.05,
	nod: 0.35,
	climb: 0.4,
	grip: { across: 0.1, up: 0.2, ahead: 0.3 },
	cup: { across: 0.05, down: 0.04, ahead: 0.0 },
	inward: 0.6,
	/** The middle of the glove's fist past its wrist (m, the CVR-3's). */
	fist: 0.07,
	/** Which way each elbow hangs: out to its own side for each 1 down. */
	hang: 0.45,
	/** How much of a stride's twist the shoulders keep. */
	twist: 0.3,
	down: 0.76,
	front: { out: 0.03, ahead: 0.17, toe: 0 },
	rear: { out: 0.07, ahead: -0.16, toe: 0.45 },
	/** The foot that goes ahead comes this far (m) off the ground on its way. */
	lift: 0.04,
	curl: 1.25
} as const;

/** Seconds the body goes into the shooting stance over, about a third of the way, and out of it (#4081). */
export const GUN_STANCE_EASE = { in: 0.05, out: 0.09 } as const;

/**
 * The rider's shooting stance (#4081) is standard; `?gunstance=off` is the debug
 * kill switch, the gun arm alone as #2896 had it. `view`.
 */
export function pickGunStance(search: string): boolean {
	const raw = new URLSearchParams(search).get('gunstance')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** The upper body's part of the stance (#4081), `k` of the way: the shoulders side-on, the helmet along the look. */
function squaredOff(a: Angles, side: 'L' | 'R', pitch: number, k: number): Angles {
	const S = GUN_STANCE;
	const s = side === 'L' ? 1 : -1;
	const to = {
		...a,
		twist: a.twist * S.twist,
		lean: a.lean + S.lean,
		nod: a.nod - pitch * S.nod,
		chestYaw: s * S.yaw
	};
	return mixAngles(a, to, k);
}

/** The legs' part of it (#4081), stood still, `k` of the way there, over the feet the turn on the spot has. */
function planted(stood: Angles, side: 'L' | 'R', feet: FootPoses['feet'], k: number): Angles {
	const S = GUN_STANCE;
	const leg = (of: 'L' | 'R') => {
		const s = of === 'L' ? 1 : -1;
		const spot = of === side ? S.rear : S.front;
		const { yaw, up } = feet[of];
		// Where it stands off the middle of the body, turned with the foot.
		const x = s * (HIP + spot.out);
		const dx = x * Math.cos(yaw) + spot.ahead * Math.sin(yaw) - s * HIP;
		const dz = spot.ahead * Math.cos(yaw) - x * Math.sin(yaw);
		// The whole leg about its own line, so the knee goes the way the toes do.
		const toe = yaw + s * spot.toe;
		const [c, n] = [Math.cos(toe), Math.sin(toe)];
		const step = of === side ? 0 : S.lift * 4 * k * (1 - k);
		return { ...reach(dx * c - dz * n, S.down - TURN_LIFT * up - step, dx * n + dz * c), toe };
	};
	const [L, R] = [leg('L'), leg('R')];
	const to = {
		...stood,
		thighL: L.thigh,
		thighR: R.thigh,
		splayL: L.splay,
		splayR: R.splay,
		kneeL: L.knee,
		kneeR: R.knee,
		ankleL: L.ankle,
		ankleR: R.ankle,
		yawL: L.toe,
		yawR: R.toe
	};
	return mixAngles(stood, to, k);
}

/**
 * The arms' part of it (#4081), over the gun arm `hip` holds out from the hip:
 * `k` of the way to both hands on the gun before the shoulders. The gun points
 * along the look all the way there.
 */
function twoHanded(
	hip: Partial<Record<PilotJoint, Quat>>,
	joints: Partial<Record<PilotJoint, Quat>>,
	{ pitch, side }: { readonly pitch: number; readonly side: 'L' | 'R' },
	chest: Quat,
	k: number
): Partial<Record<PilotJoint, Quat>> {
	const S = GUN_STANCE;
	const free = side === 'L' ? 'R' : 'L';
	const s = side === 'L' ? 1 : -1;
	const climb = pitch * S.climb;
	const { shoulder } = SLIDE_ARM;
	/** From `of`'s shoulder to `v` (model frame, off the chest's `grip.up`), in the chest's frame. */
	const from = (of: 'L' | 'R', v: Vec3) => {
		const c = rotateVector(back(chest), v);
		const x = of === 'L' ? shoulder.x : -shoulder.x;
		return { x: c.x - x, y: c.y + S.grip.up - shoulder.y, z: c.z - shoulder.z };
	};
	const hang = (of: 'L' | 'R') =>
		rotateVector(back(chest), { x: (of === 'L' ? 1 : -1) * S.hang, y: -1, z: 0 });
	const wrist = {
		x: s * S.grip.across,
		y: S.grip.ahead * Math.sin(climb),
		z: S.grip.ahead * Math.cos(climb)
	};
	const gun = reachArm(side, from(side, wrist), hang(side));
	const upper = slerp(hip[`upper_arm_${side}`] ?? IDENTITY, gun.arm, k);
	const fore = slerp(hip[`lower_arm_${side}`] ?? IDENTITY, gun.fore, k);
	/** The other fist, on the gun's: its wrist back from it along the way that hand points. */
	const inward = about('y', s * S.inward);
	const cup = rotateVector(about('x', -pitch), {
		x: -s * S.cup.across,
		y: -S.cup.down,
		z: S.fist + S.cup.ahead
	});
	const palm = multiply(about('x', -pitch), multiply(inward, pointing(free, 0)));
	const reached = rotateVector(palm, { x: free === 'L' ? S.fist : -S.fist, y: 0, z: 0 });
	const other = reachArm(
		free,
		from(free, {
			x: wrist.x + cup.x - reached.x,
			y: wrist.y + cup.y - reached.y,
			z: wrist.z + cup.z - reached.z
		}),
		hang(free)
	);
	const f = free === 'R' ? 1 : -1;
	const steady: readonly (readonly [PilotJoint, Quat])[] = [
		[`upper_arm_${free}`, other.arm],
		[`lower_arm_${free}`, other.fore],
		[`hand_${free}`, multiply(back(multiply(chest, multiply(other.arm, other.fore))), palm)],
		[`fingers_1_${free}`, about('z', f * S.curl)],
		[`fingers_2_${free}`, about('z', f * S.curl * 1.2)],
		[`thumb_${free}`, about('y', f * S.curl * 0.5)]
	];
	const out = {
		...hip,
		[`upper_arm_${side}`]: upper,
		[`lower_arm_${side}`]: fore,
		[`hand_${side}`]: multiply(back(multiply(chest, multiply(upper, fore))), pointing(side, pitch))
	} as Partial<Record<PilotJoint, Quat>>;
	for (const [name, q] of steady) out[name] = slerp(joints[name] ?? IDENTITY, q, k);
	return out;
}

/**
 * The slide off the Cyclone (#4042). David: "the free hand down on the ground,
 * gun hand up and ready to fire as this is a deliberate move". The rest is a
 * silhouettes guess, not yet seen by him: down on the free side's shin with the
 * gun side's leg out ahead, leant back and over the free hand (`back`, `over`,
 * radians), whose wrist is `wrist` (m) off the ground, `out` and `behind` the
 * hips. The head stays up. The gun arm is the blaster's own (`BLASTER_POSE`),
 * raised to the shoulder.
 */
export const SLIDE_POSE = {
	back: 0.3,
	over: 0.55,
	wrist: 0.05,
	out: 0.42,
	behind: 0.16,
	/** The gun arm held out from the shoulder, not the hip: its elbow this little under the look (rad). */
	elbow: 0.12,
	front: { thigh: 1.52, knee: 0.14, ankle: -0.1, splay: 0.12 },
	under: { thigh: 1.27, knee: 2.75, ankle: 1.1, splay: 0.5 }
} as const;

/**
 * What the body does for what happens to it (#4082, ./reactions), silhouettes
 * guesses, not yet seen by David; that it does each is his (2026-12-30).
 *
 * `glass`: the MIA guard's own arms (`GUARD`) over legs that run or jump on, the
 * body `lean` into it and the helmet down `nod`, `upright` of a run's own lean taken out so the
 * arms are before the helmet. `land`: down deep, the left foot
 * ahead (`front`, m from its hip) and the right knee under them, bent over by
 * `pitch`, `lean` and `over` to the left hand, whose fingertips are on the
 * ground at `hand` (m out, ahead of the hips and up, the wrist's). `flinch`: the
 * shoulders in and the helmet down, the knees given a little, the left wrist
 * over the helmet at `over` (m off the chest's joint, in its frame). `claw`: thrown
 * `sway` rad the way it shoved them, the arms flung out, then a foot planted that
 * way (`catch` of the brake's own stance, `BRAKE_POSE`).
 */
export const REACTION_POSE = {
	glass: { lean: 0.1, nod: 0.4, upright: 0.55 },
	land: {
		front: { out: 0.05, down: 0.27, ahead: 0.24 },
		rear: { thigh: 0.62, knee: 2.45, ankle: -0.55, splay: 0.16 },
		pitch: 0.5,
		lean: 0.75,
		over: 0.4,
		nod: -0.1,
		hand: { out: 0.3, ahead: 0.42, up: 0.15 },
		/** The other arm, back and out for balance. */
		drop: 0.95,
		swing: -0.7,
		elbow: 0.5
	},
	flinch: {
		lean: 0.16,
		/** ...and on its feet this much more. */
		more: 0.14,
		nod: 0.45,
		thigh: 0.3,
		knee: 0.55,
		drop: 1.1,
		swing: 0.75,
		elbow: 1.5,
		over: { x: -0.02, y: 0.5, z: 0.21 },
		hang: { x: 1, y: -0.25, z: 0.35 }
	},
	claw: { sway: 0.5, whip: 0.3, drop: 0.55, fling: 0.6, elbow: 0.55, catch: 0.85 }
} as const;

/**
 * The knees giving under a landing (#4490), a silhouettes guess, not yet seen by
 * David: the hips `down` and `behind` (m) over feet that stay where they are, the
 * body bent `lean` over them, the arms out and back for balance.
 */
export const ABSORB_POSE = {
	down: 0.34,
	behind: 0.13,
	lean: 0.62,
	nod: -0.2,
	drop: 1.05,
	swing: -0.45,
	elbow: 0.75
} as const;

/** `a` with its knees bent `k` of the way, each ankle where it was under hips gone down and back. */
function absorbing(a: Angles, k: number, upper: number): Angles {
	const A = ABSORB_POSE;
	const leg = (swing: number, knee: number, ankle: number, splay: number, yaw: number) => {
		const shin = swing - knee;
		const long = THIGH * Math.cos(swing) + SHIN * Math.cos(shin);
		const ahead = THIGH * Math.sin(swing) + SHIN * Math.sin(shin);
		const back = A.behind * k;
		const to = reach(
			long * Math.sin(splay) - back * Math.sin(yaw),
			long * Math.cos(splay) - A.down * k,
			ahead + back * Math.cos(yaw)
		);
		// A sole tipped by the stride stays as tipped.
		return { ...to, ankle: to.ankle + ankle - shin };
	};
	const L = leg(a.thighL, a.kneeL, a.ankleL, a.splayL, a.yawL);
	const R = leg(a.thighR, a.kneeR, a.ankleR, a.splayR, a.yawR);
	const by = k * upper;
	return {
		...a,
		thighL: L.thigh,
		thighR: R.thigh,
		kneeL: L.knee,
		kneeR: R.knee,
		ankleL: L.ankle,
		ankleR: R.ankle,
		splayL: L.splay,
		splayR: R.splay,
		lean: a.lean + A.lean * by,
		nod: a.nod + A.nod * by,
		drop: a.drop + (A.drop - a.drop) * by,
		swingL: a.swingL + (A.swing - a.swingL) * by,
		swingR: a.swingR + (A.swing - a.swingR) * by,
		elbow: a.elbow + (A.elbow - a.elbow) * by
	};
}

/** The legs and the body of a big drop's crouch (#4082). */
function landedAngles(): Angles {
	const L = REACTION_POSE.land;
	const { out, down, ahead } = L.front;
	const front = reach(out, down, ahead);
	return {
		...KNEEL,
		pitch: L.pitch,
		lean: L.lean,
		thighL: front.thigh,
		kneeL: front.knee,
		ankleL: front.ankle,
		splayL: front.splay,
		thighR: L.rear.thigh,
		kneeR: L.rear.knee,
		ankleR: L.rear.ankle,
		splayR: -L.rear.splay,
		drop: L.drop,
		swingL: 0.4,
		swingR: L.swing,
		elbow: L.elbow,
		curl: 0.5,
		nod: L.nod
	};
}

/** `a` with what the body does for the shove, the glass and the blast (#4082), all but the arms' own. */
function reactingAngles(a: Angles, r: Reacting, standing: number): Angles {
	const { glass: G, flinch: F, claw: C } = REACTION_POSE;
	let out = r.land > 0 ? mixAngles(a, landedAngles(), r.land) : a;
	if (r.claw > 0) {
		const over = r.claw * r.sway;
		const caught = {
			...braking({ k: 1, ahead: r.ahead, left: r.left, foot: r.foot }, out),
			drop: C.drop + 0.3
		};
		out = mixAngles(out, caught, r.claw * r.catch * C.catch * standing);
		out = {
			...out,
			pitch: out.pitch + over * C.sway * 0.5 * r.ahead,
			lean: out.lean + over * C.sway * r.ahead,
			roll: out.roll + over * C.sway * r.left,
			// The head comes after.
			nod: out.nod - over * C.whip * r.ahead,
			drop: out.drop + (C.drop - out.drop) * over,
			swingL: out.swingL + over * C.fling * (0.5 + r.ahead),
			swingR: out.swingR + over * C.fling * (r.ahead - 0.5),
			elbow: out.elbow + (C.elbow - out.elbow) * over
		};
	}
	const { glass, flinch } = r;
	// On its feet the knees give; down on one already, they have.
	const dip = flinch * standing;
	return {
		...out,
		pitch: out.pitch * (1 - glass * G.upright),
		lean: out.lean + glass * G.lean + flinch * (F.lean + F.more * standing),
		nod: out.nod + glass * G.nod + flinch * F.nod,
		thighL: out.thighL + dip * F.thigh,
		thighR: out.thighR + dip * F.thigh,
		kneeL: out.kneeL + dip * F.knee,
		kneeR: out.kneeR + dip * F.knee,
		ankleL: out.ankleL + dip * (F.thigh - F.knee),
		ankleR: out.ankleR + dip * (F.thigh - F.knee),
		drop: out.drop + (F.drop - out.drop) * flinch,
		swingL: out.swingL + (F.swing - out.swingL) * flinch,
		swingR: out.swingR + (F.swing - out.swingR) * flinch,
		elbow: out.elbow + (F.elbow - out.elbow) * flinch
	};
}

/** The left arm and hand with the wrist at `to` (the chest's frame, off its joint), the hand turned `hand` in the model's. */
function leftArmTo(
	to: Vec3,
	hang: Vec3,
	chest: Quat,
	hand: Quat,
	curl: number
): readonly (readonly [PilotJoint, Quat])[] {
	const { arm, fore } = reachArm('L', sub(to, SLIDE_ARM.shoulder), hang);
	return [
		['upper_arm_L', arm],
		['lower_arm_L', fore],
		['hand_L', multiply(back(multiply(chest, multiply(arm, fore))), hand)],
		['fingers_1_L', about('z', -curl)],
		['fingers_2_L', about('z', -curl * 1.2)],
		['thumb_L', about('y', -curl * 0.6)]
	];
}

/** The arms' part of it (#4082): a hand to the ground, an arm over the helmet, or both crossed before it. */
function reactingArms(joints: Partial<Record<PilotJoint, Quat>>, r: Reacting): void {
	const layer = (arms: readonly (readonly [PilotJoint, Quat])[], k: number) => {
		for (const [name, q] of arms) joints[name] = slerp(joints[name] ?? IDENTITY, q, k);
	};
	if (r.land > 0) {
		const L = REACTION_POSE.land;
		joints.spine = multiply(about('z', -L.over * r.land), joints.spine ?? IDENTITY);
		joints.neck = multiply(about('z', L.over * 0.7 * r.land), joints.neck ?? IDENTITY);
		const flat = { joints, lift: { x: 0, y: 0, z: 0 } };
		const { at, turn } = solve(flat);
		const floor = Math.min(...contactPoints(flat).map((p) => p.y));
		const inChest = (v: Vec3) => rotateVector(back(turn.chest), v);
		const to = inChest(
			sub({ x: L.hand.out, y: floor + L.hand.up, z: at.hips.z + L.hand.ahead }, at.chest)
		);
		// The fingers down and a little ahead.
		const down = multiply(about('x', -0.35), about('z', -Math.PI / 2));
		layer(leftArmTo(to, inChest({ x: 1, y: 0, z: -0.6 }), turn.chest, down, 0.25), r.land);
	}
	if (r.flinch > 0) {
		const F = REACTION_POSE.flinch;
		const { turn } = solve({ joints, lift: { x: 0, y: 0, z: 0 } });
		const { arm, fore } = reachArm('L', sub(F.over, SLIDE_ARM.shoulder), F.hang);
		// The hand goes on along the forearm.
		const along = multiply(turn.chest, multiply(arm, fore));
		layer(leftArmTo(F.over, F.hang, turn.chest, along, 0.6), r.flinch);
	}
	if (r.glass > 0) {
		// Up before the helmet however far the chest leans: half its turn taken back out.
		const { turn } = solve({ joints, lift: { x: 0, y: 0, z: 0 } });
		const level = slerp(IDENTITY, back(turn.chest), REACTION_POSE.glass.upright);
		const arms = guardArms();
		for (const s of ['L', 'R'] as const)
			arms[`upper_arm_${s}`] = multiply(level, arms[`upper_arm_${s}`]!);
		layer(Object.entries(arms) as [PilotJoint, Quat][], r.glass);
	}
}

/**
 * What the hands do for the jobs on foot (#4083, ./handJobs), silhouettes guesses,
 * not yet seen by David; that each has its own and that the throw is underhand
 * are his (2026-12-30). Metres and radians, times in ms into the job.
 *
 * `throw`: the right arm swung back by `back` over the press, down to hang as the
 * canister leaves it, and on up in front by `through`; the body dips `dip` as it
 * passes. `pour`: the fist `up` over the filler and `short` of it, the canister in
 * it tipped from upright over to the left by `tip`, the left hand on the machine `rest` off the
 * filler. `scrap`: the hands `apart` at the part, each in and out by `dig` every
 * `every`, and from `pull` hauled back `haul` and up. `mine` and `beacon`: down on
 * a knee, the hips `ahead` over it, the right fist at the thing's own grip (`grip`
 * over its foot: render/city/mineModel `MINE_GRIP`, depot/carry `BEACON_GRIP`)
 * till it is let go. The mine is a long reach with the one arm, the chest turned
 * `turn` into it and the other flung out behind for balance (`drop`, `swing`); the
 * beacon has both hands at it, and they are up off it sooner.
 */
export const HAND_POSE = {
	throw: { back: 0.95, through: 1.7, dip: 0.3, lean: 0.24, turn: 0.35, elbow: 0.12, bend: 0.5 },
	pour: { up: 0.27, short: 0.13, tip: 2.05, from: 0.35, tips: [60, 230], rest: 0.2 },
	scrap: { apart: 0.1, dig: 0.07, every: 420, pull: [2100, 2460], haul: 0.26, rise: 0.1 },
	mine: { grip: 0.154, ahead: 0.2, off: [340, 640], turn: 0.4, drop: 0.3, swing: -0.55 },
	beacon: { grip: 0.095, ahead: 0.2, off: [330, 560] },
	/** The most the body bends to bring a hand to its work, on its feet and on a knee. */
	stoop: { pitch: 0.55, lean: 0.85, thigh: 1.05, knee: 1.65 },
	kneel: { pitch: 0.75, lean: 0.95 },
	/** The middle of the right glove's fist past its wrist (render/city/pilotView `CVR3_FIST`). */
	fist: { x: -0.07, y: -0.021, z: -0.01 },
	/** How far from the shoulder a wrist is put with ease. */
	reach: 0.45,
	curl: 1.25
} as const;

/** Down on the right knee with the left foot out ahead (#4083), the hips so far forward: the lunge something is set down from. */
function lungeAngles(a: Angles, forward: number): Angles {
	const front = reach(0.03, 0.34, 0.42 - forward);
	return {
		...KNEEL,
		headYaw: a.headYaw,
		thighL: front.thigh,
		kneeL: front.knee,
		ankleL: front.ankle,
		splayL: front.splay,
		thighR: -0.45,
		kneeR: 1.55,
		ankleR: -0.5,
		nod: 0.1
	};
}

/** `a` bent `b` of the most it does, on its feet or down on a knee. */
function stooped(a: Angles, b: number, kneels: boolean): Angles {
	const S = HAND_POSE.stoop;
	const { pitch, lean } = kneels ? HAND_POSE.kneel : S;
	const legs = kneels ? 0 : b * b;
	return {
		...a,
		pitch: a.pitch + pitch * b,
		lean: a.lean + lean * b,
		// The eyes on the work, not the ground.
		nod: a.nod + 0.25 - 0.45 * b,
		thighL: a.thighL + S.thigh * legs,
		thighR: a.thighR + S.thigh * legs,
		kneeL: a.kneeL + S.knee * legs,
		kneeR: a.kneeR + S.knee * legs,
		ankleL: a.ankleL + (S.thigh - S.knee) * legs,
		ankleR: a.ankleR + (S.thigh - S.knee) * legs
	};
}

/** Where a hand goes: its fist's middle, the way it is turned and the way its elbow hangs, all in the model's frame off its floor. */
interface HandAt {
	readonly side: 'L' | 'R';
	readonly fist: Vec3;
	readonly turn: Quat;
	readonly hang: Vec3;
}

/** The two hands' places for `w`, whichever it uses. */
function handsAt(w: Working): HandAt[] {
	const { at, ms } = w;
	const P = HAND_POSE;
	const far = Math.max(Math.hypot(at.x, at.z), 1e-3);
	const to = { x: at.x / far, y: 0, z: at.z / far };
	const yaw = about('y', Math.atan2(to.x, to.z));
	const both = (turn: (side: 'L' | 'R') => Quat, fist: (s: number) => Vec3): HandAt[] =>
		(['L', 'R'] as const).map((side) => {
			const s = side === 'L' ? 1 : -1;
			return {
				side,
				fist: add(at, rotateVector(yaw, fist(s))),
				turn: multiply(yaw, turn(side)),
				hang: rotateVector(yaw, { x: s * 0.5, y: -1, z: -0.2 })
			};
		});
	if (w.how === 'pour') {
		const { up, short, tip, from, tips, rest } = P.pour;
		// A canister's own shake as it empties.
		const a = from + (tip - from) * smoothstep(tips[0], tips[1], ms) + 0.05 * Math.sin(ms / 28);
		// The arm out to it, the wrist rolls its top over to their left.
		const left = { x: to.z, y: 0, z: -to.x };
		const top = { x: left.x * Math.sin(a), y: Math.cos(a), z: left.z * Math.sin(a) };
		const right = fromAxes(scale(to, -1), cross(top, scale(to, -1)), top);
		const lift = up - 0.05 * smoothstep(tips[0], tips[1], ms);
		return [
			{
				side: 'R',
				fist: { x: at.x - left.x * short, y: at.y + lift, z: at.z - left.z * short },
				turn: right,
				hang: rotateVector(yaw, { x: -0.7, y: -1, z: 0 })
			},
			{
				side: 'L',
				fist: add(at, rotateVector(yaw, { x: rest, y: 0.06, z: -0.02 })),
				turn: multiply(yaw, pointing('L', -0.35)),
				hang: rotateVector(yaw, { x: 0.6, y: -1, z: 0 })
			}
		];
	}
	if (w.how === 'scrap') {
		const { apart, dig, every, pull, haul, rise } = P.scrap;
		const out = smoothstep(pull[0], pull[1], ms);
		const down = clamp((at.y - 1.1) * 0.9, -1.1, 0.5);
		return both(
			(side) => pointing(side, down),
			(s) => {
				const t = (2 * Math.PI * ms) / every + (s > 0 ? 0 : Math.PI);
				const works = (1 - out) * dig;
				return {
					x: s * (apart + works * 0.4 * Math.cos(t)),
					y: works * 0.6 * Math.cos(t) + rise * out,
					z: -0.03 + works * Math.sin(t) - haul * out
				};
			}
		);
	}
	const { grip } = P[w.how === 'mine' ? 'mine' : 'beacon'];
	if (w.how === 'mine')
		return [
			{
				side: 'R',
				fist: { ...at, y: at.y + grip },
				turn: multiply(yaw, pointing('R', -0.85)),
				hang: rotateVector(yaw, { x: -0.7, y: 0.1, z: -1 })
			}
		];
	// Round its mast, thumbs up; the left a little behind and to its side, steadying it.
	return both(
		(side) => pointing(side, side === 'R' ? -0.25 : -0.5),
		(s) => (s < 0 ? { x: 0, y: grip, z: 0 } : { x: 0.1, y: grip + 0.02, z: -0.04 })
	);
}

/** A wrist for `hand`, from the chest's joint in its own frame, on a body posed `joints`. */
function wristIn(
	hand: HandAt,
	{ at, turn }: ReturnType<typeof solve>,
	floor: number,
	forward: number
) {
	const { x, y, z } = HAND_POSE.fist;
	const palm = rotateVector(hand.turn, { x: hand.side === 'L' ? -x : x, y, z });
	const spot = { ...hand.fist, y: hand.fist.y + floor, z: hand.fist.z - forward };
	const inChest = rotateVector(back(turn.chest), sub(sub(spot, palm), at.chest));
	const { shoulder } = SLIDE_ARM;
	return sub(inChest, hand.side === 'L' ? shoulder : { ...shoulder, x: -shoulder.x });
}

/** The jobs that take the hands to a place, and how much of each is on this frame. */
const goesTo = (w: Working): number => {
	if (w.how === 'mine' || w.how === 'beacon') {
		const { off } = HAND_POSE[w.how];
		return w.k * smoothstep(0, 170, w.ms) * (1 - smoothstep(off[0], off[1], w.ms));
	}
	return w.how === 'throw' ? 0 : w.k;
};

/** How far through a throw's swing the arm is (rad ahead of hanging). */
function swungAt(ms: number): number {
	const { back: far, through } = HAND_POSE.throw;
	// Back over the first of the press, and down again as it ends; then on, slowing.
	if (ms < 0) return -far * smoothstep(-300, -150, ms) * (1 - smoothstep(-150, 40, ms) * 1.15);
	return (
		-far * (1 - smoothstep(-150, 40, 0) * 1.15) * (1 - Math.min(1, ms / 40)) +
		through * (1 - (1 - Math.min(1, ms / 210)) ** 2)
	);
}

/** What the jobs do to the body (#4083), `legs` 1 stood on them, and how far it is moved forward over its feet (m). */
function workingAngles(a: Angles, work: readonly Working[], legs: number, k: number) {
	let out = a;
	let forward = 0;
	for (const w of work) {
		if (w.how === 'throw') {
			const T = HAND_POSE.throw;
			const on = w.k * k;
			const low = on * smoothstep(-160, 0, w.ms) * (1 - smoothstep(60, 260, w.ms));
			const turned = on * T.turn * clamp(swungAt(w.ms), -1, 0.8);
			out = {
				...out,
				lean: out.lean + low * T.lean,
				chestYaw: out.chestYaw + turned,
				thighL: out.thighL + low * legs * T.dip,
				thighR: out.thighR + low * legs * T.dip,
				kneeL: out.kneeL + low * legs * T.dip * 2,
				kneeR: out.kneeR + low * legs * T.dip * 2,
				ankleL: out.ankleL - low * legs * T.dip,
				ankleR: out.ankleR - low * legs * T.dip,
				swingL: out.swingL - turned
			};
			continue;
		}
		const kneels = w.how === 'mine' || w.how === 'beacon';
		// Setting something down the knee stays down till they are up; walking off, the legs walk.
		const on = goesTo(w) * k;
		if (on <= 0 && !kneels) continue;
		const ahead = kneels ? HAND_POSE[w.how as 'mine' | 'beacon'].ahead : 0;
		const lunge = kneels ? lungeAngles(out, ahead) : out;
		const { turn, drop, swing } = HAND_POSE.mine;
		const base = w.how === 'mine' ? { ...lunge, chestYaw: turn, drop, swingL: swing } : lunge;
		const hands = handsAt(w);
		/** Whether, bent `b`, the right hand is in easy reach of its place. */
		const reaches = (b: number) => {
			const flat = { joints: rotations(stooped(base, b, kneels)), lift: { x: 0, y: 0, z: 0 } };
			const floor = Math.min(...contactPoints(flat).map((p) => p.y));
			const hand = hands.find((h) => h.side === 'R')!;
			return length(wristIn(hand, solve(flat), floor, ahead)) <= HAND_POSE.reach;
		};
		// The least bend that brings it there: the whole of it if none does.
		let [low, high] = [0, 1];
		if (reaches(0)) high = 0;
		else
			for (let n = 0; n < 6; n++) {
				const mid = (low + high) / 2;
				if (reaches(mid)) high = mid;
				else low = mid;
			}
		// Hauled free, they come up off it.
		const hauls = w.how === 'scrap' ? smoothstep(...HAND_POSE.scrap.pull, w.ms) : 0;
		const bent = stooped(base, high * (1 - 0.45 * hauls), kneels);
		const knee = kneels
			? w.k * k * legs * smoothstep(0, 120, w.ms) * (1 - smoothstep(600, 700, w.ms))
			: 0;
		const still = mixAngles(out, stooped(base, 0, kneels), Math.max(knee, 0));
		const to = mixAngles(out, bent, on);
		// The legs a knee down by `knee`, the rest by the reach.
		out = kneels
			? { ...mixAngles(still, bent, on), ...legsOf(mixAngles(out, bent, knee)) }
			: legs >= 1
				? to
				: { ...to, ...legsOf(mixAngles(out, to, legs)) };
		forward += ahead * knee;
	}
	return { angles: out, forward };
}

const legsOf = (a: Angles) => ({
	thighL: a.thighL,
	thighR: a.thighR,
	splayL: a.splayL,
	splayR: a.splayR,
	kneeL: a.kneeL,
	kneeR: a.kneeR,
	ankleL: a.ankleL,
	ankleR: a.ankleR,
	yawL: a.yawL,
	yawR: a.yawR
});

/** The arms' part of the jobs (#4083), over the body as it is posed, `forward` m over its feet. */
function workingArms(
	joints: Partial<Record<PilotJoint, Quat>>,
	work: readonly Working[],
	forward: number,
	/** The chest's turn before the jobs bent it: an arm not yet at its work hangs as it did, whatever the chest does. */
	upright: Quat,
	k: number
): void {
	const bent = solve({ joints, lift: { x: 0, y: 0, z: 0 } }).turn.chest;
	const level = multiply(back(bent), upright);
	for (const side of ['L', 'R'] as const) {
		const name = `upper_arm_${side}` as const;
		joints[name] = multiply(level, joints[name] ?? IDENTITY);
	}
	const put = (q: Partial<Record<PilotJoint, Quat>>, on: number) => {
		for (const [name, to] of Object.entries(q) as [PilotJoint, Quat][])
			joints[name] = slerp(joints[name] ?? IDENTITY, to, on);
	};
	const closed = (side: 'L' | 'R', curl: number) => {
		const s = side === 'R' ? 1 : -1;
		return {
			[`fingers_1_${side}`]: about('z', s * curl),
			[`fingers_2_${side}`]: about('z', s * curl * 1.2),
			[`thumb_${side}`]: about('y', s * curl * 0.5)
		} as Partial<Record<PilotJoint, Quat>>;
	};
	for (const w of work) {
		const flat = { joints, lift: { x: 0, y: 0, z: 0 } };
		const body = solve(flat);
		if (w.how === 'throw') {
			const T = HAND_POSE.throw;
			const angle = swungAt(w.ms);
			// Straight down past the hip, a little out from it, the palm turned to the front.
			const hung = multiply(
				about('x', -angle),
				multiply(about('z', -0.14), about('z', Math.PI / 2))
			);
			const bend = T.elbow + T.bend * smoothstep(0.6, T.through, angle);
			const open = smoothstep(0, 60, w.ms);
			put(
				{
					upper_arm_R: multiply(back(body.turn.chest), hung),
					lower_arm_R: multiply(about('y', bend), about('x', -1.3)),
					hand_R: IDENTITY,
					...closed('R', HAND_POSE.curl * (1 - 0.8 * open))
				},
				// Come out of it as the follow-through ends.
				w.k * k * (1 - smoothstep(280, 450, w.ms))
			);
			continue;
		}
		const on = goesTo(w) * k;
		if (on <= 0) continue;
		const floor = Math.min(...contactPoints(flat).map((p) => p.y));
		for (const hand of handsAt(w)) {
			const { side } = hand;
			const hang = rotateVector(back(body.turn.chest), hand.hang);
			const { arm, fore } = reachArm(side, wristIn(hand, body, floor, forward), hang);
			const wrist = multiply(body.turn.chest, multiply(arm, fore));
			put(
				{
					[`upper_arm_${side}`]: arm,
					[`lower_arm_${side}`]: fore,
					[`hand_${side}`]: multiply(back(wrist), hand.turn),
					...closed(side, HAND_POSE.curl)
				},
				on
			);
		}
	}
}

/** Seconds the body goes into or out of the slide over, about a third of the way (#4042). */
export const SLIDE_EASE = 0.06;

/** The pose's angles, the hand on `free`'s side down. */
function slideAngles(free: 'L' | 'R'): Angles {
	const { back, front, under } = SLIDE_POSE;
	const [l, r] = free === 'L' ? [under, front] : [front, under];
	return {
		...KNEEL,
		lean: -back,
		thighL: l.thigh,
		thighR: r.thigh,
		splayL: l.splay,
		splayR: -r.splay,
		kneeL: l.knee,
		kneeR: r.knee,
		ankleL: l.ankle,
		ankleR: r.ankle,
		nod: 0
	};
}

/**
 * The Earth pilot's arm (`SLIDE_ARM`) put with its wrist `to` from its shoulder,
 * the elbow out the way of `hang`, both in the chest's frame: the shoulder's turn
 * and the elbow's.
 */
function reachArm(side: 'L' | 'R', to: Vec3, hang: Vec3): { arm: Quat; fore: Quat } {
	const s = side === 'L' ? 1 : -1;
	const { upper, wrist } = SLIDE_ARM;
	const d = clamp(length(to), Math.abs(upper - wrist) + 1e-3, upper + wrist - 1e-3);
	const fold = Math.acos(
		clamp((d * d - upper * upper - wrist * wrist) / (2 * upper * wrist), -1, 1)
	);
	// As `wheelArms`: the arm along its own side of x, folded, turned to the reach.
	const swing = about('y', s * Math.atan2(wrist * Math.sin(fold), upper + wrist * Math.cos(fold)));
	const u = scale(to, s / length(to));
	const w0 = sub(scale(u, dot(hang, u)), hang);
	const w = scale(w0, 1 / length(w0));
	return { arm: multiply(fromAxes(u, cross(w, u), w), swing), fore: about('y', -s * fold) };
}

/** What the slide does over its angles, `k` of the way: the body over to `free`'s side, the head level, and that hand to the ground. */
function slideLayer(
	joints: Partial<Record<PilotJoint, Quat>>,
	free: 'L' | 'R',
	k: number,
	carry: number
): void {
	const S = SLIDE_POSE;
	const s = free === 'L' ? 1 : -1;
	const over = about('z', -s * S.over * k);
	joints.spine = multiply(over, joints.spine ?? IDENTITY);
	joints.neck = multiply(about('z', s * S.over * 0.5 * k), joints.neck ?? IDENTITY);
	joints.head = multiply(about('z', s * S.over * 0.5 * k), joints.head ?? IDENTITY);
	const flat = { joints, lift: { x: 0, y: 0, z: 0 } };
	const { at, turn } = solve(flat);
	const floor = Math.min(...contactPoints(flat).map((p) => p.y));
	const chest = turn.chest;
	const inChest = (v: Vec3) =>
		rotateVector({ x: -chest.x, y: -chest.y, z: -chest.z, w: chest.w }, v);
	const { shoulder } = SLIDE_ARM;
	const to = sub(inChest(sub({ x: s * S.out, y: floor + S.wrist, z: -S.behind }, at.chest)), {
		...shoulder,
		x: s * shoulder.x
	});
	const { arm, fore } = reachArm(free, to, inChest({ x: s * 0.4, y: 0, z: -1 }));
	// The palm flat, the fingers out to the side: the hand turned back to the ground's own frame.
	const wristTurn = multiply(chest, multiply(arm, fore));
	const hand = multiply(
		{ x: -wristTurn.x, y: -wristTurn.y, z: -wristTurn.z, w: wristTurn.w },
		about('y', s * 0.5)
	);
	const down: readonly (readonly [PilotJoint, Quat])[] = [
		[`upper_arm_${free}`, arm],
		[`lower_arm_${free}`, fore],
		[`hand_${free}`, hand],
		[`fingers_1_${free}`, IDENTITY],
		[`fingers_2_${free}`, IDENTITY],
		[`thumb_${free}`, IDENTITY]
	];
	// With something in it, the hand is not free: it keeps that off the ground.
	const plants = free === 'R' ? k * (1 - carry) : k;
	for (const [name, q] of down)
		joints[name] = plants >= 1 ? q : slerp(joints[name] ?? IDENTITY, q, plants);
}

/**
 * Lying where a throw left them (#4073), on their back or their front: a silhouettes
 * guess, not yet seen by David. Flat out from the hips, one knee drawn up a little
 * and the arms fallen out from the sides. `thick` is how far (m) the body reaches
 * past its joints either way, so none of it is in the ground.
 */
export const SPRAWL = {
	thick: { hips: 0.13, chest: 0.15, head: 0.13, arm: 0.07 },
	angles: { thighL: 0.05, thighR: 0.2, splayL: 0.16, splayR: -0.2, kneeL: 0.08, kneeR: 0.35 },
	arms: { drop: 0.75, elbow: 0.45 },
	/** The toes pointed (rad), so on their front the boots lie along the ground. */
	toes: { back: 0.35, front: 1.25 }
} as const;

/** Seconds the body goes down, or gets up, over, about a third of the way (#4073). */
export const SPRAWL_EASE = 0.09;

function sprawlAngles(side: Landed): Angles {
	const { angles, arms, toes } = SPRAWL;
	return {
		...{ pitch: 0, lean: 0, twist: 0, swingL: 0, swingR: 0, curl: 0.5, nod: 0, gap: 0, breath: 0 },
		...angles,
		...arms,
		// On their front a knee can only bend up off the ground.
		...(side === 'front' ? { thighR: 0, thighL: 0 } : {}),
		ankleL: toes[side],
		ankleR: toes[side],
		...SQUARE
	};
}

/** ...and of a ball's (#4093), whose shoulders and shins come round under it too. */
const lowestLimb = (joints: Partial<Record<PilotJoint, Quat>>): number =>
	Math.min(
		...Object.values(jointFrames({ joints, lift: { x: 0, y: 0, z: 0 } }).at).map((p) => p.y)
	) - SPRAWL.thick.arm;

/** The lowest any of a lying body is: its joints, and as far past each as it is thick. */
function lowestOf(joints: Partial<Record<PilotJoint, Quat>>): number {
	const { at } = solve({ joints, lift: { x: 0, y: 0, z: 0 } });
	const { hips, chest, head, arm } = SPRAWL.thick;
	return Math.min(
		at.hips.y - hips,
		at.chest.y - chest,
		at.head.y - head,
		...(['L', 'R'] as const).flatMap((s) => [at[`lower_arm_${s}`].y - arm, at[`hand_${s}`].y - arm])
	);
}

/** The Earth pilot's arm (m, assets/source/earth-pilot), whose slide and shooting stance they are: the left shoulder in the chest's frame, the upper arm, and the forearm to the wrist. */
export const SLIDE_ARM = {
	shoulder: { x: 0.185, y: 0.17, z: -0.045 },
	upper: 0.227,
	wrist: 0.255
} as const;

/**
 * The right arm carrying the kit (#862): how much of the walk's swing it
 * keeps, the elbow and the drop from the T-pose it holds (radians), the
 * fingers' curl round the handle.
 */
export const CARRY_ARM = { swing: 0.3, elbow: 0.12, drop: 1.12, curl: 1.3 } as const;

/** `?carrypose=off`: the kit drawn beside the pilot as #446 had it, the arm as ever. Else on. */
export function pickCarryPose(search: string): boolean {
	const raw = new URLSearchParams(search).get('carrypose')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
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

/**
 * How fast (rad/s) the stage turns the legs' `travel` round (#541): a
 * reversal swings through a side-step rather than flipping a foot from ahead
 * to behind in a frame. Under the body's turn (./pilot turnRate), which the
 * travel mostly follows.
 */
export const TRAVEL_TURN = 8;

/** The stage's `travel` (PilotBodyInput) turned a frame on toward the ground velocity's (`travelOf`). */
export function easeTravel(
	travel: number,
	vx: number,
	vz: number,
	facing: number,
	dtMs: number
): number {
	const gap = travelOf(vx, vz, facing) - travel;
	const turn = gap - 2 * Math.PI * Math.round(gap / (2 * Math.PI));
	const most = (TRAVEL_TURN * dtMs) / 1000;
	const next = travel + clamp(turn, -most, most);
	return next - 2 * Math.PI * Math.round(next / (2 * Math.PI));
}

/**
 * The lean in from the hips on its feet (#659), radians forward, by ground
 * speed (m/s): a little at a walk, more at a jog (./pilot jog), most at a
 * sprint (./pilot sprint), none standing. On top of the spine's own lean with
 * the gait. The legs are turned back by as much, so the feet stay where the
 * stride puts them; the head turns back by `head` of it, the gaze kept level.
 * A silhouette guess (Taste.md).
 */
export const PILOT_LEAN = {
	walk: { pace: 1.3, pitch: 0.22 },
	jog: { pace: 5.2, pitch: 0.34 },
	sprint: { pace: 8.5, pitch: 0.46 },
	head: 0.75,
	/** Seconds the stage's pace eases over (`easePace`): a step or so to lean into a sprint. */
	ease: 0.2
} as const;

/** The lean from the hips (radians) at a ground speed of `pace` m/s (#659). */
export function leanAt(pace: number): number {
	const { walk, jog, sprint } = PILOT_LEAN;
	const v = Math.max(0, pace);
	if (v <= walk.pace) return (walk.pitch * v) / walk.pace;
	if (v <= jog.pace)
		return walk.pitch + ((jog.pitch - walk.pitch) * (v - walk.pace)) / (jog.pace - walk.pace);
	const t = Math.min(1, (v - jog.pace) / (sprint.pace - jog.pace));
	return jog.pitch + (sprint.pitch - jog.pitch) * t;
}

/** The stage's `pace` (PilotBodyInput) eased a frame on toward the ground speed (m/s). */
export function easePace(pace: number, vx: number, vz: number, dtMs: number): number {
	return approach(pace, Math.hypot(vx, vz), dtMs, PILOT_LEAN.ease);
}

/**
 * The lean from the hips (#659) is standard; `?pilotlean=off` is the debug
 * kill switch, the body upright from the hips as #649 shipped it.
 */
export function pickPilotLean(search: string): boolean {
	const raw = new URLSearchParams(search).get('pilotlean')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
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
	/** The lean in from the hips (#659): the hips pitched forward, the legs turned back by as much. */
	pitch: number;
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
	/** Metres the body rides up off the floor, both feet up at a run (#541). */
	gap: number;
	/** 0 .. 1 into a breath (#1001), weighted by how much the body stands. */
	breath: number;
	/** The body tipped to its left (#4080), half from the hips, the legs turned back. */
	roll: number;
	/** The chest and the helmet turned to the left off the hips, and each leg about its own line (#4080). */
	chestYaw: number;
	headYaw: number;
	yawL: number;
	yawR: number;
}

/**
 * The lean the way it goes (#4080, move 9), a silhouettes guess: how much of
 * `leanAt`'s pitch is left strafing (`side`) and what it becomes backing up
 * (`back`, tipped back), and how much of it goes over to the side strafing.
 */
export const WAY_LEAN = { side: 0.2, back: -0.25, roll: 0.3, most: 0.2 } as const;

/**
 * The brake (#4080, move 12), a silhouettes guess: the planted foot `front` m
 * the way it was going, the other `rear` m behind and up on its toes (`toes`),
 * the hips down to `down` m over the planted ankle, the body `back` rad back
 * from the hips and `bend` more in the spine, the arms out before it.
 */
export const BRAKE_POSE = {
	front: 0.38,
	rear: 0.14,
	down: 0.74,
	toes: 0.35,
	heel: -0.12,
	back: 0.14,
	bend: 0.14,
	drop: 1.05,
	swing: 0.4,
	elbow: 0.7
} as const;

/**
 * The standing walk and run's legs (#541), in metres from each hip joint. The
 * stride per footfall grows with the gait from `walkStride` to `runStride`
 * (./pilot walkStrideLength and strideLength, which pilotRig.test.ts holds
 * this to). The planted foot sweeps at most `reach` either side of the hip:
 * a walk's short step is all on the ground, one foot down as the other comes
 * up; a run's longer one is part ground, part flight, both feet up between.
 * The legs reach to within `slack` of straight; the swing foot comes through
 * `lift` clear (`walk` slow, `run` at a jog); the hips dip `bob` at a
 * footfall; `across` rounds off how the feet part as the travel turns from
 * ahead to sideways. Stopping (the stage's `moving`, or under `still` gait
 * without it), the steps close to standing; over a `held` gait they stay open.
 */
export const STAND_WALK = {
	walkStride: 0.6,
	runStride: 1.5,
	reach: { walk: 0.34, run: 0.3 },
	slack: { walk: 0.006, run: 0.024 },
	lift: { walk: 0.06, run: 0.2 },
	rise: 0.06,
	bob: 0.012,
	across: 0.15,
	still: 0.08,
	held: { from: 0.3, full: 0.6 }
} as const;

/** Metres per footfall standing, at `gait` (0 standing .. 1 at a jog): ./pilot strideLengthAt's. */
export function standStrideLength(gait: number): number {
	const w = STAND_WALK;
	return w.walkStride + (w.runStride - w.walkStride) * clamp(gait, 0, 1) ** 2;
}

/**
 * On its feet (#541), still, walking or running. Each foot follows its track
 * (`footTrack`) along the travel, planted for as much of the cycle as keeps it
 * within `reach` of the hip: planted, it goes back under the body a whole
 * stride per footfall as the body goes on, at any pace, so it never skates.
 * Off the ground at a run, the body rides up by the lower foot's clearance
 * (`gap`). Sideways, the leading foot steps out and the trailing one closes,
 * so the feet never cross. The arms swing against the legs.
 */
function standing(
	stride: number,
	gait: number,
	travel: number,
	moving: number | undefined,
	pace: number,
	poses?: FootPoses
): Angles {
	const w = STAND_WALK;
	const g = clamp(gait, 0, 1);
	const c = Math.cos(Math.PI * stride);
	const f = Math.cos(travel);
	const l = Math.sin(travel);
	// How far into its steps: standing still, the feet close up under the hips.
	// With the stage's `moving`; at a run, a moment's dip in the ground speed as
	// it turns round never closes the legs.
	const step =
		moving === undefined
			? smoothstep(0, w.still, g)
			: Math.max(clamp(moving, 0, 1), smoothstep(w.held.from, w.held.full, g));
	const length = standStrideLength(g);
	// Across, the feet sit apart by `out` spans: enough that each only ever
	// steps out to its own side and never across the other, eased in round
	// straight ahead so a turn does not swing them out at once.
	const out = Math.hypot(l, w.across) - w.across * (1 - Math.abs(l));
	// The planted span: a stride, or as much as `reach` allows. Sideways a step
	// goes from the other foot out to its own side, so it is shorter.
	const widen = Math.hypot(out + Math.abs(l), f);
	const most = w.reach.walk + (w.reach.run - w.reach.walk) * g;
	const full = Math.min(length, (2 * most) / widen);
	const span = step * full;
	const planted = full / length;
	const L = footTrack(stride, planted);
	const R = footTrack(stride + 1, planted);
	const outL = (span * (out + l * clamp(L.along, -1, 1))) / 2;
	const outR = (span * (out - l * clamp(R.along, -1, 1))) / 2;
	// The hips as high as lets the leg reach the planted span's ends.
	const leg = THIGH + SHIN - step * (w.slack.walk + (w.slack.run - w.slack.walk) * g);
	const down =
		Math.sqrt(Math.max(0, leg * leg - (span / 2) ** 2 * widen * widen)) -
		w.bob * step * (1 - Math.max(L.up, R.up));
	const lift = step * (w.lift.walk + (w.lift.run - w.lift.walk) * g);
	const way = wayLean(poses, pace);
	// Tipped over, one hip is lower: both feet stay at the floor.
	const tipped = HIP * Math.sin(way.roll / 2);
	const low = down - Math.abs(tipped);
	const { L: turnL, R: turnR } = poses?.feet ?? PLANTED;
	const [upL, upR] = [turnL.up, turnR.up].map((up) => TURN_LIFT * up) as [number, number];
	const left = swivel(
		HIP,
		turnL.yaw,
		outL,
		low - tipped - lift * L.up - upL,
		(span / 2) * f * L.along
	);
	const right = swivel(
		-HIP,
		turnR.yaw,
		-outR,
		low + tipped - lift * R.up - upR,
		(span / 2) * f * R.along
	);
	const stood: Angles = {
		pitch: way.pitch,
		lean: 0.16 * g * way.spine,
		twist: 0.14 * g * c * f,
		thighL: left.thigh,
		thighR: right.thigh,
		splayL: left.splay,
		splayR: right.splay,
		kneeL: left.knee,
		kneeR: right.knee,
		ankleL: left.ankle,
		ankleR: right.ankle,
		drop: 1.22,
		swingL: -0.5 * g * c * f,
		swingR: 0.5 * g * c * f,
		elbow: 0.3 + 0.95 * g,
		curl: 0.4 + 0.5 * g,
		nod: -0.12 * g,
		gap: (lift + w.rise * step * g) * Math.min(L.up, R.up),
		breath: 0,
		roll: way.roll,
		chestYaw: poses?.chest ?? 0,
		headYaw: poses?.look ?? 0,
		yawL: turnL.yaw,
		yawR: turnR.yaw
	};
	const brake = poses?.brake;
	return brake && brake.k > 0 ? mixAngles(stood, braking(brake, stood), brake.k) : stood;
}

/** How far each hip joint is out from the middle (m), and a foot stepping round lifts (m). */
const HIP = PILOT_REST.upper_leg_L.at.x;
const TURN_LIFT = 0.07;
const PLANTED: FootPoses['feet'] = { L: { yaw: 0, up: 0 }, R: { yaw: 0, up: 0 } };

/** The lean for the way it goes (#4080): forward from the hips, over to the left, and how much of the spine's own is left. */
function wayLean(
	poses: FootPoses | undefined,
	pace: number
): { pitch: number; roll: number; spine: number } {
	if (!poses) return { pitch: leanAt(pace), roll: 0, spine: 1 };
	const { side, back, roll, most } = WAY_LEAN;
	const v = Math.hypot(poses.ahead, poses.left);
	const f = v > 1e-6 ? poses.ahead / v : 1;
	const l = v > 1e-6 ? poses.left / v : 0;
	const lean = leanAt(v);
	return {
		pitch: lean * (side + (f > 0 ? 1 - side : side - back) * f),
		roll: clamp(lean * roll * l + poses.bank, -most, most),
		spine: clamp(0.3 + (f > 0 ? 0.7 : 0.3) * f, 0, 1)
	};
}

/**
 * `reach` for a foot turned `yaw` to the left about the middle of the body
 * (#4080), its hip joint `hip` m out to the left: the whole leg turns about
 * its own line, so the knee goes the way the toes do.
 */
function swivel(hip: number, yaw: number, x: number, down: number, z: number) {
	if (yaw === 0) return reach(x, down, z);
	const c = Math.cos(yaw);
	const s = Math.sin(yaw);
	const dx = x + hip * (c - 1);
	const dz = z - hip * s;
	return reach(dx * c - dz * s, down, dx * s + dz * c);
}

/** The brake's angles (#4080, `BRAKE_POSE`), over the look and the feet `stood` has. */
function braking({ ahead: f, left: l, foot }: FootPoses['brake'], stood: Angles): Angles {
	const B = BRAKE_POSE;
	// How far under the ankle each sole's lowest point is, so both feet touch.
	const heel = -SOLE.y - SOLE.heel * Math.sin(-B.heel);
	const toes = -SOLE.y + SOLE.toe * Math.sin(B.toes);
	const front = reach(B.front * l, B.down, B.front * f);
	const side = foot === 'L' ? -1 : 1;
	const rear = reach(side * 0.05 * Math.abs(l), B.down + heel - toes, -B.rear * f);
	const [L, R] = foot === 'L' ? [front, rear] : [rear, front];
	const [tipL, tipR] = foot === 'L' ? [B.heel, B.toes] : [B.toes, B.heel];
	return {
		...stood,
		pitch: -B.back * f,
		lean: -B.bend * f,
		twist: 0,
		thighL: L.thigh,
		thighR: R.thigh,
		splayL: L.splay,
		splayR: R.splay,
		kneeL: L.knee,
		kneeR: R.knee,
		ankleL: L.ankle + tipL,
		ankleR: R.ankle + tipR,
		drop: B.drop,
		swingL: B.swing,
		swingR: B.swing,
		elbow: B.elbow,
		curl: 0.7,
		nod: 0,
		gap: 0,
		roll: -B.back * l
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
 * from 0 to `planted` and swinging from there to 2, repeating): +1 forward ..
 * -1 back. Planted under 1, both feet are up for part of the cycle: a run.
 * Planted, it goes back at an even rate, so it keeps pace with a body moving
 * at an even speed and never skates; swinging, it comes through on a cubic
 * that leaves and lands at the planted rate, so lift-off and touch-down
 * never jerk. With how far up the swing has it, 0 planted.
 */
export function footTrack(stride: number, planted = 1): { along: number; up: number } {
	const p = stride - 2 * Math.floor(stride / 2);
	if (p < planted) return { along: 1 - (2 * p) / planted, up: 0 };
	const swing = 2 - planted;
	const q = (p - planted) / swing;
	// The planted rate, over the swing's span of the cycle.
	const rate = (-2 * swing) / planted;
	return {
		along: -1 + 2 * q * q * (3 - 2 * q) + rate * q * (q - 1) * (2 * q - 1),
		up: Math.sin(Math.PI * q)
	};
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
		pitch: 0,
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
		nod: -0.25,
		gap: 0,
		breath: 0,
		...SQUARE
	};
}

/**
 * Crouched (#416): down on the right knee, the left foot planted ahead, leaning
 * in over it. The hips come down until the knee and the front foot touch.
 */
const KNEEL: Angles = {
	pitch: 0,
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
	nod: -0.3,
	gap: 0,
	breath: 0,
	...SQUARE
};

/**
 * The tuck and roll off the Cyclone (#4093, ./tumble), a silhouettes guess, not yet seen
 * by David: knees to the chest, back round, chin in and the arms about the shins.
 */
const BALL: Angles = {
	...KNEEL,
	pitch: 0,
	lean: 1.05,
	thighL: 2.0,
	thighR: 2.15,
	splayL: 0.12,
	splayR: -0.12,
	kneeL: 2.35,
	kneeR: 2.2,
	ankleL: 0.5,
	ankleR: 0.5,
	drop: 1.2,
	swingL: 1.0,
	swingR: 0.9,
	elbow: 1.15,
	curl: 1.1,
	nod: 1.1
};

/**
 * Sat in a car (#1333), a silhouettes guess (Taste.md), from the rig's own
 * joints: low in the seat as a car's driver sits (#1646: the cars' cabins are
 * only 1.2 m from floor to roof), the knees up and open either side of the
 * wheel (`open`), the soles flat on the floor (`seatedLegs`), the
 * chest a touch forward (`lean`): the suit's own back slopes more than the
 * seat's (#2461). The driver's fists go to the car's own wheel (`wheelArms`),
 * or with none told are held out before the chest (`wheel`); the passenger's
 * rest on the knees (`lap`). `hips` is the hip joint's height over the floor
 * the pose sits on (core/drive seatSpot puts that floor in the car).
 */
export const SEATED = {
	hips: 0.27,
	ankle: 0.515,
	open: 0.65,
	lean: 0.08,
	wheel: { drop: 1.4, swing: 0.95, elbow: 0.8, curl: 1.2 },
	lap: { drop: 1.5, swing: 0.3, elbow: 0.9, curl: 0.5 }
} as const;

/**
 * Astride a bike (#2894), the plain rider's crouch: leant forward over it, each
 * ankle `ankle` from its hip joint (m: out, down and ahead of it), the head up.
 */
export const ASTRIDE = {
	lean: 0.5,
	nod: -0.35,
	ankle: { out: 0.1, down: 0.37, ahead: 0 }
} as const;

function astrideAngles(): Angles {
	const { lean, nod, ankle } = ASTRIDE;
	const leg = reach(ankle.out, ankle.down, ankle.ahead);
	return {
		...seatedAngles('driver'),
		lean,
		nod,
		thighL: leg.thigh,
		thighR: leg.thigh,
		splayL: leg.splay,
		splayR: -leg.splay,
		kneeL: leg.knee,
		kneeR: leg.knee,
		ankleL: leg.ankle,
		ankleR: leg.ankle
	};
}

/** The seated angles (#1333) for a seat: the driver's hands on the wheel, the passenger's in the lap. */
function seatedAngles(seat: 'driver' | 'passenger'): Angles {
	const S = SEATED;
	const arms = seat === 'driver' ? S.wheel : S.lap;
	return {
		pitch: 0,
		lean: S.lean,
		twist: 0,
		// The legs are `seatedLegs`'.
		thighL: 0,
		thighR: 0,
		splayL: 0,
		splayR: 0,
		kneeL: 0,
		kneeR: 0,
		ankleL: 0,
		ankleR: 0,
		drop: arms.drop,
		swingL: arms.swing,
		swingR: arms.swing,
		elbow: arms.elbow,
		curl: arms.curl,
		nod: 0,
		gap: 0,
		breath: 0,
		...SQUARE
	};
}

/**
 * The seated legs (#2461): the ankles `SEATED.ankle` ahead of the hips, soles
 * flat on the floor and toes ahead, the knees fallen open about the line from
 * hip to ankle, so they pass either side of the wheel and under the dash.
 */
function seatedLegs(): Partial<Record<PilotJoint, Quat>> {
	const down = SEATED.hips + PILOT_REST.upper_leg_L.at.y + SOLE.y;
	const { thigh, knee } = reach(0, down, SEATED.ankle);
	// Turned about the unit line from the hip to the ankle: the left knee out to +x.
	const d = Math.hypot(down, SEATED.ankle);
	const s = -Math.sin(SEATED.open / 2);
	const open = {
		x: 0,
		y: (-down / d) * s,
		z: (SEATED.ankle / d) * s,
		w: Math.cos(SEATED.open / 2)
	};
	const up = multiply(open, about('x', -thigh));
	const shin = multiply(up, about('x', knee));
	const foot = { x: -shin.x, y: -shin.y, z: -shin.z, w: shin.w };
	return {
		upper_leg_L: up,
		lower_leg_L: about('x', knee),
		foot_L: foot,
		upper_leg_R: { ...up, y: -up.y, z: -up.z },
		lower_leg_R: about('x', knee),
		foot_R: { ...foot, y: -foot.y, z: -foot.z }
	};
}

/**
 * David's TRELLIS pilot's left arm (m, #649, #2461; the right is its mirror to
 * a centimetre): its shoulder in the chest's frame, set further back than the
 * rig's rest, the upper arm, and the forearm to the middle of the closed fist.
 */
export const ARM = {
	shoulder: { x: 0.198, y: 0.147, z: -0.075 },
	upper: 0.227,
	fist: 0.315
} as const;

/**
 * The River City cars' steering wheel (#2461), one model in them all: the
 * rim's radius (m) to the middle of its tube, how far its top leans away from
 * upright (rad), and how far up the rim from level the hands hold it (rad).
 */
export const WHEEL_RIM = { radius: 0.155, rake: 1.08, grip: 0.25 } as const;

/** Where the driver's left fist holds the wheel, in the model's frame (m); the right's is its mirror. */
export function wheelGrip(wheel: WheelSpot): Vec3 {
	const { radius, rake, grip } = WHEEL_RIM;
	const up = radius * Math.sin(grip);
	return {
		x: radius * Math.cos(grip),
		y: wheel.up + up * Math.cos(rake),
		z: wheel.ahead + up * Math.sin(rake)
	};
}

/**
 * The driver's arms on the wheel (#2461): each fist to the rim, the elbow
 * hanging down and out. Two bones reaching a point, turned so the elbow's own
 * fold (about the arm's y, `rotations`) lies in the plane the elbow hangs in.
 */
function wheelArms(
	wheel: WheelSpot,
	/** How the body sits: the hips over the floor (m), and the chest's lean. */
	sat: { readonly hips: number; readonly lean: number } = SEATED
): Partial<Record<PilotJoint, Quat>> {
	const lean = about('x', sat.lean);
	// The chest, up the leant spine from the hips.
	const spine = PILOT_REST.spine.at.y;
	const rise = rotateVector(about('x', sat.lean * 0.6), {
		x: 0,
		y: PILOT_REST.chest.at.y,
		z: 0
	});
	const grip = wheelGrip(wheel);
	// The fist and the way the elbow hangs, from the shoulder, in the chest's frame.
	const back = { ...lean, x: -lean.x };
	const inChest = rotateVector(back, {
		x: grip.x,
		y: grip.y - sat.hips - spine - rise.y,
		z: grip.z - rise.z
	});
	const to = sub(inChest, ARM.shoulder);
	const a = ARM.upper,
		b = ARM.fist;
	const d = clamp(length(to), Math.abs(a - b) + 1e-3, a + b - 1e-3);
	const fold = Math.acos(clamp((d * d - a * a - b * b) / (2 * a * b), -1, 1));
	// The arm at rest along +x, folded: turned about its own y until the fist lies along +x.
	const swing = about('y', Math.atan2(b * Math.sin(fold), a + b * Math.cos(fold)));
	const u = scale(to, 1 / length(to));
	// Square to the reach, the way opposite the elbow's: the fold's z side.
	const hang = rotateVector(back, ELBOW_HANG);
	const w0 = sub(scale(u, dot(hang, u)), hang);
	const w = scale(w0, 1 / length(w0));
	const armL = multiply(fromAxes(u, cross(w, u), w), swing);
	return {
		upper_arm_L: armL,
		lower_arm_L: about('y', -fold),
		// Mirrored across the body.
		upper_arm_R: { x: armL.x, y: -armL.y, z: -armL.z, w: armL.w },
		lower_arm_R: about('y', fold),
		hand_L: IDENTITY,
		hand_R: IDENTITY
	};
}

/** The way the driver's left elbow hangs from the line of the reach (model frame): down, a little out. */
const ELBOW_HANG: Vec3 = { x: 0.35, y: -1, z: 0 };

/** The rotation taking x, y and z to the square unit axes `x`, `y` and `z`. */
function fromAxes(x: Vec3, y: Vec3, z: Vec3): Quat {
	// From the largest of the four, so nothing divides by a near zero.
	const t = [
		1 + x.x + y.y + z.z,
		1 + x.x - y.y - z.z,
		1 - x.x + y.y - z.z,
		1 - x.x - y.y + z.z
	] as const;
	const most = Math.max(...t);
	const q =
		most === t[0]
			? { x: y.z - z.y, y: z.x - x.z, z: x.y - y.x, w: most }
			: most === t[1]
				? { x: most, y: x.y + y.x, z: z.x + x.z, w: y.z - z.y }
				: most === t[2]
					? { x: x.y + y.x, y: most, z: y.z + z.y, w: z.x - x.z }
					: { x: z.x + x.z, y: y.z + z.y, z: most, w: x.y - y.x };
	return normalizeQuat(q);
}

/** In the air (#416): the knees tucked, one ahead, the arms out a little for balance. */
const AIRBORNE: Angles = {
	pitch: 0,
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
	nod: 0,
	gap: 0,
	breath: 0,
	...SQUARE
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

/** How much of a tip to the side the neck takes back out (#4080). */
const LEVEL = 0.6;
/** Pitched forward by `pitch`, then over by `roll` about z. */
const tilt = (roll: number, pitch: number): Quat =>
	roll ? multiply(about('z', roll), about('x', pitch)) : about('x', pitch);
/** Turned `yaw` about the up axis, over by `roll`, nodded `nod`. */
const gaze = (yaw: number, roll: number, nod: number): Quat =>
	yaw ? multiply(about('y', yaw), tilt(roll, nod)) : tilt(roll, nod);
/** A thigh swung forward by `swing` and out by `splay`, its leg turned `yaw` about the up axis. */
const thigh = (yaw: number, splay: number, swing: number): Quat => {
	const q = multiply(about('z', splay), about('x', -swing));
	return yaw ? multiply(about('y', yaw), q) : q;
};

/** The joints' rotations from the angles; the right arm carrying the kit by `carry` (#862). */
function rotations(a: Angles, carry = 0): Partial<Record<PilotJoint, Quat>> {
	const k = clamp(carry, 0, 1);
	const mix = (from: number, to: number) => from + (to - from) * k;
	const swingR = a.swingR * mix(1, CARRY_ARM.swing);
	// A breath (#1001): the chest tips back, the shoulders lift the arms, the head bobs.
	const chestUp = BREATH.chest * a.breath;
	const shoulders = BREATH.shoulder * a.breath;
	const bob = BREATH.head * a.breath;
	const drop = a.drop - shoulders;
	const dropR = mix(a.drop, CARRY_ARM.drop) - shoulders;
	const elbowR = mix(a.elbow, CARRY_ARM.elbow);
	const curlR = mix(a.curl, CARRY_ARM.curl);
	// Down from the T-pose first, then swung forward about the shoulder's x.
	const armL = multiply(about('x', -a.swingL), about('z', -drop));
	const armR = multiply(about('x', -swingR), about('z', dropR));
	const back = a.roll
		? multiply(about('x', -a.pitch), about('z', a.roll / 2))
		: about('x', -a.pitch);
	return {
		// The hips never turn about the up axis: they would drag the planted foot
		// round (#541). They pitch forward (#659), and the thighs turn back by as
		// much, so the legs reach where the stride puts them.
		// Half the tip to a side is theirs too (#4080), the thighs turned back again.
		hips: tilt(-a.roll / 2, a.pitch),
		spine: tilt(-a.roll / 2, a.lean * 0.6),
		chest: multiply(about('y', 0.5 * a.twist + a.chestYaw), about('x', a.lean * 0.4 - chestUp)),
		// The neck takes the chest's tip back out, so the head only bobs.
		// The look (#4080): what the chest has not turned, the neck and head do; and they level most of a tip.
		neck: gaze(
			0.4 * (a.headYaw - a.chestYaw),
			a.roll * LEVEL,
			a.nod * 0.5 - a.lean * 0.4 - a.pitch * PILOT_LEAN.head * 0.5 + chestUp
		),
		head: gaze(
			0.6 * (a.headYaw - a.chestYaw),
			0,
			a.nod * 0.5 - a.lean * 0.3 - a.pitch * PILOT_LEAN.head * 0.5 + bob
		),
		upper_leg_L: multiply(back, thigh(a.yawL, a.splayL, a.thighL)),
		upper_leg_R: multiply(back, thigh(a.yawR, a.splayR, a.thighR)),
		lower_leg_L: about('x', a.kneeL),
		lower_leg_R: about('x', a.kneeR),
		// Rolled back against the thigh's splay, so a side-step keeps the sole flat.
		foot_L: multiply(about('x', a.ankleL), about('z', -a.splayL)),
		foot_R: multiply(about('x', a.ankleR), about('z', -a.splayR)),
		upper_arm_L: armL,
		upper_arm_R: armR,
		// The forearm along the upper arm's x: about its y, it folds forward.
		lower_arm_L: about('y', -a.elbow),
		lower_arm_R: about('y', elbowR),
		hand_L: about('z', -0.15),
		hand_R: about('z', 0.15),
		fingers_1_L: about('z', -a.curl),
		fingers_2_L: about('z', -a.curl * 1.2),
		thumb_L: about('y', -a.curl * 0.6),
		fingers_1_R: about('z', curlR),
		fingers_2_R: about('z', curlR * 1.2),
		thumb_R: about('y', curlR * 0.6)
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

/** Every joint's place and turn in the model's frame (#971 S6: the fist's frame, for the held things' check). */
export function jointFrames(pose: PilotBodyPose): {
	at: Record<PilotJoint, Vec3>;
	turn: Record<PilotJoint, Quat>;
} {
	return solve(pose);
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
 * #4080's poses under what wins over them: the radar button and the kit have
 * the shoulders' turn, the button the head's too. (The crouch, the jump, the
 * slide and the guard are blended over the whole of `standing`.)
 */
function yielded(poses: FootPoses, input: PilotBodyInput): FootPoses {
	const free = 1 - clamp(input.press ?? 0, 0, 1);
	const chest = poses.chest * free * (1 - clamp(input.carry ?? 0, 0, 1));
	return { ...poses, look: poses.look * free, chest };
}

/** The reactions (#4082) at `rest` of themselves, and what wants the arms or the body for something the player pressed. */
function yieldedTo(r: Reacting, rest: number, brace: number, input: PilotBodyInput): Reacting {
	const idle = rest * (1 - brace) * (1 - clamp(input.press ?? 0, 0, 1));
	return {
		...r,
		claw: r.claw * rest,
		glass: r.glass * rest,
		land: r.land * idle * (1 - clamp(input.air, 0, 1)),
		flinch: r.flinch * idle * (1 - clamp(input.air, 0, 1))
	};
}

/**
 * The pose for this frame. On the ground the lowest contact touches y = 0;
 * in the air the hips keep their height and the legs tuck under them.
 */
export function pilotBody(input: PilotBodyInput): PilotBodyPose {
	// On a bike (#2894): the whole pose, the hips on its saddle.
	if (input.seat && input.astride !== undefined)
		return {
			joints: {
				...rotations(astrideAngles()),
				...(input.wheel ? wheelArms(input.wheel, { hips: input.astride, lean: ASTRIDE.lean }) : {})
			},
			lift: { x: 0, y: input.astride - PILOT_REST.hips.at.y, z: 0 }
		};
	// In a car (#1333): the whole pose, the hips on the seat over the floor.
	if (input.seat)
		return {
			joints: {
				...rotations(seatedAngles(input.seat)),
				...seatedLegs(),
				...(input.seat === 'driver' && input.wheel ? wheelArms(input.wheel) : {})
			},
			lift: { x: 0, y: SEATED.hips - PILOT_REST.hips.at.y, z: 0 }
		};
	const air = clamp(input.air, 0, 1);
	const w = poseWeights(input);
	const travel = input.travel ?? 0;
	const pace = input.pace ?? clamp(input.gait, 0, 1) * PILOT_LEAN.jog.pace;
	const poses = input.poses && yielded(input.poses, input);
	const aim = input.aim;
	const slide = clamp(input.slide ?? 0, 0, 1) * (1 - air);
	const lies = clamp(input.lying?.k ?? 0, 0, 1) * (1 - clamp(input.guard ?? 0, 0, 1));
	const ball = clamp(input.tumble?.k ?? 0, 0, 1) * (1 - clamp(input.guard ?? 0, 0, 1));
	// The shooting stance (#4081): what has the other hand, or the whole body, wins over it.
	const stance = input.brace;
	const brace =
		clamp(stance?.k ?? 0, 0, 1) *
		(1 - clamp(input.press ?? 0, 0, 1)) *
		(1 - clamp(input.carry ?? 0, 0, 1)) *
		(1 - slide) *
		(1 - lies) *
		(1 - ball);
	// The reactions (#4082): the guard, a throw, the slide and the roll win over them.
	const rest = (1 - clamp(input.guard ?? 0, 0, 1)) * (1 - slide) * (1 - lies) * (1 - ball);
	const reacts = input.reacts && rest > 0 ? yieldedTo(input.reacts, rest, brace, input) : undefined;
	const upright = standing(input.stride, input.gait, travel, input.moving, pace, poses);
	const steps = clamp(input.moving ?? smoothstep(0, STAND_WALK.still, input.gait), 0, 1);
	const plant = brace * (1 - steps) * (1 - (poses?.brake.k ?? 0));
	const parts: [Angles, number][] = [
		[
			stance && plant > 0 ? planted(upright, stance.side, poses?.feet ?? PLANTED, plant) : upright,
			w.stand
		]
	];
	if (w.kneel > 0) parts.push([KNEEL, w.kneel]);
	if (w.crouchWalk > 0) parts.push([crouchWalking(input.stride, travel), w.crouchWalk]);
	if (w.air > 0) {
		const rising = clamp(input.vy / 4, 0, 1);
		parts.push([mixAngles(LANDING, AIRBORNE, rising), w.air]);
	}
	// The slide off the Cyclone (#4042), whatever the legs did before it. The guard and the radar button take the arms.
	const free = input.aim?.side === 'L' ? 'R' : 'L';
	const stood = blend(parts);
	const slid = slide > 0 ? mixAngles(stood, slideAngles(free), slide) : stood;
	// Down where a throw left them (#4073), over all of that but the guard.
	const side = input.lying?.side ?? 'back';
	const lain = lies > 0 ? mixAngles(slid, sprawlAngles(side), lies) : slid;
	// In a ball off the Cyclone (#4093), over all of that but the guard.
	const balled = ball > 0 ? mixAngles(lain, BALL, ball) : lain;
	// Out of the Veritech (#4490): the knees give, from whatever the feet are doing.
	const absorb = clamp(input.absorb ?? 0, 0, 1) * rest * w.stand;
	const given = absorb > 0 ? absorbing(balled, absorb, 1 - brace) : balled;
	const moved = reacts ? reactingAngles(given, reacts, w.stand) : given;
	const shot = stance && brace > 0 ? squaredOff(moved, stance.side, stance.pitch, brace) : moved;
	// The hands at a job (#4083), under all that wins over a reaction, and under a claw and the radar button.
	const atWork =
		rest *
		(1 - brace) *
		(1 - clamp(input.press ?? 0, 0, 1)) *
		(1 - (reacts?.claw ?? 0)) *
		(1 - (reacts?.glass ?? 0));
	const work = input.work?.length && atWork > 0 ? input.work : null;
	const onFeet = (1 - air) * (1 - steps);
	const worked = work ? workingAngles(shot, work, onFeet, atWork) : { angles: shot, forward: 0 };
	const blended = worked.angles;
	if (input.breath)
		blended.breath = clamp(input.breath.idle, 0, 1) * w.stand * breathAt(input.breath.phase);
	// The MIA guard (#1102): whole at 1, so nothing else (a breath, a stride) shows through.
	const guard = clamp(input.guard ?? 0, 0, 1);
	const carry = (input.carry ?? 0) * (1 - guard);
	const angles =
		guard >= 1
			? { ...GUARD_ANGLES }
			: guard > 0
				? mixAngles(blended, GUARD_ANGLES, guard)
				: blended;
	const joints = rotations(angles, carry);
	if (reacts) reactingArms(joints, reacts);
	if (work) {
		const { chest } = solve({ joints: rotations(shot, carry), lift: { x: 0, y: 0, z: 0 } }).turn;
		workingArms(joints, work, worked.forward, chest, atWork);
	}
	if (slide > 0 && guard < 1) slideLayer(joints, free, slide * (1 - guard), carry);
	if (lies > 0)
		joints.hips = slerp(
			joints.hips ?? IDENTITY,
			about('x', side === 'back' ? -Math.PI / 2 : Math.PI / 2),
			lies
		);
	if (ball > 0) joints.hips = multiply(about('x', input.tumble!.turn), joints.hips ?? IDENTITY);
	if (guard > 0)
		for (const [name, q] of Object.entries(guardArms()) as [PilotJoint, Quat][])
			joints[name] = guard >= 1 ? q : slerp(joints[name] ?? IDENTITY, q, guard);
	// The suit's radar button (#1158), over the rest: not over the guard, which is the whole pose.
	const press = clamp(input.press ?? 0, 0, 1) * (1 - guard) * (1 - ball);
	if (press > 0) {
		// The arms the layer's own; nothing the body does shows through them at 1.
		for (const [name, q] of Object.entries(buttonArms()) as [PilotJoint, Quat][])
			joints[name] = press >= 1 ? q : slerp(joints[name] ?? IDENTITY, q, press);
		// The chest bends over it and the head goes down to it, on top of the body's own.
		const b = BUTTON_POSE;
		const on = (name: PilotJoint, q: Quat) =>
			(joints[name] = multiply(joints[name] ?? IDENTITY, slerp(IDENTITY, q, press)));
		on('chest', about('x', b.hunch));
		on('neck', multiply(about('y', b.look / 2), about('x', b.nod / 2 - b.hunch)));
		on('head', multiply(about('y', b.look / 2), about('x', b.nod / 2)));
	}
	// The hand blaster (#2896), under the radar button and the guard, which want the arms.
	const held = aim ? clamp(aim.k, 0, 1) * (1 - guard) * (1 - press) * (1 - ball) : 0;
	if (aim && held > 0) {
		const { turn } = solve({ joints, lift: { x: 0, y: 0, z: 0 } });
		const elbow = BLASTER_POSE.elbow + (SLIDE_POSE.elbow - BLASTER_POSE.elbow) * slide;
		const hip = blasterArm(aim.pitch, aim.side, turn.chest, elbow);
		const both = brace > 0 && stance?.side === aim.side;
		const arms = both ? twoHanded(hip, joints, aim, turn.chest, brace) : hip;
		for (const [name, q] of Object.entries(arms) as [PilotJoint, Quat][])
			joints[name] = held >= 1 ? q : slerp(joints[name] ?? IDENTITY, q, held);
	}
	const lowest = Math.min(
		...contactPoints({ joints, lift: { x: 0, y: 0, z: 0 } }).map((p) => p.y),
		...(lies > 0 ? [lowestOf(joints)] : []),
		...(ball > 0 ? [lowestOf(joints), lowestLimb(joints)] : [])
	);
	// A run's flight (#541) rides up off the floor; the weights already carry the ground's share.
	// The guard (#1102) stands on its feet wherever the blow caught it, so nothing eases on.
	// A ball (#4093) is over where its soles would be, in the air too: it leaves the saddle at the saddle's height.
	const hang = air * (1 - guard) * (1 - ball);
	return {
		joints,
		lift: {
			x: 0,
			y: -lowest * (1 - hang) + angles.gap,
			z: worked.forward - ABSORB_POSE.behind * absorb
		}
	};
}
