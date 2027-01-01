// What the body does for what happens to somebody on foot (#4082). David,
// 2026-12-30: through broken glass "both arms up crossed in front"; off a big
// drop a crouch, "but not from a regular jump"; at a blast a flinch, "but only
// if they are not doing anything else"; and a stagger when clawed, "Yes".
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { add, length, rotateVector, scale, sub } from '../math';
import { createPilot, PILOT, STAND_STILL, stepPilot, type FootIntent, type Pilot } from './pilot';
import { contactPoints, jointFrames, pilotBody, type PilotBodyInput } from './pilotRig';
import {
	createReactionPoser,
	LANDING,
	pickReactions,
	reactTo,
	type Reacting,
	type Reaction,
	type Reacts
} from './reactions';

const floor: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
const AHEAD: FootIntent = { ...STAND_STILL, forward: 1 };

/** Every step's pilot from `from`, `at` saying the intent of each. */
function play(from: Pilot, steps: number, at: (t: number, p: Pilot) => FootIntent): Pilot[] {
	const out: Pilot[] = [];
	for (let p = from, t = 0; t < steps; t++)
		out.push((p = stepPilot(p, at(t, p), STEP_MS, PILOT, [floor]).pilot));
	return out;
}
const falling = (from: number): Pilot => ({
	...createPilot({ x: 0, y: from, z: 0 }, 0),
	grounded: false,
	fallFrom: from
});
const lands = (all: readonly Pilot[]) => all.filter((p) => p.reaction?.how === 'land').length;

describe('the crouch off a big drop (#4082)', () => {
	it('comes off a storey, and never off an ordinary jump', () => {
		const jump = createPilot({ x: 0, y: 0, z: 0 }, 0);
		expect(lands(play(jump, 90, (t) => ({ ...STAND_STILL, jump: t === 2 })))).toBe(0);
		expect(lands(play(falling(2), 90, () => STAND_STILL))).toBe(0);
		const ms = lands(play(falling(4), 120, () => STAND_STILL)) * STEP_MS;
		expect(ms).toBeGreaterThan(LANDING.ms - 40);
		expect(ms).toBeLessThan(LANDING.ms + 40);
	});

	it('is over the step a direction is pressed or a jump begun, and a dip with one held', () => {
		const down = play(falling(4), 50, () => STAND_STILL).at(-1)!;
		expect(down.reaction?.how).toBe('land');
		expect(play(down, 1, () => AHEAD)[0]!.reaction).toBeUndefined();
		expect(play(down, 1, () => ({ ...STAND_STILL, jump: true }))[0]!.reaction).toBeUndefined();
		const held = lands(play(falling(4), 120, () => AHEAD));
		expect(held).toBeGreaterThan(0);
		expect(held * STEP_MS).toBeLessThanOrEqual(LANDING.runMs + STEP_MS);
	});

	it('changes nothing but itself: they move, turn and jump as they would', () => {
		const at = (t: number): FootIntent => ({
			...AHEAD,
			forward: t > 60 ? 1 : 0,
			turn: 0.01,
			jump: t === 58
		});
		const bare = ({ reaction, ...rest }: Pilot) => {
			void reaction;
			return rest;
		};
		const from: Pilot = { ...falling(4), reaction: { how: 'claw', ms: 0, shove: 1 } };
		const with_ = play(from, 120, at);
		expect(with_[0]!.reaction?.how).toBe('claw');
		expect(with_.map(bare)).toEqual(play(falling(4), 120, at).map(bare));
	});
});

it('one at a time: the claw, then the glass, then the landing, then the flinch (#4082)', () => {
	const order: Reacts[] = ['claw', 'glass', 'land', 'flinch'];
	const of = (how: Reacts): Reaction => ({ how, ms: 9 });
	for (const [i, was] of order.entries())
		for (const [j, next] of order.entries())
			expect(reactTo(of(was), { how: next, ms: 0 }).how, `${was}, ${next}`).toBe(
				order[Math.min(i, j)]
			);
});

const STOOD: PilotBodyInput = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0, pace: 0 };
const RUNNING: PilotBodyInput = { ...STOOD, gait: 1, moving: 1, pace: 8.5, stride: 0.4 };

/** The body's reaction after `ms` of `how`, facing +z. */
function after(how: Reacts, ms: number, shove = 0, speed = 0): Reacting {
	const poser = createReactionPoser();
	let out: Reacting | undefined;
	for (let t = 0; t < ms; t += STEP_MS) out = poser.step({ how, shove, facing: 0, speed }, STEP_MS);
	expect(out, how).toBeDefined();
	return out!;
}
const frames = (body: PilotBodyInput, reacts?: Reacting) =>
	jointFrames(pilotBody({ ...body, ...(reacts ? { reacts } : {}) }));

