import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	contactPoints,
	jointPositions,
	PILOT_JOINTS,
	PILOT_REST,
	pilotBody,
	type PilotBodyInput
} from './pilotRig';

/** The shipped model's glTF JSON: the chunk after the GLB header, no decoding needed. */
function shippedModel() {
	const glb = readFileSync('public/assets/pilot/slice/pilot.glb');
	const length = glb.readUInt32LE(12);
	return JSON.parse(glb.subarray(20, 20 + length).toString('utf8')) as {
		nodes: { name?: string; translation?: number[]; rotation?: number[]; children?: number[] }[];
		skins: { joints: number[] }[];
		materials: { name: string }[];
	};
}

const STAND: PilotBodyInput = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0 };
const lowest = (input: PilotBodyInput) =>
	Math.min(...contactPoints(pilotBody(input)).map((p) => p.y));
/** A run's frames: a second at a jog, 60 frames, about 3.5 footfalls. */
const runFrames = (extra: Partial<PilotBodyInput> = {}) =>
	Array.from({ length: 61 }, (_, i) => ({ ...STAND, stride: i * 0.058, gait: 1, ...extra }));

describe("the pilot's rig (#421)", () => {
	it('is the shipped model’s: every joint, its parent and its rest offset', () => {
		const model = shippedModel();
		const skin = model.skins[0]!.joints.map((j) => model.nodes[j]!.name);
		expect(skin).toEqual([...PILOT_JOINTS]);
		for (const index of model.skins[0]!.joints) {
			const node = model.nodes[index]!;
			const name = node.name as keyof typeof PILOT_REST;
			const rest = PILOT_REST[name];
			const [x, y, z] = node.translation ?? [0, 0, 0];
			expect(rest.at.x, name).toBeCloseTo(x!, 5);
			expect(rest.at.y, name).toBeCloseTo(y!, 5);
			expect(rest.at.z, name).toBeCloseTo(z!, 5);
			// Every rest rotation is the identity, which the poses are written against.
			expect(node.rotation ?? [0, 0, 0, 1], name).toEqual([0, 0, 0, 1]);
			const parent = model.nodes.find((n) => n.children?.includes(index));
			expect(rest.parent, name).toBe(
				parent && PILOT_JOINTS.includes(parent.name as never) ? parent.name : null
			);
		}
	});

	it('drives every joint the model has from the cycle, and none it lacks', () => {
		for (const input of [STAND, ...runFrames(), { ...STAND, crouch: 1 }, { ...STAND, air: 1 }]) {
			expect(Object.keys(pilotBody(input).joints).sort()).toEqual([...PILOT_JOINTS].sort());
		}
	});

	it('stands at rest on the floor: soles at y = 0, the hips where the model has them', () => {
		const pose = pilotBody(STAND);
		expect(pose.lift.y).toBeCloseTo(0, 3);
		expect(lowest(STAND)).toBeCloseTo(0, 6);
		expect(jointPositions(pose).foot_L.y).toBeCloseTo(PILOT_REST.hips.at.y - 0.06 - 0.4 - 0.44, 3);
	});

	it('keeps a foot on the floor through the whole run, neither sunk nor floating', () => {
		for (const input of runFrames())
			expect(lowest(input), `stride ${input.stride}`).toBeCloseTo(0, 6);
	});

	it('runs: the legs and arms swing against each other, the body bobs a little', () => {
		const ahead = jointPositions(pilotBody({ ...STAND, gait: 1, stride: 0 }));
		const behind = jointPositions(pilotBody({ ...STAND, gait: 1, stride: 1 }));
		expect(ahead.foot_L.z).toBeGreaterThan(0.3);
		expect(ahead.foot_R.z).toBeLessThan(-0.3);
		expect(behind.foot_L.z).toBeLessThan(-0.3);
		// The left hand goes back as the left foot comes forward.
		expect(ahead.hand_L.z).toBeLessThan(ahead.hand_R.z);
		const hips = runFrames().map((i) => jointPositions(pilotBody(i)).hips.y);
		const bob = Math.max(...hips) - Math.min(...hips);
		expect(bob).toBeGreaterThan(0.02);
		expect(bob).toBeLessThan(0.15);
	});

	it('moves without popping: no joint jumps between frames at a run, a crouch or a jump', () => {
		// The jump's take-off and landing are eased by the stage over 0.08 s (render/city/footStage).
		const ease = (i: number) => 1 - Math.exp(-i / 4.8);
		const runs: PilotBodyInput[][] = [
			runFrames(),
			runFrames({ gait: 0.6 }),
			// Into the crouch a tenth at a time (core/onfoot/pilot eases it over its 0.12 s), standing and running.
			Array.from({ length: 11 }, (_, i) => ({ ...STAND, crouch: i / 10 })),
			Array.from({ length: 11 }, (_, i) => ({
				...STAND,
				gait: 1,
				stride: 0.4 + i * 0.05,
				crouch: i / 10
			})),
			// Off the ground from a run, up and over, and down again.
			Array.from({ length: 12 }, (_, i) => ({
				...STAND,
				gait: 1,
				stride: 0.3,
				air: ease(i),
				vy: 4.6 - i * 0.16
			})),
			Array.from({ length: 30 }, (_, i) => ({
				...STAND,
				gait: 1,
				stride: 0.3,
				air: 1,
				vy: 4.6 - i * 0.33
			})),
			Array.from({ length: 12 }, (_, i) => ({
				...STAND,
				gait: 1,
				stride: 0.3,
				air: 1 - ease(i),
				vy: -5
			}))
		];
		for (const frames of runs) {
			let worst = 0;
			for (let i = 1; i < frames.length; i++) {
				const a = jointPositions(pilotBody(frames[i - 1]!));
				const b = jointPositions(pilotBody(frames[i]!));
				for (const j of PILOT_JOINTS)
					worst = Math.max(worst, Math.hypot(a[j].x - b[j].x, a[j].y - b[j].y, a[j].z - b[j].z));
			}
			// 12 cm in a 60th of a second is 7 m/s: a hand at a sprint, never a pop.
			expect(worst, JSON.stringify(frames[0])).toBeLessThan(0.12);
		}
	});

	it('keeps the hands off the body and below the shoulders, where the pads would clip', () => {
		const poses = [STAND, ...runFrames(), { ...STAND, crouch: 1 }, { ...STAND, air: 1, vy: 4 }];
		for (const input of poses) {
			const at = jointPositions(pilotBody(input));
			for (const side of ['L', 'R'] as const) {
				const hand = at[`hand_${side}`];
				const shoulder = at[`upper_arm_${side}`];
				expect(hand.y, `${side} ${JSON.stringify(input)}`).toBeLessThan(shoulder.y);
				// Clear of the torso's 0.2 m half width at the hips.
				expect(Math.abs(hand.x - at.hips.x), `${side} ${JSON.stringify(input)}`).toBeGreaterThan(
					0.22
				);
			}
		}
	});

	it('crouches down on the right knee, the left foot planted ahead (#416)', () => {
		const input = { ...STAND, crouch: 1 };
		const at = jointPositions(pilotBody(input));
		const contacts = contactPoints(pilotBody(input));
		expect(lowest(input)).toBeCloseTo(0, 6);
		// The head comes down by a good third of a metre or more.
		expect(at.head.y).toBeLessThan(jointPositions(pilotBody(STAND)).head.y - 0.4);
		// The right knee (contact 5) on the floor, the left sole (contacts 0, 1) too, ahead of it.
		expect(contacts[5]!.y).toBeLessThan(0.03);
		expect(Math.min(contacts[0]!.y, contacts[1]!.y)).toBeLessThan(0.03);
		expect(at.foot_L.z).toBeGreaterThan(at.lower_leg_R.z + 0.3);
	});

	it('tucks its legs in the air, the hips held where they were (#416)', () => {
		const up = { ...STAND, air: 1, vy: 4 };
		const pose = pilotBody(up);
		expect(pose.lift.y).toBeCloseTo(0, 9);
		const at = jointPositions(pose);
		const rest = jointPositions(pilotBody(STAND));
		// The feet come up under the body, the knees forward.
		expect(at.foot_L.y).toBeGreaterThan(rest.foot_L.y + 0.1);
		expect(at.lower_leg_L.z).toBeGreaterThan(0.2);
		// Falling, the legs reach back down for the ground.
		const down = jointPositions(pilotBody({ ...STAND, air: 1, vy: -5 }));
		expect(down.foot_L.y).toBeLessThan(at.foot_L.y);
	});
});
