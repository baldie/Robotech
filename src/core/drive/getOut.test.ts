// Getting out only once the car has nearly stopped (#1344), on a real city's
// run stepped by `stepRun`: the Use (#1383) still comes from the input record,
// and core refuses it while the car rolls faster than GET_OUT_SPEED.
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { driveOffer, stepRun, type Run, type RunInput } from '../run';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun } from '../net/start';
import { GET_OUT_SPEED, slowEnoughToLeave, type Drive } from './drive';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules = buildCityRules(
	cityRulesData('?cityseed=5&death=off', { seed: 5, lowPower: false, arrival: true }),
	code
);

/** Hands off the stick; the Use as given (#1383). */
const input = (press: boolean): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	exit: () => press
});

/** The pilot seated in the nearest car, rolling along its nose at `speed` m/s. */
function rolling(speed: number): Run {
	const run = startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: [{ kind: 'drive', dying: false }]
	});
	const d = run.drive!;
	const moving: Drive = {
		...d,
		vx: Math.sin(d.heading) * speed,
		vz: Math.cos(d.heading) * speed
	};
	return { ...run, drive: moving };
}

const speedOf = (run: Run) => Math.hypot(run.drive!.vx, run.drive!.vz);

describe('getting out of a car only once it has nearly stopped (#1344)', () => {
	it('names a walking pace as the threshold', () => {
		expect(GET_OUT_SPEED).toBeGreaterThan(0.5);
		expect(GET_OUT_SPEED).toBeLessThanOrEqual(2);
		expect(slowEnoughToLeave({ vx: 0, vz: 0 })).toBe(true);
		expect(slowEnoughToLeave({ vx: GET_OUT_SPEED, vz: 0 })).toBe(true);
		expect(slowEnoughToLeave({ vx: 3, vz: 4 })).toBe(false);
	});

	it('refuses the press at speed: still in the car, and the prompt says slow down', () => {
		const run = rolling(8);
		expect(driveOffer(run, rules)).toBe('slow');
		const step = stepRun(run, input(true), rules);
		expect(step.run.drive).toBeTruthy();
		expect(step.drive?.out).toBeUndefined();
		expect(driveOffer(step.run, rules)).toBe('slow');
	});

	it('lets the pilot out below the threshold', () => {
		const run = rolling(GET_OUT_SPEED * 0.5);
		expect(driveOffer(run, rules)).toBe('out');
		const step = stepRun(run, input(true), rules);
		expect(step.drive?.out).toBe(true);
		expect(step.run.drive ?? null).toBeNull();
		expect(step.run.cars?.some((c) => c.id === run.drive!.id)).toBe(true);
	});

	it('lets the pilot out once the car coasts down, and never fires a press made at speed', () => {
		let run = stepRun(rolling(6), input(true), rules).run;
		expect(run.drive).toBeTruthy();
		// Hands off and no press: it coasts down, and the refused press is not kept for later.
		let steps = 0;
		while (!slowEnoughToLeave(run.drive!) && steps < 600) {
			const step = stepRun(run, input(false), rules);
			expect(step.drive?.out).toBeUndefined();
			run = step.run;
			steps++;
		}
		expect(speedOf(run)).toBeLessThanOrEqual(GET_OUT_SPEED);
		for (let i = 0; i < 30; i++) {
			const step = stepRun(run, input(false), rules);
			expect(step.drive?.out).toBeUndefined();
			run = step.run;
		}
		expect(run.drive).toBeTruthy();
		expect(driveOffer(run, rules)).toBe('out');
		// A fresh press now gets them out.
		const out = stepRun(run, input(true), rules);
		expect(out.drive?.out).toBe(true);
		expect(out.run.drive ?? null).toBeNull();
	});

	it('refuses getting out in mid-air or while falling, even at zero ground speed (#3777)', () => {
		const parked = rolling(0);
		const apex: Drive = { ...parked.drive!, y: 1.5, vy: 0, air: true };
		const falling: Drive = { ...parked.drive!, y: 0.34, vy: -18.86, air: true };
		const steppingOff: Drive = { ...parked.drive!, y: 0.25, vy: -0.33 };
		expect(slowEnoughToLeave(apex)).toBe(false);
		expect(slowEnoughToLeave(falling)).toBe(false);
		expect(slowEnoughToLeave(steppingOff)).toBe(false);
		const airRun: Run = { ...parked, drive: falling };
		expect(driveOffer(airRun, rules)).toBe('slow');
		const step = stepRun(airRun, input(true), rules);
		expect(step.run.drive).toBeTruthy();
		expect(step.drive?.out).toBeUndefined();
	});
});
