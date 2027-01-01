// What the hands do for the jobs on foot (#4083). David, 2026-12-30: "Yes,
// distinct animations. The throw is underhand."
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { length, rotateVector, sub, type Vec3 } from '../math';
import { createHandPoser, DOWN_MS, pickHandJobs, type HandInput, type Job } from './handJobs';
import { contactPoints, jointFrames, pilotBody, type PilotBodyInput } from './pilotRig';

const STOOD: PilotBodyInput = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0, pace: 0 };
const DOWN: PilotBodyInput = { ...STOOD, crouch: 1 };
const RUNNING: PilotBodyInput = { ...STOOD, gait: 1, moving: 1, pace: 8.5, stride: 0.4 };

/** The body `ms` into `how`, its hands at `at`. */
function at(how: Job, ms: number, body = STOOD, spot?: Vec3, more: Partial<PilotBodyInput> = {}) {
	const poser = createHandPoser();
	const step = (input: HandInput) => poser.step(input, STEP_MS);
	const place = spot && { at: spot };
	let work = step({ job: undefined });
	if (how === 'throw') for (let t = 0; t < 350; t += STEP_MS) work = step({ job: 'wind', ms: t });
	for (let t = 0; t <= ms; t += STEP_MS) work = step({ job: how, ms: t, ...place });
	const pose = pilotBody({ ...body, ...more, ...(work.length ? { work } : {}) });
	return { pose, ...jointFrames(pose) };
}
const off = (a: Vec3, b: Vec3) => length(sub(a, b));

describe('how the hands do it (#4083)', () => {
	it('throws underhand: back, low as it leaves the hand, and up in front after', () => {
		const back = at('wind', 210);
		const gone = at('throw', 0);
		const up = at('throw', 180);
		expect(back.at.hand_R.z).toBeLessThan(back.at.upper_arm_R.z - 0.25);
		expect(gone.at.hand_R.y).toBeLessThan(gone.at.upper_arm_R.y - 0.42);
		expect(Math.abs(gone.at.hand_R.z - gone.at.upper_arm_R.z)).toBeLessThan(0.2);
		expect(up.at.hand_R.z).toBeGreaterThan(up.at.upper_arm_R.z + 0.25);
		expect(up.at.hand_R.y).toBeGreaterThan(gone.at.hand_R.y + 0.4);
		// The legs run on under it.
		const plain = pilotBody(RUNNING).joints;
		expect(at('throw', 60, RUNNING).pose.joints.lower_leg_L).toEqual(plain.lower_leg_L);
	});

	it('pours with the canister up over the filler and its top tipped down to it', () => {
		const filler = { x: 0, y: 1.1, z: 0.6 };
		const { at: j, turn } = at('pour', 350, STOOD, filler);
		expect(off(j.hand_R, filler)).toBeLessThan(0.4);
		expect(j.hand_R.y).toBeGreaterThan(filler.y);
		// The thumb's side of the fist is the canister's top.
		const q = turn.hand_R;
		const top = rotateVector(q, { x: 0, y: 0, z: 1 });
		expect(top.y).toBeLessThan(-0.2);
		expect(top.x).toBeGreaterThan(0.6);
	});

	it('works at the part with both hands, high or low, and pulls it back at the end', () => {
		for (const y of [0.3, 0.8, 1.4]) {
			const part = { x: 0, y, z: 0.75 };
			const { at: j, pose } = at('scrap', 1200, STOOD, part);
			for (const s of ['L', 'R'] as const)
				expect(off(j[`hand_${s}`], part), `${s} at ${y}`).toBeLessThan(0.42);
			expect(j.hand_L.x - j.hand_R.x).toBeGreaterThan(0.08);
			expect(Math.min(...contactPoints(pose).map((p) => p.y))).toBeCloseTo(0, 5);
			const pulled = at('scrap', 2480, STOOD, part).at;
			expect(pulled.hand_R.z, `${y}`).toBeLessThan(j.hand_R.z - 0.1);
		}
	});

	it('sets the mine and the beacon down with a hand at each, a knee on the ground', () => {
		for (const [how, up] of [
			['mine', 0.154],
			['beacon', 0.095]
		] as const) {
			const { at: j, pose } = at(how, DOWN_MS - 20, DOWN, { x: 0, y: 0, z: 0.9 });
			expect(off(j.hand_R, { x: 0, y: up, z: 0.9 }), how).toBeLessThan(0.17);
			const low = contactPoints(pose).map((p) => p.y);
			expect(Math.min(...low)).toBeCloseTo(0, 5);
			expect(Math.min(j.lower_leg_L.y, j.lower_leg_R.y), how).toBeLessThan(0.12);
			// And the hand is away from it before they are up.
			const after = at(how, 680, DOWN, { x: 0, y: 0, z: 0.9 }).at;
			expect(off(after.hand_R, { x: 0, y: up, z: 0.9 }), how).toBeGreaterThan(0.3);
		}
		// Told apart: the beacon takes both hands.
		const spot = { x: 0, y: 0, z: 0.9 };
		// ...and from behind: the mine's other arm is out to the side.
		const out = (how: Job) => at(how, 300, DOWN, spot).at.hand_L.x;
		expect(out('mine')).toBeGreaterThan(out('beacon') + 0.3);
		const free = (how: Job) => off(at(how, 300, DOWN, spot).at.hand_L, spot);
		expect(free('beacon')).toBeLessThan(free('mine') - 0.15);
	});

	it('gives way to a gun held out, the radar button and the MIA guard, and goes when it is over', () => {
		const part = { x: 0, y: 0.8, z: 0.75 };
		for (const more of [
			{ aim: { k: 1, pitch: 0, side: 'R' as const } },
			{ press: 1 },
			{ guard: 1 }
		]) {
			const { at: j } = at('scrap', 600, STOOD, part, more);
			const plain = jointFrames(pilotBody({ ...STOOD, ...more })).at;
			// The gun's arm alone is the gun's; the rest win outright.
			if (!('aim' in more)) expect(j.hand_L).toEqual(plain.hand_L);
			expect(j.hand_R.y - j.lower_arm_R.y).toBeCloseTo(plain.hand_R.y - plain.lower_arm_R.y, 5);
		}
		const poser = createHandPoser();
		for (let t = 0; t < 20; t++) poser.step({ job: 'pour', ms: t * STEP_MS }, STEP_MS);
		expect(poser.step({ job: undefined }, STEP_MS)[0]?.k ?? 0).toBeGreaterThan(0.5);
		for (let t = 0; t < 60; t++) poser.step({ job: undefined }, STEP_MS);
		expect(poser.step({ job: undefined }, STEP_MS)).toEqual([]);
	});

	it('times another player’s from when it is first seen', () => {
		const poser = createHandPoser();
		let work = poser.step({ job: 'beacon' }, STEP_MS);
		for (let t = 0; t < 11; t++) work = poser.step({ job: 'beacon' }, STEP_MS);
		expect(work[0]?.ms ?? 0).toBeGreaterThan(150);
		expect(work[0]?.ms ?? 0).toBeLessThan(220);
	});
});

it('`?handjobs=off` puts them away (#4083)', () => {
	expect(['', '?handjobs=on', '?handjobs=off', '?handjobs=0'].map(pickHandJobs)).toEqual([
		true,
		true,
		false,
		false
	]);
});
