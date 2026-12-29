// Getting in and out of a car on the Use (#1383): no press of its own, on a
// real city's run stepped by `stepRun`. Beside a car the Use's other jobs come
// first; the car takes the press only when none of them wants it.
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { drop } from '../hand/hand';
import * as onFoot from '../onfoot';
import { driveOffer, handNow, stepRun, useOffer, type Run, type RunInput } from '../run';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { PRESSES } from '../net/messages';
import { startRun } from '../net/start';
import { useChips } from '../../ui/hud/chips';
import { forwardSpeed, GET_OUT_SPEED, type Drive } from './drive';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules = buildCityRules(
	cityRulesData('?cityseed=5&death=off', { seed: 5, lowPower: false, arrival: true }),
	code
);
const kit = rules.drive!;

const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => onFoot.STAND_STILL
};
/** The Use pressed once on this step. */
const use: RunInput = { ...still, exit: () => true };

// A whole car on the street.
const car = kit.cars.find((c) => kit.condition(c.id) === 'whole')!;

/** On foot beside the car's driver's door, settled on the street. */
function beside(): Run {
	const out = car.hw + 0.6;
	const side = kit.code.DRIVER_SIDE;
	let run = startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: [
			{
				kind: 'pilot',
				at: {
					x: car.x + Math.cos(car.heading) * side * out,
					y: car.y,
					z: car.z - Math.sin(car.heading) * side * out
				},
				yaw: car.heading
			}
		]
	});
	for (let i = 0; i < 10; i++) run = stepRun(run, still, rules).run;
	return run;
}

/** Seated in the car, rolling along its nose at `speed` m/s. */
function rolling(speed: number): Run {
	const run = startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: [{ kind: 'drive', dying: false }]
	});
	const d = run.drive!;
	const moving: Drive = { ...d, vx: Math.sin(d.heading) * speed, vz: Math.cos(d.heading) * speed };
	return { ...run, drive: moving };
}

describe('cars on the Use (#1383)', () => {
	it('has no drive press of its own', () => {
		expect(PRESSES as readonly string[]).not.toContain('drive');
		// A RunInput carries no `drive` read: the Use is the only way in.
		const keys: (keyof RunInput)[] = ['exit', 'exitTap', 'exitHeld'];
		expect(keys).not.toContain('drive');
	});

	it('gets in beside a car on the Use, and out again once it is stopped', () => {
		const run = beside();
		expect(useOffer(run, rules)).toBeNull();
		expect(driveOffer(run, rules)).toBe('in');
		// Standing still with no press, nothing happens.
		expect(stepRun(run, still, rules).run.drive ?? null).toBeNull();
		const inside = stepRun(run, use, rules);
		expect(inside.drive?.in).toMatchObject({ runs: true });
		expect(inside.run.drive).toMatchObject({ id: car.id });
		expect(driveOffer(inside.run, rules)).toBe('out');
		const out = stepRun(inside.run, use, rules);
		expect(out.drive?.out).toBe(true);
		expect(out.run.drive ?? null).toBeNull();
		expect(out.run.foot).toBeTruthy();
	});

	it('does nothing on the Use at speed, and the prompt says Slow down', () => {
		const run = rolling(8);
		expect(driveOffer(run, rules)).toBe('slow');
		const step = stepRun(run, use, rules);
		expect(step.drive?.out).toBeUndefined();
		expect(step.run.drive).toBeTruthy();
		expect(driveOffer(step.run, rules)).toBe('slow');
		// Nearly stopped, the same press gets out.
		const slow = rolling(GET_OUT_SPEED * 0.5);
		expect(driveOffer(slow, rules)).toBe('out');
		expect(stepRun(slow, use, rules).drive?.out).toBe(true);
	});

	it('picks up what lies at the pilot’s feet first, and gets in on the next press', () => {
		const run = beside();
		const p = run.foot!;
		// A tape lying just ahead of the pilot, faced.
		const at = {
			x: p.position.x + Math.sin(p.facing) * 0.5,
			y: p.position.y,
			z: p.position.z + Math.cos(p.facing) * 0.5
		};
		// Minmei's tape (#450), put down here.
		expect(run.cassette).toBeTruthy();
		const lying: Run = {
			...run,
			hand: drop(run.hand!, { kind: 'tape' }, at, 0, run.clock),
			cassette: { ...run.cassette!, phase: 'dropped' }
		};
		expect(handNow(lying, rules)).toBe('pick');
		expect(useOffer(lying, rules)).toBe('pick');
		// The pickup wins: the car offers nothing while it does.
		expect(driveOffer(lying, rules)).toBeNull();
		const picked = stepRun(lying, use, rules);
		expect(picked.hand?.picked).toBe('tape');
		expect(picked.run.drive ?? null).toBeNull();
		// Nothing left lying: the next press is the car's.
		expect(driveOffer(picked.run, rules)).toBe('in');
		const inside = stepRun(picked.run, use, rules);
		expect(inside.run.drive).toMatchObject({ id: car.id });
	});

	it('offers no car beside a repair in Macross City, where a tap does not get in (#3435)', () => {
		const run = beside();
		const p = run.foot!.position;
		// A kit in hand and the hurt Veritech near enough to mend, too far to board.
		const mending: Run = {
			...run,
			repair: { toolkit: true, heldMs: 0 },
			death: { ...run.death, hits: 1 },
			craft: { ...run.craft, position: { ...run.craft.position, x: p.x + 9, z: p.z } }
		};
		expect(mending.noMachine).toBeFalsy();
		// The car is there for the taking without the repair.
		expect(driveOffer({ ...mending, repair: run.repair }, rules)).toBe('in');
		expect(useOffer(mending, rules)).toBe('repair');
		const tapped = stepRun(mending, { ...still, exitTap: () => true }, rules).run;
		expect(tapped.drive ?? null).toBeNull();
		const offer = driveOffer(mending, rules);
		expect(offer).toBeNull();
		const chips = useChips('repair', offer, 'touch', false, 0, null, false);
		expect(chips.map((c) => c.word)).toEqual(['Repair']);
	});

	it('floors it on the button held in the step’s foot intent (#1393, #3294), through stepRun', () => {
		const floor = (gas: boolean): RunInput => ({
			...still,
			foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, gas })
		});
		let plain = rolling(0);
		let red = plain;
		for (let i = 0; i < 20; i++) {
			plain = stepRun(plain, floor(false), rules).run;
			red = stepRun(red, floor(true), rules).run;
		}
		expect(plain.drive!.boost).toBe(0);
		expect(red.drive!.boost).toBeGreaterThan(0.9);
		expect(forwardSpeed(red.drive!)).toBeGreaterThan(forwardSpeed(plain.drive!));
	});
});
