import { describe, expect, it } from 'vitest';
import type { ModeState } from '../core/guardian/mode';
import {
	aimPose,
	handsFree,
	NO_AIM,
	pickTakeAim,
	stepTakeAim,
	TAKE_AIM,
	type AimCue
} from './takeAim';

const FRAME = 1000 / 60;
const cue: AimCue = { ready: true, still: true, rounds: 0, dtMs: FRAME };
/** `n` frames of `c`, a round every third while `firing`. */
const run = (from = NO_AIM, n = 60, c: Partial<AimCue> = {}, firing = true) => {
	let aim = from;
	for (let i = 0; i < n; i++)
		aim = stepTakeAim(aim, { ...cue, ...c, rounds: firing && i % 3 === 0 ? 1 : 0 });
	return aim;
};

describe('taking aim as it fires (#4077)', () => {
	it('is on the gun within two rounds, stays through a burst, and comes off after', () => {
		expect(run(NO_AIM, 6).amount).toBe(1);
		const firing = run();
		expect(firing.amount).toBe(1);
		expect(firing.feet).toBe(1);
		const quiet = Math.floor(TAKE_AIM.quietMs / FRAME) - 3;
		expect(run(firing, quiet, {}, false).amount).toBe(1);
		expect(run(firing, 120, {}, false)).toEqual(NO_AIM);
	});

	it('kicks with each round, never past full, and settles between bursts', () => {
		const one = stepTakeAim(NO_AIM, { ...cue, rounds: 1 });
		expect(one.kick).toBeGreaterThan(0.3);
		expect(stepTakeAim(one, cue).kick).toBeLessThan(one.kick);
		expect(run(NO_AIM, 300).kick).toBeLessThanOrEqual(1);
		expect(run(run(), 40, {}, false).kick).toBe(0);
	});

	it('keeps the feet in while it moves, and gives the hands up at once when they are wanted', () => {
		expect(run(NO_AIM, 60, { still: false }).feet).toBe(0);
		const frames = Math.ceil(TAKE_AIM.leaveMs / FRAME) + 1;
		expect(run(run(), frames, { ready: false }).amount).toBe(0);
	});

	it('holds still while the game does', () => {
		const mid = run(NO_AIM, 3);
		expect(stepTakeAim(mid, { ...cue, dtMs: 0 })).toEqual(mid);
	});

	it('poses nothing with no point, or once it is off', () => {
		const at = { x: 1, y: 2, z: 3 };
		expect(aimPose(run(), null, FRAME)).toBeNull();
		expect(aimPose(NO_AIM, at, FRAME)).toBeNull();
		expect(aimPose(run(), at, FRAME)).toMatchObject({ amount: 1, feet: 1, target: at });
	});

	it('asks for a stood Battloid with nothing else in its hands', () => {
		const stood = { form: 'battloid', stand: 1 } as ModeState;
		expect(handsFree(stood)).toBe(true);
		expect(handsFree(null)).toBe(false);
		expect(handsFree({ ...stood, stand: 0.9 })).toBe(false);
		expect(handsFree({ ...stood, form: 'guardian' })).toBe(false);
		for (const busy of ['reach', 'grip', 'carry', 'threw'])
			expect(handsFree({ ...stood, [busy]: {} } as ModeState), busy).toBe(false);
	});

	it('is on unless the link says off', () => {
		expect(pickTakeAim('')).toBe(true);
		expect(pickTakeAim('?takeaim=off')).toBe(false);
	});
});
