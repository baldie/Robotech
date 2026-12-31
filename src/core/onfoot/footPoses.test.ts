// The small poses on foot (#4080). David, 2026-12-30, on the lean: "Let's keep
// it subtle though"; on the look: "if the turn is too far for the neck and
// torso to handle it, then the player should like properly turn"; on the
// brake: "Yes".
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { ARMOUR } from '../drive/armour';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import {
	BRAKE,
	createFootPoser,
	LOOK_ROUND,
	pickFootPoses,
	pickStepRound,
	type FootPoseInput,
	type FootPoses
} from './footPoses';
import {
	createPilot,
	PILOT,
	STAND_STILL,
	stepPilot,
	turnBetween,
	type FootIntent,
	type Pilot,
	type PilotTuning
} from './pilot';
import { contactPoints, jointFrames, pilotBody, type PilotBodyInput } from './pilotRig';

const floor: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
/** The pilot's own, as net/cityRules has it on foot. */
const FOOT: PilotTuning = { ...PILOT, stepRound: true };
const SPRINT: FootIntent = { ...STAND_STILL, forward: 1, sprint: true };
const start = createPilot({ x: 0, y: 0, z: 0 }, 0);

/** Every step's pilot over `seconds` of `intent`. */
function steps(
	from: Pilot,
	intent: FootIntent,
	seconds: number,
	tuning: PilotTuning = FOOT
): Pilot[] {
	const out: Pilot[] = [];
	for (let p = from, i = 0; i < Math.round((seconds * 1000) / STEP_MS); i++)
		out.push((p = stepPilot(p, intent, STEP_MS, tuning, [floor]).pilot));
	return out;
}
const last = <T>(all: readonly T[]): T => all[all.length - 1]!;

const STILL: FootPoseInput = {
	facing: 0,
	look: 0,
	vx: 0,
	vz: 0,
	grounded: true,
	braking: false,
	stride: 0
};
/** Every frame's poses over `seconds`, `at` saying the input at each frame's time (s). */
function poses(
	at: (t: number) => Partial<FootPoseInput>,
	seconds: number,
	poser = createFootPoser()
): FootPoses[] {
	const out: FootPoses[] = [];
	for (let i = 0; i <= seconds * 60; i++)
		out.push(poser.step({ ...STILL, ...at(i / 60) }, 1000 / 60));
	return out;
}
const STOOD: PilotBodyInput = { stride: 0.3, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0 };
const JOGGING: PilotBodyInput = { ...STOOD, gait: 1, moving: 1 };
/** Where the neck is off the hips (m, model frame: +x their left, +z ahead). */
function tip(input: PilotBodyInput) {
	const { at } = jointFrames(pilotBody(input));
	return { left: at.neck.x - at.hips.x, ahead: at.neck.z - at.hips.z };
}
/** The way the helmet faces, off straight ahead, to their left (rad). */
function headYaw(input: PilotBodyInput) {
	const f = rotateVector(jointFrames(pilotBody(input)).turn.head, { x: 0, y: 0, z: 1 });
	return Math.atan2(f.x, f.z);
}

describe('the body leans the way it goes (#4080, move 9)', () => {
	/** Facing +z, +x is their right. */
	const going = (vx: number, vz: number) => last(poses(() => ({ vx, vz }), 1.5));

	it('strafing, to that side; backing up, a little back; ahead, forward as ever; all of it subtle', () => {
		const right = tip({ ...JOGGING, travel: -Math.PI / 2, poses: going(PILOT.jog, 0) });
		const left = tip({ ...JOGGING, travel: Math.PI / 2, poses: going(-PILOT.jog, 0) });
		expect(left.left).toBeGreaterThan(0.02);
		expect(right.left).toBeLessThan(-0.02);
		expect(left.left).toBeLessThan(0.1);
		const back = tip({ ...JOGGING, travel: Math.PI, poses: going(0, -PILOT.jog) });
		expect(back.ahead).toBeLessThan(-0.01);
		expect(back.ahead).toBeGreaterThan(-0.1);
		const ahead = tip({ ...JOGGING, poses: going(0, PILOT.jog) });
		expect(ahead.ahead).toBeCloseTo(tip({ ...JOGGING, pace: PILOT.jog }).ahead, 2);
	});

	it('into a corner, whichever way it bends, and never pops as they change their mind', () => {
		const corner = (way: number) =>
			last(
				poses((t) => {
					const facing = way * 1.8 * t;
					return { facing, vx: 5.2 * Math.sin(facing), vz: 5.2 * Math.cos(facing) };
				}, 1.5)
			);
		expect(corner(1).bank, 'bending right').toBeLessThan(-0.03);
		expect(corner(-1).bank, 'bending left').toBeGreaterThan(0.03);
		expect(tip({ ...JOGGING, poses: corner(-1) }).left).toBeGreaterThan(0.01);
		// Side to side four times a second.
		const flips = poses((t) => ({ vx: Math.floor(t * 4) % 2 ? 5.2 : -5.2 }), 2);
		const tips = flips.map((p) => tip({ ...JOGGING, poses: p }).left);
		expect(Math.max(...tips)).toBeGreaterThan(0.005);
		for (let i = 1; i < tips.length; i++)
			expect(Math.abs(tips[i]! - tips[i - 1]!), `frame ${i}`).toBeLessThan(0.02);
	});

	it('keeps both feet at the ground as it tips', () => {
		const p = going(PILOT.jog, 0);
		expect(p.left).toBeLessThan(-5);
		for (let stride = 0; stride < 2; stride += 0.05) {
			const body = pilotBody({ ...JOGGING, stride, travel: -Math.PI / 2, poses: p });
			expect(Math.min(...contactPoints(body).map((c) => c.y))).toBeGreaterThan(-0.001);
			expect(Math.min(...contactPoints(body).map((c) => c.y))).toBeLessThan(0.25);
		}
	});
});

