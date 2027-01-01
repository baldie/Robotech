import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	contactPoints,
	jointPositions,
	PILOT_JOINTS,
	PILOT_REST,
	pilotBody,
	SEATED,
	jointPositions as seatedJoints,
	CROUCH_WALK,
	STAND_WALK,
	standStrideLength,
	easeMoving,
	easePace,
	easeTravel,
	leanAt,
	pickPilotLean,
	pickCarryPose,
	CARRY_ARM,
	PILOT_LEAN,
	TRAVEL_TURN,
	MOVING,
	poseWeights,
	travelOf,
	type PilotBodyInput
} from './pilotRig';
import { box } from '../collision/proxy';
import { multiply, rotateVector } from '../math';
import { createPilot, PILOT, stepPilot, strideLengthAt, type FootIntent } from './pilot';

/** The shipped model's glTF JSON: the chunk after the GLB header, no decoding needed. */
function shippedModel(model = 'pilot') {
	const glb = readFileSync(`public/assets/${model}/slice/pilot.glb`);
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

	it.each([
		['David’s TRELLIS pilot’s (#649)', 'pilot-trellis'],
		['the Earth pilot’s (#3401)', 'earth-pilot']
	])('is %s too: the legs and spine to the millimetre, its own arms', (_, id) => {
		const model = shippedModel(id);
		const skin = model.skins[0]!.joints.map((j) => model.nodes[j]!.name);
		expect(skin).toEqual([...PILOT_JOINTS]);
		const arm = /^(upper_arm|lower_arm|hand|fingers_1|fingers_2|thumb)_/;
		for (const index of model.skins[0]!.joints) {
			const node = model.nodes[index]!;
			const name = node.name as keyof typeof PILOT_REST;
			const [x, y, z] = node.translation ?? [0, 0, 0];
			expect(node.rotation ?? [0, 0, 0, 1], name).toEqual([0, 0, 0, 1]);
			const parent = model.nodes.find((n) => n.children?.includes(index));
			expect(PILOT_REST[name].parent, name).toBe(
				parent && PILOT_JOINTS.includes(parent.name as never) ? parent.name : null
			);
			if (arm.test(name)) {
				// Out along its own side in the T-pose, as the poses are written for.
				if (/^(lower_arm|hand)_/.test(name)) {
					expect(Math.sign(x!), name).toBe(name.endsWith('_L') ? 1 : -1);
					expect(Math.abs(y!) + Math.abs(z!), name).toBeLessThan(1e-6);
				}
				continue;
			}
			expect(x, name).toBeCloseTo(PILOT_REST[name].at.x, 5);
			expect(y, name).toBeCloseTo(PILOT_REST[name].at.y, 5);
			expect(z, name).toBeCloseTo(PILOT_REST[name].at.z, 5);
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

	it('keeps a foot on the floor walking, and at a run is never under it nor far off it', () => {
		for (const input of standFrames(1.2))
			expect(lowest(input), `stride ${input.stride}`).toBeCloseTo(0, 6);
		let flight = 0;
		for (const input of runFrames()) {
			const low = lowest(input);
			expect(low, `stride ${input.stride}`).toBeGreaterThan(-1e-6);
			// Both feet up between footfalls (#541): a run's flight, a hand's breadth or so.
			expect(low, `stride ${input.stride}`).toBeLessThan(0.16);
			if (low > 0.01) flight++;
		}
		expect(flight).toBeGreaterThan(5);
	});

	it('runs: the legs and arms swing against each other, the body bobs a little', () => {
		const ahead = jointPositions(pilotBody({ ...STAND, gait: 1, stride: 0 }));
		const behind = jointPositions(pilotBody({ ...STAND, gait: 1, stride: 1 }));
		expect(ahead.foot_L.z).toBeGreaterThan(0.25);
		expect(ahead.foot_R.z).toBeLessThan(-0.25);
		expect(behind.foot_L.z).toBeLessThan(-0.25);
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

/**
 * On its feet at `pace` (m/s), 60 frames a second (#541): the gait and the cycle as ./pilot
 * steps them at that pace held.
 */
const standFrames = (pace: number, extra: Partial<PilotBodyInput> = {}, seconds = 2) => {
	const gait = Math.min(1, pace / PILOT.jog);
	const perFrame = pace / strideLengthAt(0, PILOT, gait) / 60;
	return Array.from({ length: Math.round(seconds * 60) + 1 }, (_, i) => ({
		...STAND,
		gait,
		pace,
		stride: 0.1 + i * perFrame,
		...extra
	}));
};

/** Crouched and moving at the crouch's pace (#521): gait is pace over the jog, as ./pilot sets it. */
const CROUCH_GAIT = PILOT.crouchSpeed / PILOT.jog;
const crouchFrames = (extra: Partial<PilotBodyInput> = {}, from = 0, footfalls = 2) =>
	Array.from({ length: Math.round(footfalls * 60) + 1 }, (_, i) => ({
		...STAND,
		crouch: 1,
		gait: CROUCH_GAIT,
		moving: 1,
		stride: from + i / 60,
		...extra
	}));

/**
 * How far the foot on the floor slides back under the body per footfall (m, along the model's
 * `axis`): the lowest foot from one sample to the next while it stays the lowest. Walking without
 * skating, that is the stride length the body moves per footfall (./pilot strideLengthAt).
 */
function plantedTravel(frames: PilotBodyInput[], axis: 'x' | 'z'): number {
	let moved = 0;
	let span = 0;
	let was: { foot: number; at: number; stride: number } | null = null;
	for (const input of frames) {
		const points = contactPoints(pilotBody(input));
		let low = 0;
		for (let i = 1; i < points.length; i++) if (points[i]!.y < points[low]!.y) low = i;
		if (points[low]!.y > 1e-4) {
			was = null;
			continue;
		}
		const foot = low < 3 ? 0 : 3;
		const at = points[foot]![axis];
		if (was && was.foot === foot) {
			moved += at - was.at;
			span += input.stride - was.stride;
		}
		was = { foot, at, stride: input.stride };
	}
	return moved / span;
}

/**
 * The most the planted foot moves over the ground (m) while it stays planted: the body going on
 * `perFootfall` metres a footfall along the model's `axis`. Zero is a foot that never skates.
 */
function plantedDrift(frames: PilotBodyInput[], axis: 'x' | 'z', perFootfall: number): number {
	let worst = 0;
	let was: { foot: number; at: number } | null = null;
	for (const input of frames) {
		const points = contactPoints(pilotBody(input));
		let low = 0;
		for (let i = 1; i < points.length; i++) if (points[i]!.y < points[low]!.y - 1e-9) low = i;
		// Both feet up, a run's flight (#541): nothing on the floor to skate.
		if (points[low]!.y > 1e-4) {
			was = null;
			continue;
		}
		const foot = low < 3 ? 0 : 3;
		const at = points[foot]![axis] + input.stride * perFootfall;
		if (was && was.foot === foot) worst = Math.max(worst, Math.abs(at - was.at));
		else was = { foot, at };
	}
	return worst;
}

describe('the pilot crouch-walks (#521)', () => {
	it('picks its pose from crouch, pace and air: stand, kneel, crouch-walk or jump', () => {
		expect(poseWeights({ ...STAND })).toEqual({ stand: 1, kneel: 0, crouchWalk: 0, air: 0 });
		expect(poseWeights({ ...STAND, gait: 1 })).toEqual({
			stand: 1,
			kneel: 0,
			crouchWalk: 0,
			air: 0
		});
		expect(poseWeights({ ...STAND, crouch: 1 })).toEqual({
			stand: 0,
			kneel: 1,
			crouchWalk: 0,
			air: 0
		});
		expect(poseWeights({ ...STAND, crouch: 1, gait: CROUCH_GAIT })).toEqual({
			stand: 0,
			kneel: 0,
			crouchWalk: 1,
			air: 0
		});
		expect(poseWeights({ ...STAND, crouch: 1, gait: CROUCH_GAIT, air: 1 }).air).toBe(1);
		// The stage's eased `moving` decides it when given: from the ground speed, not the gait.
		expect(poseWeights({ ...STAND, crouch: 1, gait: 0, moving: 1 }).crouchWalk).toBe(1);
		expect(poseWeights({ ...STAND, crouch: 1, gait: CROUCH_GAIT, moving: 0 }).kneel).toBe(1);
		expect(poseWeights({ ...STAND, crouch: 1, moving: 0.25 })).toEqual({
			stand: 0,
			kneel: 0.75,
			crouchWalk: 0.25,
			air: 0
		});
		// Every blend sums to one, and the walk grows with the pace, never jumping in.
		let last = 0;
		for (let g = 0; g <= 0.5; g += 0.01) {
			for (const crouch of [0, 0.3, 1])
				for (const air of [0, 0.5]) {
					const w = poseWeights({ ...STAND, gait: g, crouch, air });
					expect(w.stand + w.kneel + w.crouchWalk + w.air).toBeCloseTo(1, 9);
				}
			const walk = poseWeights({ ...STAND, crouch: 1, gait: g }).crouchWalk;
			expect(walk).toBeGreaterThanOrEqual(last);
			expect(walk - last).toBeLessThan(0.2);
			last = walk;
		}
	});

	it('moves its legs crouched, rather than sliding along on one knee', () => {
		const frames = crouchFrames();
		const feet = frames.map((i) => jointPositions(pilotBody(i)).foot_L.z);
		expect(Math.max(...feet) - Math.min(...feet)).toBeGreaterThan(0.3);
		// Both feet under the body, no knee on the floor: the knees' contacts stay up.
		for (const input of frames) {
			const c = contactPoints(pilotBody(input));
			expect(Math.min(c[2]!.y, c[5]!.y), `stride ${input.stride}`).toBeGreaterThan(0.1);
		}
	});

	it('keeps a foot on the floor and the head down through the crouch-walk', () => {
		const standingHead = jointPositions(pilotBody(STAND)).head.y;
		for (const input of crouchFrames()) {
			expect(lowest(input), `stride ${input.stride}`).toBeCloseTo(0, 6);
			expect(jointPositions(pilotBody(input)).head.y).toBeLessThan(standingHead - 0.4);
		}
	});

	it('plants its feet: the foot on the floor goes back a stride per footfall, no skating', () => {
		const stride = strideLengthAt(1, PILOT);
		const ahead = plantedTravel(crouchFrames(), 'z');
		expect(ahead / -stride).toBeGreaterThan(0.85);
		expect(ahead / -stride).toBeLessThan(1.15);
		// At every moment, not just on average: planted, the foot stays put on the ground.
		expect(plantedDrift(crouchFrames(), 'z', stride)).toBeLessThan(0.01);
		expect(plantedDrift(crouchFrames({ travel: Math.PI }), 'z', -stride)).toBeLessThan(0.01);
		expect(plantedDrift(crouchFrames({ travel: Math.PI / 2 }), 'x', stride)).toBeLessThan(0.01);
		// Backing up, the cycle turns round: the planted foot goes forward under the body.
		const back = plantedTravel(crouchFrames({ travel: Math.PI }), 'z');
		expect(back / stride).toBeGreaterThan(0.85);
		expect(back / stride).toBeLessThan(1.15);
	});

	it('side-steps when it moves sideways: the feet go across, and never cross', () => {
		for (const [travel, sign] of [
			[Math.PI / 2, -1],
			[-Math.PI / 2, 1]
		] as const) {
			for (const frames of [crouchFrames({ travel }), runFrames({ travel })]) {
				// The planted foot goes the other way to the travel, along the model's x (its left).
				expect(Math.sign(plantedTravel(frames, 'x'))).toBe(sign);
				for (const input of frames) {
					const at = jointPositions(pilotBody(input));
					expect(at.foot_L.x - at.foot_R.x, `${travel} ${input.stride}`).toBeGreaterThan(0.1);
				}
			}
		}
	});

	it('goes in and out of the crouch-walk without popping, starting, stopping and turning', () => {
		const ramp = (n: number, f: (t: number) => Partial<PilotBodyInput>) =>
			Array.from({ length: n + 1 }, (_, i) => ({ ...STAND, ...f(i / n) }));
		// Half a second at 60 frames, the stage easing `moving` and ./pilot the gait (over 0.12 s).
		const eased = (go: boolean, pace: number) => {
			let moving = go ? 0 : 1;
			let gait = go ? 0 : CROUCH_GAIT;
			let stride = 0.3;
			return Array.from({ length: 31 }, () => {
				const frame = { ...STAND, crouch: 1, gait, moving, stride };
				moving = easeMoving(moving, 0, go ? pace : 0, 1000 / 60);
				gait += ((go ? CROUCH_GAIT : 0) - gait) * (1 - Math.exp(-1 / 60 / 0.12));
				stride += (gait * PILOT.jog) / strideLengthAt(1, PILOT) / 60;
				return frame;
			});
		};
		const start = eased(true, PILOT.crouchSpeed);
		const stop = eased(false, 0);
		const runs: PilotBodyInput[][] = [
			crouchFrames(),
			crouchFrames({ travel: Math.PI }),
			// From kneeling, off at a crouch, and stopping again: `moving` eased by the stage.
			start,
			stop,
			// Down into the crouch at a run, and back up.
			ramp(10, (t) => ({
				crouch: t,
				gait: 1 - (1 - CROUCH_GAIT) * t,
				moving: 1,
				stride: 0.3 + t * 0.4
			})),
			ramp(10, (t) => ({
				crouch: 1 - t,
				gait: CROUCH_GAIT + (1 - CROUCH_GAIT) * t,
				moving: 1,
				stride: 0.3 + t * 0.4
			})),
			// Turning round to back off: the body turns at 12 rad/s (./pilot), a quarter second.
			ramp(16, (t) => ({
				crouch: 1,
				gait: CROUCH_GAIT,
				moving: 1,
				travel: Math.PI * t,
				stride: 0.2 + t * 0.9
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
			expect(worst, JSON.stringify(frames[0])).toBeLessThan(0.12);
		}
	});

	it('keeps the hands clear of the body crouch-walking', () => {
		for (const input of [...crouchFrames(), ...crouchFrames({ travel: Math.PI / 2 })]) {
			const at = jointPositions(pilotBody(input));
			for (const side of ['L', 'R'] as const) {
				expect(at[`hand_${side}`].y).toBeLessThan(at[`upper_arm_${side}`].y);
				expect(Math.abs(at[`hand_${side}`].x - at.hips.x)).toBeGreaterThan(0.22);
			}
		}
	});

	it('eases into moving from the ground speed, a kneel to a walk over about a fifth of a second', () => {
		let moving = 0;
		const frames: number[] = [];
		for (let i = 0; i < 12; i++)
			frames.push((moving = easeMoving(moving, 0, PILOT.crouchSpeed, 1000 / 60)));
		expect(frames[0]).toBeLessThan(0.3);
		expect(frames[11]).toBeGreaterThan(0.9);
		// Shuffling under the threshold, or stopped, it settles back to still.
		expect(easeMoving(1, 0.1, 0.1, 1000)).toBeLessThan(1e-6);
		expect(easeMoving(0, 0.5, 0, 1000)).toBeGreaterThan(1 - 1e-6);
	});

	it("matches the crouch's stride to ./pilot, so the legs and the ground agree", () => {
		expect(CROUCH_WALK.stride).toBe(PILOT.crouchStrideLength);
	});

	it('reads the way it moves against the way it faces', () => {
		// Facing +z (heading 0): ahead, behind, and to its left, which is the world's -x.
		expect(travelOf(0, 2, 0)).toBeCloseTo(0, 9);
		expect(Math.abs(travelOf(0, -2, 0))).toBeCloseTo(Math.PI, 9);
		expect(travelOf(-2, 0, 0)).toBeCloseTo(Math.PI / 2, 9);
		expect(travelOf(2, 0, 0)).toBeCloseTo(-Math.PI / 2, 9);
		// Facing +x (heading pi/2), moving +x is ahead.
		expect(travelOf(2, 0, Math.PI / 2)).toBeCloseTo(0, 9);
		// Standing still reads as ahead.
		expect(travelOf(0.01, -0.01, 1)).toBe(0);
	});
});

describe('the pilot walks and runs without skating (#541)', () => {
	/** From a slow walk to a jog, and a sprint (whose gait is a jog's). */
	const PACES = [0.5, 0.9, 1.4, 2.2, 3.2, 4.2, PILOT.jog, PILOT.sprint];

	it("matches the stand's stride to ./pilot, so the legs and the ground agree", () => {
		expect(STAND_WALK.walkStride).toBe(PILOT.walkStrideLength);
		expect(STAND_WALK.runStride).toBe(PILOT.strideLength);
		for (let g = 0; g <= 1; g += 0.05)
			expect(standStrideLength(g)).toBeCloseTo(strideLengthAt(0, PILOT, g), 9);
	});

	it('plants its feet at every pace: the foot on the floor stays put, ahead, behind and sideways', () => {
		for (const pace of PACES) {
			const length = strideLengthAt(0, PILOT, Math.min(1, pace / PILOT.jog));
			const frames = (travel: number) => standFrames(pace, { travel });
			expect(plantedDrift(frames(0), 'z', length), `${pace} ahead`).toBeLessThan(0.01);
			expect(plantedDrift(frames(Math.PI), 'z', -length), `${pace} back`).toBeLessThan(0.01);
			expect(plantedDrift(frames(Math.PI / 2), 'x', length), `${pace} left`).toBeLessThan(0.01);
			expect(plantedDrift(frames(-Math.PI / 2), 'x', -length), `${pace} right`).toBeLessThan(0.01);
			expect(
				plantedDrift(frames(Math.PI / 4), 'z', length * Math.SQRT1_2),
				`${pace} diagonal`
			).toBeLessThan(0.01);
			// And it really steps: the planted foot goes back a stride per footfall as the body goes on.
			const back = plantedTravel(frames(0), 'z');
			expect(back / -length, `${pace}`).toBeGreaterThan(0.85);
			expect(back / -length, `${pace}`).toBeLessThan(1.15);
		}
	});

	it('steps short walking slowly and long at a run, and stands tall walking', () => {
		const reachOf = (pace: number) => {
			const feet = standFrames(pace).map((i) => jointPositions(pilotBody(i)).foot_L.z);
			return Math.max(...feet) - Math.min(...feet);
		};
		expect(reachOf(0.9)).toBeLessThan(reachOf(PILOT.jog));
		const restHips = jointPositions(pilotBody(STAND)).hips.y;
		for (const input of standFrames(1.4))
			expect(jointPositions(pilotBody(input)).hips.y).toBeGreaterThan(restHips - 0.1);
		// Still, it stands as the model does: the feet together under the hips.
		const still = jointPositions(pilotBody({ ...STAND, stride: 0.5 }));
		expect(Math.abs(still.foot_L.z)).toBeLessThan(1e-3);
		expect(Math.abs(still.foot_R.z)).toBeLessThan(1e-3);
	});

	it('side-steps walking: the feet go across, and never cross', () => {
		for (const travel of [Math.PI / 2, -Math.PI / 2])
			for (const input of standFrames(1.2, { travel })) {
				const at = jointPositions(pilotBody(input));
				expect(at.foot_L.x - at.foot_R.x, `${travel} ${input.stride}`).toBeGreaterThan(0.1);
			}
	});

	it('moves without popping: walking, running, starting, stopping, speeding up and turning', () => {
		// ./pilot's gait eases over 0.12 s, the stage's `moving` from the ground speed; the cycle
		// goes on at the pace over the stride at that gait.
		const eased = (from: number, to: number, extra: Partial<PilotBodyInput> = {}) => {
			let pace = from;
			let gait = Math.min(1, from / PILOT.jog);
			let moving = from > MOVING.pace ? 1 : 0;
			let stride = 0.3;
			return Array.from({ length: 61 }, () => {
				const frame = { ...STAND, gait, moving, stride, pace, ...extra };
				pace += (to - pace) * (1 - Math.exp(-1 / 60 / 0.1));
				moving = easeMoving(moving, 0, pace, 1000 / 60);
				gait += (Math.min(1, pace / PILOT.jog) - gait) * (1 - Math.exp(-1 / 60 / 0.12));
				stride += pace / strideLengthAt(0, PILOT, gait) / 60;
				return frame;
			});
		};
		const walk = standFrames(1.2);
		const runs: PilotBodyInput[][] = [
			...PACES.slice(0, -1).map((pace) => standFrames(pace)),
			...PACES.slice(0, -1).map((pace) => standFrames(pace, { travel: Math.PI / 2 })),
			eased(0, 1.2),
			eased(1.2, 0),
			eased(0, PILOT.jog),
			eased(PILOT.jog, 0),
			eased(1.2, PILOT.jog),
			eased(PILOT.jog, 1.2),
			eased(0, 1.2, { travel: Math.PI }),
			// Turning round at a walk and a run, as fast as the stage turns the travel (easeTravel).
			...[1.2, PILOT.jog].map((pace) => {
				const frames = Math.ceil((Math.PI / TRAVEL_TURN) * 60);
				return standFrames(pace, {}, frames / 60).map((input, i) => ({
					...input,
					travel: (Math.PI * i) / frames
				}));
			}),
			// Into the crouch and up again walking, and off the ground from a walk.
			walk.slice(0, 11).map((input, i) => ({ ...input, crouch: i / 10, moving: 1 })),
			walk.slice(0, 11).map((input, i) => ({ ...input, crouch: 1 - i / 10, moving: 1 })),
			walk.slice(0, 12).map((input, i) => ({
				...input,
				air: 1 - Math.exp(-i / 4.8),
				vy: 4.6 - i * 0.16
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
			expect(worst, JSON.stringify(frames[0])).toBeLessThan(0.12);
		}
	});

	it('turns the travel round no faster than the legs can follow', () => {
		const frame = 1000 / 60;
		// Ahead to behind: through a side-step, at TRAVEL_TURN.
		let travel = 0;
		const seen: number[] = [];
		for (let i = 0; i < 40; i++) seen.push((travel = easeTravel(travel, 0, -2, 0, frame)));
		expect(Math.abs(seen[0]!)).toBeCloseTo((TRAVEL_TURN * frame) / 1000, 9);
		expect(Math.abs(seen.at(-1)!)).toBeCloseTo(Math.PI, 9);
		// Across the back without going the long way round.
		expect(easeTravel(3, 0, -2, 0.2, frame)).toBeGreaterThan(3);
		expect(easeTravel(-3, 0, -2, -0.2, frame)).toBeLessThan(-3);
		// A wider turn than a frame allows is capped; a small one it follows at once.
		expect(easeTravel(0, -2, 2, 0, frame)).toBeCloseTo((TRAVEL_TURN * frame) / 1000, 9);
		expect(easeTravel(0.1, 0, 2, 0, frame)).toBe(0);
	});

	it('never pops in play: walking and jogging off, stopping, reversing and strafing', () => {
		const floor = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
		const stick = (forward: number, right = 0): FootIntent => ({
			forward,
			right,
			turn: 0,
			tilt: 0,
			sprint: false
		});
		for (const pace of [0.25, 1]) {
			for (const [from, to] of [
				[stick(0), stick(pace)],
				[stick(pace), stick(0)],
				[stick(pace), stick(-pace)],
				[stick(pace), stick(0, pace)],
				[stick(pace), stick(pace * Math.SQRT1_2, -pace * Math.SQRT1_2)]
			] as const) {
				// As render/city/footStage steps it: the pilot, then the stage's easing, then the body.
				let pilot = createPilot({ x: 0, y: 0, z: 0 }, 0);
				let moving = 0;
				let travel = 0;
				let lean = 0;
				let was: ReturnType<typeof jointPositions> | null = null;
				let worst = 0;
				for (let i = 0; i < 150; i++) {
					pilot = stepPilot(pilot, i < 60 ? from : to, 1000 / 60, PILOT, [floor]).pilot;
					moving = easeMoving(moving, pilot.vx, pilot.vz, 1000 / 60);
					travel = easeTravel(travel, pilot.vx, pilot.vz, pilot.facing, 1000 / 60);
					lean = easePace(lean, pilot.vx, pilot.vz, 1000 / 60);
					const at = jointPositions(
						pilotBody({
							...STAND,
							stride: pilot.stride,
							gait: pilot.gait,
							moving,
							travel,
							pace: lean
						})
					);
					if (was && i > 30)
						for (const j of PILOT_JOINTS)
							worst = Math.max(
								worst,
								Math.hypot(at[j].x - was[j].x, at[j].y - was[j].y, at[j].z - was[j].z)
							);
					was = at;
				}
				expect(worst, `${pace} ${JSON.stringify([from, to])}`).toBeLessThan(0.12);
			}
		}
	});
});

describe('the pilot leans in walking and running (#659)', () => {
	/** The torso's lean forward from upright (radians), the hips to the neck. */
	const torso = (input: PilotBodyInput) => {
		const at = jointPositions(pilotBody(input));
		return Math.atan2(at.neck.z - at.hips.z, at.neck.y - at.hips.y);
	};
	/** Where the helmet looks (radians): + down, - up, 0 level. */
	const gaze = (input: PilotBodyInput) => {
		const { joints } = pilotBody(input);
		let q = { x: 0, y: 0, z: 0, w: 1 };
		for (const j of ['hips', 'spine', 'chest', 'neck', 'head'] as const)
			q = multiply(q, joints[j] ?? { x: 0, y: 0, z: 0, w: 1 });
		const ahead = rotateVector(q, { x: 0, y: 0, z: 1 });
		return Math.atan2(-ahead.y, ahead.z);
	};
	const mean = (frames: PilotBodyInput[], f: (i: PilotBodyInput) => number) =>
		frames.reduce((sum, i) => sum + f(i), 0) / frames.length;
	const WALK = PILOT_LEAN.walk.pace;

	it('leans more the faster it goes: none standing, a little walking, more at a jog, most sprinting', () => {
		expect(leanAt(0)).toBe(0);
		for (let v = 0; v < PILOT.sprint; v += 0.1) expect(leanAt(v + 0.1)).toBeGreaterThan(leanAt(v));
		expect(leanAt(PILOT.sprint * 2)).toBe(leanAt(PILOT.sprint));
		expect(PILOT_LEAN.jog.pace).toBe(PILOT.jog);
		expect(PILOT_LEAN.sprint.pace).toBe(PILOT.sprint);
		// The body, over a cycle: each pace leans in further than the last, and further than upright.
		const leans = [WALK, PILOT.jog, PILOT.sprint].map((pace) => mean(standFrames(pace), torso));
		const upright = [WALK, PILOT.jog, PILOT.sprint].map((pace) =>
			mean(standFrames(pace, { pace: 0 }), torso)
		);
		expect(leans[0]).toBeLessThan(leans[1]!);
		expect(leans[1]).toBeLessThan(leans[2]!);
		for (let i = 0; i < 3; i++) expect(leans[i]! - upright[i]!).toBeGreaterThan(0.15);
		// Walking a little: under 20 degrees all told; sprinting, under 40.
		expect(leans[0]).toBeLessThan(0.35);
		expect(leans[2]).toBeLessThan(0.7);
	});

	it('stands upright standing still, the hips not turned at all', () => {
		const still = pilotBody({ ...STAND, stride: 0.5, moving: 0, pace: 0 });
		expect(still.joints.hips).toEqual({ x: 0, y: 0, z: 0, w: 1 });
		expect(Math.abs(torso({ ...STAND, pace: 0 }))).toBeLessThan(1e-9);
		// Absent the stage's pace, it reads the gait: standing, none.
		expect(Math.abs(torso(STAND))).toBeLessThan(1e-9);
	});

	it('eases back upright as it stops, without a pop', () => {
		const frame = 1000 / 60;
		let pace = PILOT.sprint;
		const seen: number[] = [];
		for (let i = 0; i < 90; i++) seen.push((pace = easePace(pace, 0, 0, frame)));
		for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeLessThan(seen[i - 1]!);
		expect(PILOT.sprint - seen[0]!).toBeLessThan(1.5);
		expect(seen.at(-1)!).toBeLessThan(0.05);
		expect(leanAt(seen.at(-1)!)).toBeLessThan(0.01);
		// In play, through ./pilot and the stage's easing: a sprint to a stop ends upright.
		const floor = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
		const sprint: FootIntent = { forward: 1, right: 0, turn: 0, tilt: 0, sprint: true };
		const stop: FootIntent = { ...sprint, forward: 0, sprint: false };
		let pilot = createPilot({ x: 0, y: 0, z: 0 }, 0);
		let moving = 0;
		let lean = 0;
		let most = 0;
		let was = 0;
		let jump = 0;
		for (let i = 0; i < 180; i++) {
			pilot = stepPilot(pilot, i < 90 ? sprint : stop, frame, PILOT, [floor]).pilot;
			moving = easeMoving(moving, pilot.vx, pilot.vz, frame);
			lean = easePace(lean, pilot.vx, pilot.vz, frame);
			const pitch = torso({ ...STAND, stride: pilot.stride, gait: pilot.gait, moving, pace: lean });
			most = Math.max(most, pitch);
			if (i > 0) jump = Math.max(jump, Math.abs(pitch - was));
			was = pitch;
		}
		expect(most).toBeGreaterThan(0.4);
		expect(Math.abs(was)).toBeLessThan(0.02);
		// Under 5 degrees a frame, even launching into a sprint from a standstill.
		expect(jump).toBeLessThan(0.08);
	});

	it('keeps the gaze level: the head turns back against the lean', () => {
		for (const pace of [WALK, PILOT.jog, PILOT.sprint]) {
			const frames = standFrames(pace);
			expect(Math.abs(mean(frames, gaze)), `${pace}`).toBeLessThan(0.1);
			expect(mean(frames, gaze), `${pace}`).toBeLessThan(mean(frames, torso) / 3);
		}
	});

	it('keeps the feet planted leaning in: the legs reach where the stride puts them', () => {
		for (const pace of [WALK, PILOT.jog, PILOT.sprint]) {
			const length = strideLengthAt(0, PILOT, Math.min(1, pace / PILOT.jog));
			expect(plantedDrift(standFrames(pace), 'z', length), `${pace}`).toBeLessThan(0.01);
			const back = plantedTravel(standFrames(pace), 'z') / -length;
			expect(back, `${pace}`).toBeGreaterThan(0.85);
			expect(back, `${pace}`).toBeLessThan(1.15);
			// And the feet are where they were upright, give or take the hip joint's swing.
			for (const input of standFrames(pace, {}, 0.5)) {
				const leaning = jointPositions(pilotBody(input));
				const upright = jointPositions(pilotBody({ ...input, pace: 0 }));
				for (const side of ['foot_L', 'foot_R'] as const)
					expect(Math.abs(leaning[side].z - upright[side].z), `${pace}`).toBeLessThan(0.03);
			}
		}
	});

	it('leaves the kneel, the crouch-walk and the jump as they were', () => {
		const poses: PilotBodyInput[] = [
			{ ...STAND, crouch: 1, moving: 0 },
			...crouchFrames().slice(0, 30),
			{ ...STAND, gait: 0.5, air: 1, vy: 4, moving: 1 },
			{ ...STAND, gait: 0.5, air: 1, vy: -4, moving: 1 }
		];
		for (const input of poses)
			expect(pilotBody({ ...input, pace: PILOT.sprint })).toEqual(pilotBody({ ...input, pace: 0 }));
	});

	it('is standard, with ?pilotlean=off the debug kill switch', () => {
		expect(pickPilotLean('')).toBe(true);
		expect(pickPilotLean('?pilotlean=on')).toBe(true);
		expect(pickPilotLean('?pilotlean=off')).toBe(false);
		expect(pickPilotLean('?pilotlean=0')).toBe(false);
	});
});

describe('the pilot carries the repair kit in the right fist (#862)', () => {
	const poses = (extra: Partial<PilotBodyInput> = {}): PilotBodyInput[] => [
		{ ...STAND, ...extra },
		...runFrames(extra),
		...runFrames({ gait: 0.3, ...extra }),
		{ ...STAND, crouch: 1, ...extra },
		{ ...STAND, crouch: 1, moving: 1, gait: 0.2, stride: 0.5, ...extra },
		{ ...STAND, air: 1, vy: 4, ...extra },
		{ ...STAND, air: 1, vy: -4, ...extra }
	];

	it('changes nothing empty-handed: carry 0 is the pose as ever', () => {
		for (const input of poses())
			expect(pilotBody({ ...input, carry: 0 })).toEqual(pilotBody(input));
	});

	it('moves only the right arm: the legs, the body and the left arm as they were', () => {
		const arm = /_R$/;
		for (const input of poses()) {
			const empty = pilotBody(input);
			const carried = pilotBody({ ...input, carry: 1 });
			expect(carried.lift).toEqual(empty.lift);
			for (const name of PILOT_JOINTS) {
				if (arm.test(name) && /arm|hand|fingers|thumb/.test(name)) continue;
				expect(carried.joints[name], name).toEqual(empty.joints[name]);
			}
		}
	});

	it('hangs the arm nearly straight and damps its swing at a run, the fingers closed', () => {
		const swingOf = (input: PilotBodyInput) => jointPositions(pilotBody(input)).hand_R.z;
		const range = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
		const empty = range(runFrames().map(swingOf));
		const carried = range(runFrames({ carry: 1 }).map(swingOf));
		expect(carried).toBeLessThan(empty * 0.6);
		expect(carried).toBeGreaterThan(0.02);
		// Straight: the hand nearly an arm's length from the shoulder.
		const at = jointPositions(pilotBody({ ...STAND, gait: 1, carry: 1 }));
		const s = at.upper_arm_R,
			h = at.hand_R;
		const reachOf = Math.hypot(h.x - s.x, h.y - s.y, h.z - s.z);
		const arm = Math.abs(PILOT_REST.lower_arm_R.at.x) + Math.abs(PILOT_REST.hand_R.at.x);
		expect(reachOf).toBeGreaterThan(arm * 0.98);
		expect(CARRY_ARM.curl).toBeGreaterThan(1);
	});

	it('keeps the carrying hand out from the hip, where the box clears the leg', () => {
		for (const input of poses({ carry: 1 })) {
			const at = jointPositions(pilotBody(input));
			expect(at.hips.x - at.hand_R.x, JSON.stringify(input)).toBeGreaterThan(0.3);
			expect(at.hand_R.y, JSON.stringify(input)).toBeLessThan(at.upper_arm_R.y);
		}
	});

	it('is standard, with ?carrypose=off the debug kill switch', () => {
		expect(pickCarryPose('')).toBe(true);
		expect(pickCarryPose('?carrypose=on')).toBe(true);
		expect(pickCarryPose('?carrypose=off')).toBe(false);
		expect(pickCarryPose('?carrypose=0')).toBe(false);
	});

	it("sits in a car (#1333): soles on the floor, the driver's hands up at the wheel, the passenger's in the lap", () => {
		const base = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0 };
		for (const seat of ['driver', 'passenger'] as const) {
			const pose = pilotBody({ ...base, seat });
			expect(Math.abs(Math.min(...contactPoints(pose).map((p) => p.y)))).toBeLessThan(0.01);
			const j = seatedJoints(pose);
			expect(j.hips.y).toBeCloseTo(SEATED.hips, 5);
			// Knees ahead of the hips, the head over them.
			expect(j.lower_leg_L.z).toBeGreaterThan(0.25);
			expect(j.head.y).toBeGreaterThan(j.hips.y + 0.4);
		}
		const wheel = seatedJoints(pilotBody({ ...base, seat: 'driver' }));
		const lap = seatedJoints(pilotBody({ ...base, seat: 'passenger' }));
		expect(wheel.hand_L.z).toBeGreaterThan(0.3);
		expect(wheel.hand_L.y).toBeGreaterThan(lap.hand_L.y + 0.15);
	});
});

describe('the knees giving under a landing out of the Veritech (#4490)', () => {
	const stood = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0 };
	const feet = (pose: ReturnType<typeof pilotBody>) => {
		const at = jointPositions(pose);
		return [at.foot_L, at.foot_R];
	};

	it('goes down over feet that stay where they are, all the way down and up', () => {
		const plain = pilotBody(stood);
		const hips = jointPositions(plain).hips.y;
		let was = hips;
		for (let absorb = 0.1; absorb < 1.05; absorb += 0.1) {
			const pose = pilotBody({ ...stood, absorb });
			feet(pose).forEach((f, i) => {
				const from = feet(plain)[i]!;
				expect(Math.hypot(f.x - from.x, f.y - from.y, f.z - from.z)).toBeLessThan(0.01);
			});
			expect(Math.min(...contactPoints(pose).map((p) => p.y))).toBeCloseTo(0, 5);
			const now = jointPositions(pose).hips.y;
			expect(now).toBeLessThan(was);
			was = now;
		}
		expect(was).toBeLessThan(hips - 0.25);
	});

	it('leaves a held crouch, the air and the MIA guard as they are', () => {
		for (const over of [{ crouch: 1 }, { air: 1 }, { guard: 1 }])
			expect(pilotBody({ ...stood, ...over, absorb: 1 })).toEqual(
				pilotBody({ ...stood, ...over, absorb: 0 })
			);
	});
});
