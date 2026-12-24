import { describe, expect, it } from 'vitest';
import { createMode, type ModeState } from '../core/guardian/mode';
import { ARM_REST, ARMS_OUT, easedRest, standsIdle, stepArmRest, type ArmRest } from './armRest';

const FRAME = 1000 / 60;
/** `ms` of frames from `rest`, and the biggest step the arms took in one of them. */
function run(rest: ArmRest, ms: number, idle: boolean, fired = false) {
	let step = 0;
	for (let t = 0; t < ms; t += FRAME) {
		const next = stepArmRest(rest, { idle, fired, dtMs: FRAME });
		step = Math.max(step, Math.abs(easedRest(next) - easedRest(rest)));
		rest = next;
	}
	return { rest, step };
}

describe("the Battloid's arms at ease (#2885)", () => {
	const stood: ModeState = {
		...createMode(),
		form: 'battloid',
		progress: 1,
		stand: 1,
		grounded: true
	};

	it('stands idle only on its feet, still, with nothing but the gun in hand', () => {
		expect(standsIdle(stood)).toBe(true);
		const busy: Partial<ModeState>[] = [
			{ form: 'guardian' },
			{ stand: 0.9 },
			{ grounded: false },
			{ gait: 1 },
			{ crouch: 0.5 },
			{ hop: 0.2 },
			{ carry: {} as NonNullable<ModeState['carry']> },
			{ threw: {} as NonNullable<ModeState['threw']> },
			{ grip: {} as NonNullable<ModeState['grip']> },
			{ reach: {} as NonNullable<ModeState['reach']> }
		];
		for (const b of busy) expect(standsIdle({ ...stood, ...b }), JSON.stringify(b)).toBe(false);
	});

	it('settles after a walk without a jump, and leaves for one', () => {
		const settled = run(ARMS_OUT, ARM_REST.restMs + FRAME, true);
		expect(settled.rest.amount).toBe(1);
		expect(settled.step).toBeLessThan(0.06);
		expect(run(settled.rest, ARM_REST.leaveMs + FRAME, false).rest.amount).toBe(0);
	});

	it('is out to fire within two rounds, holds through a burst, then settles again', () => {
		const at = { amount: 1, quietMs: 0 };
		const firing = run(at, 100, true, true).rest;
		expect(firing.amount).toBe(0);
		expect(run(firing, ARM_REST.quietMs - 2 * FRAME, true).rest.amount).toBe(0);
		const back = run(firing, ARM_REST.quietMs + ARM_REST.restMs + 2 * FRAME, true);
		expect(back.rest.amount).toBe(1);
		expect(back.step).toBeLessThan(0.06);
	});

	it('holds still while the clock does', () => {
		const half = { amount: 0.5, quietMs: 0 };
		expect(stepArmRest(half, { idle: true, fired: false, dtMs: 0 })).toEqual(half);
	});
});
