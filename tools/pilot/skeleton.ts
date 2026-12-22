/**
 * The skeleton David's TRELLIS pilot is bound to (#649), engine-free.
 *
 * The joints are the on-foot rig's (src/core/onfoot/pilotRig PILOT_JOINTS),
 * named and ordered the same, so pilotRig poses this model exactly as it posed
 * the old one. Rest is the rig's T-pose, every joint's rest rotation the
 * identity. The legs and the spine keep PILOT_REST's offsets to the
 * millimetre: the feet-on-the-floor solve and the strides that keep the feet
 * from skating are worked out from them. The arms take this model's own
 * lengths, which are shorter than the old pilot's; nothing in the rig's
 * contacts reads an arm.
 *
 * The model was made standing, arms hanging and feet apart, not in a T-pose.
 * So the skin is bound in that pose instead (`bindPose`): the joints'
 * inverse bind matrices are taken with the limbs turned to where the mesh
 * has them, while the nodes keep the T-pose rest. Turning the arms down
 * from the T-pose by pilotRig's standing `drop` puts them back about where
 * they were made.
 *
 * Frame: glTF's, metres, +y up, the pilot facing +z, its left on +x.
 */
import {
	add,
	cross,
	dot,
	length as len,
	multiply,
	rotateVector,
	sub,
	type Quat,
	type Vec3
} from '../../src/core/math';
import { PILOT_JOINTS, PILOT_REST, type PilotJoint } from '../../src/core/onfoot/pilotRig';

export type { PilotJoint };
export { PILOT_JOINTS };

export interface Rest {
	readonly parent: PilotJoint | null;
	readonly at: Vec3;
}

/** Where the model's limbs are, measured off its parts (rig.ts `measure`), m. */
export interface Landmarks {
	readonly shoulder: Record<'L' | 'R', Vec3>;
	readonly elbow: Record<'L' | 'R', Vec3>;
	readonly wrist: Record<'L' | 'R', Vec3>;
	readonly knee: Record<'L' | 'R', Vec3>;
	readonly ankle: Record<'L' | 'R', Vec3>;
}

export const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 };

const norm = (a: Vec3): Vec3 => {
	const l = len(a);
	return { x: a.x / l, y: a.y / l, z: a.z / l };
};
export const conjugate = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

/** The shortest rotation taking unit `a` to unit `b`. */
export function between(a: Vec3, b: Vec3): Quat {
	const u = norm(a);
	const v = norm(b);
	const d = dot(u, v);
	if (d < -0.999999) {
		// Opposite: half a turn about any axis square to them.
		const axis = norm(
			Math.abs(u.x) < 0.9 ? cross(u, { x: 1, y: 0, z: 0 }) : cross(u, { x: 0, y: 1, z: 0 })
		);
		return { ...axis, w: 0 };
	}
	const c = cross(u, v);
	const w = 1 + d;
	const l = Math.hypot(c.x, c.y, c.z, w);
	return { x: c.x / l, y: c.y / l, z: c.z / l, w: w / l };
}

/** A joint's place at rest (m, the model's frame). */
export function restPosition(name: PilotJoint, rest: Readonly<Record<PilotJoint, Rest>>): Vec3 {
	let at: Vec3 = { x: 0, y: 0, z: 0 };
	for (let j: PilotJoint | null = name; j; j = rest[j].parent) at = add(at, rest[j].at);
	return at;
}

/**
 * The model's rest: PILOT_REST, with the arms (shoulder offset, upper arm,
 * forearm, hand) from the landmarks, each straight out along its own side's
 * x in the T-pose.
 */
