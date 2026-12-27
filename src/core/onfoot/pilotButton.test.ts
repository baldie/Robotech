import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	BUTTON_AT,
	pilotBody,
	PILOT_JOINTS,
	PILOT_REST,
	type PilotBodyInput,
	type PilotJoint
} from './pilotRig';
import { multiply, rotateVector, type Quat, type Vec3 } from '../math';

const STILL: PilotBodyInput = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0 };
const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 };

/** A pilot's rest offsets, read off the shipped model: its arms are its own. */
function restOf(id: string): Record<PilotJoint, Vec3> {
	const glb = readFileSync(`public/assets/${id}/slice/pilot.glb`);
	const length = glb.readUInt32LE(12);
	const gltf = JSON.parse(glb.subarray(20, 20 + length).toString('utf8')) as {
		nodes: { name?: string; translation?: number[] }[];
	};
	const rest = {} as Record<PilotJoint, Vec3>;
	for (const node of gltf.nodes) {
		if (!PILOT_JOINTS.includes(node.name as PilotJoint)) continue;
		const [x, y, z] = node.translation ?? [0, 0, 0];
		rest[node.name as PilotJoint] = { x: x!, y: y!, z: z! };
	}
	return rest;
}

/** Every joint's place and turn for a pose, on a pilot's bones: David's TRELLIS pilot's (#649). */
function frames(input: PilotBodyInput, id = 'pilot-trellis') {
	const rest = restOf(id);
	const pose = pilotBody(input);
	const at = {} as Record<PilotJoint, Vec3>;
	const turn = {} as Record<PilotJoint, Quat>;
	for (const name of PILOT_JOINTS) {
		const parent = PILOT_REST[name].parent;
		const own = pose.joints[name] ?? IDENTITY;
		if (!parent) {
			at[name] = { ...rest[name] };
			turn[name] = own;
			continue;
		}
		const r = rotateVector(turn[parent], rest[name]);
		at[name] = { x: at[parent].x + r.x, y: at[parent].y + r.y, z: at[parent].z + r.z };
		turn[name] = multiply(turn[parent], own);
	}
	return { at, turn };
}

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The button's place and the way its face looks, and the right fist's end, in the model's frame. */
function contact(input: PilotBodyInput, id?: string) {
	const { at, turn } = frames(input, id);
	const button = add(at.lower_arm_L, rotateVector(turn.lower_arm_L, BUTTON_AT.button));
	const face = rotateVector(turn.lower_arm_L, { x: 0, y: 0, z: 1 });
	const fist = add(at.hand_R, rotateVector(turn.hand_R, { x: -BUTTON_AT.fist, y: 0, z: 0 }));
	return { at, button, face, fist };
}