/** How near the left forearm comes to the middle of the helmet (m). */
function helmetGap({ at, turn }: ReturnType<typeof jointFrames>): number {
	const middle = add(at.head, rotateVector(turn.head, { x: 0, y: 0.1, z: 0 }));
	const [a, b] = [at.lower_arm_L, at.hand_L];
	return Math.min(
		...[0, 0.25, 0.5, 0.75, 1].map((t) => length(sub(add(a, scale(sub(b, a), t)), middle)))
	);
}

describe('how the body does it (#4082)', () => {
	it('through glass: both arms crossed before the helmet, the legs running on', () => {
		const plain = pilotBody(RUNNING);
		const pose = pilotBody({ ...RUNNING, reacts: after('glass', 250) });
		const { at } = jointFrames(pose);
		for (const s of ['L', 'R'] as const) {
			expect(at[`hand_${s}`].y, s).toBeGreaterThan(at[`upper_arm_${s}`].y);
			expect(at[`hand_${s}`].z, s).toBeGreaterThan(at.head.z);
			expect(pose.joints[`lower_leg_${s}`]).toEqual(plain.joints[`lower_leg_${s}`]);
		}
		// Crossed: each hand over on the other's side of its elbow.
		expect(at.hand_L.x).toBeLessThan(at.lower_arm_L.x);
		expect(at.hand_R.x).toBeGreaterThan(at.lower_arm_R.x);
	});

	it('off a big drop: down deep, a hand at the ground, and nothing under it', () => {
		const reacts = after('land', 300);
		const pose = pilotBody({ ...STOOD, reacts });
		const { at } = jointFrames(pose);
		expect(at.hips.y).toBeLessThan(0.55);
		expect(at.hand_L.y).toBeLessThan(0.25);
		expect(at.hand_L.y).toBeGreaterThan(0.02);
		expect(Math.min(...contactPoints(pose).map((p) => p.y))).toBeCloseTo(0, 5);
		// On the run it is a dip, no more.
		expect(frames(RUNNING, after('land', 90, 0, 6)).at.hips.y).toBeGreaterThan(at.hips.y + 0.15);
	});

	it('at a blast: an arm over the helmet and clear of it, stood or crouched', () => {
		for (const crouch of [0, 1]) {
			const body = { ...STOOD, crouch };
			const f = frames(body, after('flinch', 300));
			expect(f.at.hand_L.y).toBeGreaterThan(f.at.head.y + 0.05);
			expect(helmetGap(f)).toBeGreaterThan(0.12);
			expect(f.at.head.y).toBeLessThan(frames(body).at.head.y - 0.02);
		}
	});

	it('clawed: thrown over the way it shoved them, from every side, and upright again', () => {
		const tip = (r?: Reacting) => {
			const { at } = frames(STOOD, r);
			return { x: at.head.x - at.hips.x, z: at.head.z - at.hips.z };
		};
		const plain = tip();
		// Facing +z, the model's left is the scene's -x.
		for (const [shove, x, z] of [
			[0, 0, 1],
			[Math.PI, 0, -1],
			[Math.PI / 2, -1, 0],
			[-Math.PI / 2, 1, 0]
		] as const) {
			const t = tip(after('claw', 120, shove));
			expect((t.x - plain.x) * x + (t.z - plain.z) * z, `${shove}`).toBeGreaterThan(0.1);
			const end = tip(after('claw', 650, shove));
			expect(length(sub({ ...end, y: 0 }, { ...plain, y: 0 })), `${shove}`).toBeLessThan(0.05);
		}
	});

	it('goes when it is over, and the gun keeps its arm', () => {
		const poser = createReactionPoser();
		const input = { facing: 0, speed: 0 };
		for (let t = 0; t < 20; t++) poser.step({ ...input, how: 'glass' }, STEP_MS);
		expect(poser.step({ ...input, how: undefined }, STEP_MS)?.glass ?? 0).toBeGreaterThan(0.5);
		for (let t = 0; t < 60; t++) poser.step({ ...input, how: undefined }, STEP_MS);
		expect(poser.step({ ...input, how: undefined }, STEP_MS)).toBeUndefined();
		const aim = { k: 1, pitch: 0, side: 'R' as const };
		for (const how of ['claw', 'glass', 'land', 'flinch'] as const) {
			const { at } = frames({ ...STOOD, aim }, after(how, 200));
			// Level, along the look, whatever the rest of them does.
			expect(at.hand_R.y, how).toBeCloseTo(at.lower_arm_R.y, 5);
			expect(at.hand_R.z, how).toBeGreaterThan(at.lower_arm_R.z + 0.2);
		}
	});
});

it('`?reactions=off` puts them away (#4082)', () => {
	expect(['', '?reactions=on', '?reactions=off', '?reactions=0'].map(pickReactions)).toEqual([
		true,
		true,
		false,
		false
	]);
});
