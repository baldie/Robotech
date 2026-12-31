import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { HEAL, healed, pilotHarm, type PilotHurt } from './pilotHealth';

const at = (clock: number, pilotHurt?: PilotHurt) => ({
	clock,
	...(pilotHurt ? { pilotHurt } : {})
});

describe('the rider’s health mending (#4072)', () => {
	it('waits after a hurt, then mends a little each step, and stops at whole', () => {
		const hurt = { damage: 0.01, safeUntil: 0, healsAt: 1000 };
		const early = at(999, hurt);
		expect(healed(early, STEP_MS)).toBe(early);
		let run = at(1000, hurt);
		let last = pilotHarm(run);
		const steps = Math.ceil((0.01 * HEAL.fullMs) / STEP_MS);
		for (let i = 0; i < steps; i++) {
			run = healed(run, STEP_MS);
			expect(pilotHarm(run)).toBeLessThan(last);
			last = pilotHarm(run);
		}
		expect(last).toBe(0);
		// Whole: nothing left to do, and the same record back.
		expect(healed(run, STEP_MS)).toBe(run);
	});

	it('leaves the moment of safety after a claw as it was, and an unhurt run alone', () => {
		const run = healed(at(5000, { damage: 0.5, safeUntil: 5400 }), STEP_MS);
		expect(run.pilotHurt!.damage).toBeLessThan(0.5);
		expect(run.pilotHurt!.safeUntil).toBe(5400);
		const whole = at(5000);
		expect(healed(whole, STEP_MS)).toBe(whole);
	});
});