describe('they look before they turn (#4080, move 10)', () => {
	it('a small look turns the head, then the shoulders, and never the feet or the body', () => {
		const frames = poses(() => ({ look: -0.8 }), 1);
		// Positive to their left in the model.
		expect(frames[6]!.look).toBeGreaterThan(0.4);
		expect(frames[6]!.chest).toBeLessThan(0.3 * frames[6]!.look);
		expect(last(frames).look).toBeCloseTo(0.8, 2);
		expect(last(frames).chest).toBeGreaterThan(0.1);
		for (const p of frames) expect(p.feet.L.up + p.feet.R.up + Math.abs(p.feet.L.yaw)).toBe(0);
		expect(headYaw({ ...STOOD, poses: last(frames) })).toBeCloseTo(0.8, 1);
		const turned = steps({ ...start, yaw: -0.8 }, STAND_STILL, 1);
		expect(last(turned).facing).toBe(0);
	});

	it.each([1, -1])('past the reach the body turns to face it, way %s, with no snap', (way) => {
		const all = steps({ ...start, yaw: way * 2.4 }, STAND_STILL, 1.5);
		expect(last(all).facing).toBeCloseTo(way * 2.4, 1);
		expect(last(all).turning).toBeUndefined();
		let was = 0;
		let rate = 0;
		for (const p of all) {
			const turn = turnBetween(was, p.facing) / (STEP_MS / 1000);
			expect(Math.abs(turn - rate), 'no jerk').toBeLessThan(1.6);
			expect(turn * way, 'never back').toBeGreaterThanOrEqual(-1e-9);
			was = p.facing;
			rate = turn;
		}
		expect(last(all).position).toEqual(start.position);
	});

	it('stays as it stood for the radar, the crouch, the air and `stepRound` off', () => {
		const away = { ...start, yaw: 2.4 };
		expect(last(steps(away, STAND_STILL, 1)).facing).toBeGreaterThan(2);
		expect(last(steps(away, { ...STAND_STILL, crouch: true }, 1)).facing).toBeLessThan(0.3);
		expect(last(steps(away, { ...STAND_STILL, radar: true }, 1)).facing).toBeLessThan(0.3);
		// Thrown (#4073), they lie and get up the way they landed.
		const thrown = { ...away, tossed: { how: 'down', ms: 0, side: 'back' } as const };
		expect(last(steps(thrown, STAND_STILL, 1.5)).facing).toBe(0);
		const off = { ...PILOT, stepRound: false };
		// Nor the Cyclone's armour, which squares up by itself (drive/armour).
		expect(last(steps(away, STAND_STILL, 1, ARMOUR.legs)).facing).toBe(0);
		expect(last(steps(away, STAND_STILL, 1, off)).facing).toBe(0);
		const up = { ...away, grounded: false, position: { x: 0, y: 30, z: 0 } };
		expect(last(steps(up, STAND_STILL, 0.3)).facing).toBe(0);
	});

	it.each([1, -1])(
		'steps the feet round one at a time, planted ones held to the ground, way %s',
		(way) => {
			// The body's own turn, as core has it.
			const all = steps({ ...start, yaw: way * 2.4 }, STAND_STILL, 1.5);
			const at = (t: number) => all[Math.min(all.length - 1, Math.round(t * 60))]!;
			const frames = poses(
				(t) => ({ facing: at(t).facing, look: turnBetween(at(t).facing, at(t).yaw) }),
				1.5
			);
			let stepped = { L: 0, R: 0 };
			for (let i = 1; i < frames.length; i++) {
				const { L, R } = frames[i]!.feet;
				const was = frames[i - 1]!.feet;
				expect(Math.min(L.up, R.up), 'one down').toBe(0);
				for (const [side, now, before] of [
					['L', L, was.L],
					['R', R, was.R]
				] as const) {
					if (now.up > 0 && before.up === 0) stepped = { ...stepped, [side]: stepped[side] + 1 };
					// Planted, it stands still on the ground: what the body turned, it is turned back.
					if (now.up === 0 && before.up === 0) {
						const turned = turnBetween(at((i - 1) / 60).facing, at(i / 60).facing);
						expect(now.yaw - before.yaw).toBeCloseTo(turned, 6);
					}
					expect(Math.abs(now.yaw)).toBeLessThan(0.95);
				}
			}
			expect(stepped.L).toBeGreaterThan(0);
			expect(stepped.R).toBeGreaterThan(0);
			// Together again, square to the body.
			expect(Math.abs(last(frames).feet.L.yaw)).toBeLessThan(0.07);
			expect(Math.abs(last(frames).feet.R.yaw)).toBeLessThan(0.07);
			expect(Math.abs(headYaw({ ...STOOD, poses: last(frames) }))).toBeLessThan(0.1);
		}
	);

	it('gives way to the radar button, the kneel, the slide and the guard', () => {
		const p = last(poses(() => ({ look: -LOOK_ROUND.reach }), 1));
		expect(headYaw({ ...STOOD, poses: p })).toBeGreaterThan(1);
		for (const over of [{ press: 1 }, { crouch: 1 }, { slide: 1 }, { guard: 1 }, { air: 1 }])
			expect(pilotBody({ ...STOOD, ...over, poses: p }), JSON.stringify(over)).toEqual(
				pilotBody({ ...STOOD, ...over })
			);
	});
});