describe("the suit's radar button pose (#1158), on David's TRELLIS pilot", () => {
	it('puts the right fist on the button at the left cuff', () => {
		const { button, face, fist } = contact({ ...STILL, press: 1 });
		// On its face, not through the forearm: within 2 cm of a point 2 cm off it.
		const off = add(button, { x: face.x * 0.02, y: face.y * 0.02, z: face.z * 0.02 });
		expect(dist(fist, off)).toBeLessThan(0.02);
		// The cuff's face turned up toward the helmet, to be looked at.
		expect(face.y).toBeGreaterThan(0.7);
	});

	it('brings the CVR-3 pilot’s fist to its cuff too (#2911), whose armour has no button', () => {
		const { button, face, fist } = contact({ ...STILL, press: 1 }, 'earth-pilot');
		const off = add(button, { x: face.x * 0.02, y: face.y * 0.02, z: face.z * 0.02 });
		expect(dist(fist, off)).toBeLessThan(0.05);
	});

	it('holds the left forearm across the body before the chest, the right across over it', () => {
		const { at } = contact({ ...STILL, press: 1 });
		// The left wrist in toward the middle and forward of the chest's front (about 0.12 m).
		expect(at.hand_L.x).toBeLessThan(at.lower_arm_L.x - 0.05);
		expect(at.hand_L.z).toBeGreaterThan(0.2);
		// The right forearm comes across to the left of the body's middle, higher than the left's.
		expect(at.hand_R.x).toBeGreaterThan(-0.05);
		expect(at.hand_R.y).toBeGreaterThan(at.hand_L.y);
		// Both elbows by the sides, under the shoulders.
		expect(at.lower_arm_L.y).toBeLessThan(at.upper_arm_L.y - 0.1);
		expect(at.lower_arm_R.y).toBeLessThan(at.upper_arm_R.y - 0.1);
	});

	it('tips the helmet down toward the cuff', () => {
		const rest = frames(STILL);
		const pressed = frames({ ...STILL, press: 1 });
		const ahead = (t: Quat) => rotateVector(t, { x: 0, y: 0, z: 1 });
		expect(ahead(pressed.turn.head).y).toBeLessThan(ahead(rest.turn.head).y - 0.4);
		// ...and a little toward the left, where the cuff is.
		expect(ahead(pressed.turn.head).x).toBeGreaterThan(0.05);
	});

	it('is an upper-body layer: the legs and hips stride on as they were', () => {
		for (const input of [
			STILL,
			{ ...STILL, stride: 1.3, gait: 0.6, moving: 1, pace: 3 },
			{ ...STILL, crouch: 1 },
			{ ...STILL, air: 0.8, vy: 2 }
		]) {
			const without = pilotBody(input);
			const withPress = pilotBody({ ...input, press: 1 });
			for (const name of [
				'hips',
				'spine',
				'upper_leg_L',
				'lower_leg_L',
				'foot_L',
				'upper_leg_R',
				'lower_leg_R',
				'foot_R'
			] as const)
				expect(withPress.joints[name], name).toEqual(without.joints[name]);
			expect(withPress.lift.y).toBeCloseTo(without.lift.y, 9);
		}
	});

	it('keeps the fist on the button walking and running', () => {
		for (const input of [
			{ ...STILL, stride: 0.4, gait: 0.25, moving: 1, pace: 1.3 },
			{ ...STILL, stride: 1.7, gait: 1, moving: 1, pace: 5.2 }
		]) {
			const { button, face, fist } = contact({ ...input, press: 1 });
			const off = add(button, { x: face.x * 0.02, y: face.y * 0.02, z: face.z * 0.02 });
			expect(dist(fist, off)).toBeLessThan(0.02);
		}
	});

	it('holds the fist on the button through a whole slow-walk stride, the legs walking (#1304)', () => {
		// The slow walk while the radar is held (#1236, SCOPE_WALK 1.8 m/s): a stride
		// cycle's frames with the press held at 1, the arm never fighting the walk.
		const legs = new Set<number>();
		for (let i = 0; i <= 24; i++) {
			const input = { ...STILL, stride: (i / 24) * 2, gait: 0.2, moving: 1, pace: 1.8 };
			const { button, face, fist } = contact({ ...input, press: 1 });
			const off = add(button, { x: face.x * 0.02, y: face.y * 0.02, z: face.z * 0.02 });
			expect(dist(fist, off), `frame ${i}`).toBeLessThan(0.02);
			legs.add(Math.round(pilotBody({ ...input, press: 1 }).joints.upper_leg_L!.x * 1000));
		}
		expect(legs.size).toBeGreaterThan(4);
		expect(
			pilotBody({ ...STILL, stride: 0.7, gait: 0.2, moving: 1, pace: 1.8, guard: 1, press: 1 })
		).toEqual(pilotBody({ ...STILL, stride: 0.7, gait: 0.2, moving: 1, pace: 1.8, guard: 1 }));
	});

	it('is nothing at 0, gives way to the MIA guard, and blends in without a pop', () => {
		expect(pilotBody({ ...STILL, press: 0 })).toEqual(pilotBody(STILL));
		expect(pilotBody({ ...STILL, guard: 1, press: 1 })).toEqual(pilotBody({ ...STILL, guard: 1 }));
		let last = pilotBody(STILL);
		let worst = 0;
		for (let i = 1; i <= 20; i++) {
			const next = pilotBody({ ...STILL, press: i / 20 });
			for (const name of PILOT_JOINTS) {
				const a = last.joints[name];
				const b = next.joints[name];
				if (!a || !b) continue;
				const d = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
				worst = Math.max(worst, 2 * Math.acos(Math.min(1, d)));
			}
			last = next;
		}
		expect(worst).toBeLessThan(0.3);
	});
});