export function modelRest(marks: Landmarks): Record<PilotJoint, Rest> {
	const rest = Object.fromEntries(
		PILOT_JOINTS.map((j) => [j, { parent: PILOT_REST[j].parent, at: { ...PILOT_REST[j].at } }])
	) as Record<PilotJoint, Rest>;
	const chest = restPosition('chest', rest);
	for (const s of ['L', 'R'] as const) {
		const sign = s === 'L' ? 1 : -1;
		const upper = len(sub(marks.elbow[s], marks.shoulder[s]));
		const lower = len(sub(marks.wrist[s], marks.elbow[s]));
		rest[`upper_arm_${s}`] = { parent: 'chest', at: sub(marks.shoulder[s], chest) };
		rest[`lower_arm_${s}`] = { parent: `upper_arm_${s}`, at: { x: sign * upper, y: 0, z: 0 } };
		rest[`hand_${s}`] = { parent: `lower_arm_${s}`, at: { x: sign * lower, y: 0, z: 0 } };
		// A closed fist: the fingers' joints are kept for the rig, inside the glove, weighted nothing.
		rest[`fingers_1_${s}`] = { parent: `hand_${s}`, at: { x: sign * 0.06, y: -0.006, z: 0.002 } };
		rest[`fingers_2_${s}`] = { parent: `fingers_1_${s}`, at: { x: sign * 0.025, y: -0.003, z: 0 } };
		rest[`thumb_${s}`] = { parent: `hand_${s}`, at: { x: sign * 0.018, y: -0.01, z: 0.035 } };
	}
	return rest;
}

/**
 * Each joint's turn from rest that puts the skeleton in the pose the mesh
 * was made in: the thighs and shins along the model's legs, the feet flat
 * and ahead, the arms along the model's arms, the hands and fingers along
 * the forearms. The spine and head are as at rest.
 */
export function bindPose(
	rest: Readonly<Record<PilotJoint, Rest>>,
	marks: Landmarks
): Record<PilotJoint, Quat> {
	const local = Object.fromEntries(PILOT_JOINTS.map((j) => [j, IDENTITY])) as Record<
		PilotJoint,
		Quat
	>;
	const down = { x: 0, y: -1, z: 0 };
	for (const s of ['L', 'R'] as const) {
		const out = { x: s === 'L' ? 1 : -1, y: 0, z: 0 };
		const hip = restPosition(`upper_leg_${s}`, rest);
		// The thigh turns from straight down to the knee; the shin from the thigh's line to the ankle.
		const thigh = between(down, sub(marks.knee[s], hip));
		const knee = add(hip, rotateVector(thigh, rest[`lower_leg_${s}`].at));
		const shinWorld = between(down, sub(marks.ankle[s], knee));
		local[`upper_leg_${s}`] = thigh;
		local[`lower_leg_${s}`] = multiply(conjugate(thigh), shinWorld);
		// The foot level and ahead, whatever the leg above it does.
		local[`foot_${s}`] = conjugate(shinWorld);
		const upperWorld = between(out, sub(marks.elbow[s], marks.shoulder[s]));
		const upperDir = rotateVector(upperWorld, out);
		const lowerWorld = multiply(between(upperDir, sub(marks.wrist[s], marks.elbow[s])), upperWorld);
		local[`upper_arm_${s}`] = upperWorld;
		local[`lower_arm_${s}`] = multiply(conjugate(upperWorld), lowerWorld);
	}
	return local;
}

/** Every joint's world place and turn, for the rest offsets turned by `local` (m, the model's frame). */
export function forward(
	rest: Readonly<Record<PilotJoint, Rest>>,
	local: Readonly<Record<PilotJoint, Quat>>
): Record<PilotJoint, { at: Vec3; turn: Quat }> {
	const out = {} as Record<PilotJoint, { at: Vec3; turn: Quat }>;
	for (const j of PILOT_JOINTS) {
		const { parent, at } = rest[j];
		if (!parent) {
			out[j] = { at: { ...at }, turn: local[j] };
			continue;
		}
		const p = out[parent];
		out[j] = { at: add(p.at, rotateVector(p.turn, at)), turn: multiply(p.turn, local[j]) };
	}
	return out;
}

/** A column-major 4x4 (glTF's order) that undoes a joint's world place and turn. */
export function inverseBind(at: Vec3, turn: Quat): number[] {
	// The inverse of T(at) R(turn) is R(turn)^-1 T(-at).
	const q = conjugate(turn);
	const { x, y, z, w } = q;
	const m = [
		1 - 2 * (y * y + z * z),
		2 * (x * y + z * w),
		2 * (x * z - y * w),
		0,
		2 * (x * y - z * w),
		1 - 2 * (x * x + z * z),
		2 * (y * z + x * w),
		0,
		2 * (x * z + y * w),
		2 * (y * z - x * w),
		1 - 2 * (x * x + y * y),
		0,
		0,
		0,
		0,
		1
	];
	const t = rotateVector(q, at);
	m[12] = -t.x;
	m[13] = -t.y;
	m[14] = -t.z;
	return m;
}