describe('they brake from a sprint let go (#4080, move 12)', () => {
	const sprinting = last(steps(start, SPRINT, 1.5));

	it('is said on the first step let go, for a moment, and changes nothing about where they stop', () => {
		const all = steps(sprinting, STAND_STILL, 1);
		expect(all[0]!.brake).toBeDefined();
		const braked = all.filter((p) => p.brake !== undefined);
		expect(braked.length * STEP_MS).toBeCloseTo(BRAKE.ms, -2);
		expect(last(all).brake).toBeUndefined();
		const plain = steps({ ...sprinting, brake: 1e9 }, STAND_STILL, 1);
		expect(last(plain).position).toEqual(last(all).position);
	});

	it('a direction pressed ends it at once; a jog let go, a jump or a crouch never starts it', () => {
		const braking = last(steps(sprinting, STAND_STILL, 0.1));
		expect(braking.brake ?? 0).toBeGreaterThan(0);
		for (const press of [
			{ ...STAND_STILL, right: 1 },
			{ ...STAND_STILL, forward: -1 },
			{ ...STAND_STILL, jump: true },
			{ ...STAND_STILL, crouch: true }
		])
			expect(steps(braking, press, 0.02)[0]!.brake).toBeUndefined();
		const jogging = last(steps(start, { ...STAND_STILL, forward: 1 }, 1.5));
		expect(steps(jogging, STAND_STILL, 0.2).every((p) => p.brake === undefined)).toBe(true);
	});

	it('plants a foot ahead, leans back, and settles; the foot is on the side it goes', () => {
		const run = poses((t) => ({ vz: 8.5 * Math.max(0, 1 - 3 * t), braking: t < 0.38 }), 1.2);
		const at = (t: number) => run[Math.round(t * 60)]!;
		const mid = { ...STOOD, poses: at(0.2) };
		expect(at(0.2).brake.k).toBeGreaterThan(0.9);
		const { at: j } = jointFrames(pilotBody(mid));
		const foot = at(0.2).brake.foot;
		const other = foot === 'L' ? 'R' : 'L';
		expect(j[`foot_${foot}`].z - j.hips.z, 'planted ahead').toBeGreaterThan(0.25);
		expect(j[`foot_${foot}`].z).toBeGreaterThan(j[`foot_${other}`].z + 0.3);
		expect(tip(mid).ahead, 'leant back').toBeLessThan(-0.05);
		const points = contactPoints(pilotBody(mid));
		expect(Math.min(...points.map((p) => p.y))).toBeCloseTo(0, 5);
		expect(last(run).brake.k).toBeLessThan(0.01);
		expect(Math.abs(tip({ ...STOOD, poses: last(run) }).ahead)).toBeLessThan(0.01);
		const side = poses((t) => ({ vx: 8.5 * Math.max(0, 1 - 3 * t), braking: t < 0.38 }), 0.2);
		expect(last(side).brake.foot, 'going right').toBe('R');
	});
});

it('`?footpose=off` turns them all off, the step round with them (#4080)', () => {
	for (const pick of [pickFootPoses, pickStepRound]) {
		expect(pick('?biome=city')).toBe(true);
		for (const word of ['off', '0', 'false', ' OFF '])
			expect(pick(`?footpose=${word}`)).toBe(false);
	}
});
