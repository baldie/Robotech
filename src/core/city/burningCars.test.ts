/**
 * The evacuation's cars that stand on fire as the city loads (#2486): damaged
 * and burning in the run's own record from its first step, as a car the guns
 * set alight, so nobody gets in and the fuse blows them.
 */
import { describe, expect, it } from 'vitest';
import { CAR_FUSE } from '../drive/fuse';
import { STEP_MS } from '../loop';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules, drivingStock } from '../net/cityRules';
import { throughJson } from '../net/json.checks';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { driveOffer, stepRun, type Run, type RunInput } from '../run';
import { wreckOf } from './breakables';
import { citySim } from './simCity';
import type { StreetSim } from './street';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const SEARCH = '?cityseed=5&death=off';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: true });
const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const rules = buildCityRules(data, code, { sim });
const kit = rules.drive!;
const street = rules.street as StreetSim;

const fires = sim.evacuation.smokes.filter((s) => s.kind === 'car');
/** The drivable cars the evacuation's fires stand on, and each one's prop id. */
const alight = kit.cars.filter((c) => fires.some((s) => s.x === c.x && s.z === c.z));
const propOf = (car: { x: number; z: number }) =>
	street.placements.findIndex((p) => p.x === car.x && p.z === car.z);
const parked = kit.cars.filter((c) => !alight.includes(c));

const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => onFoot.STAND_STILL
};
const use: RunInput = { ...still, exit: () => true };

/** A run with the pilot on foot at `car`'s driver's door. */
function beside(car: (typeof kit.cars)[number]): Run {
	const out = (car.hw + 0.6) * kit.code.DRIVER_SIDE;
	const at = {
		x: car.x + Math.cos(car.heading) * out,
		y: car.y,
		z: car.z - Math.sin(car.heading) * out
	};
	return startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: [{ kind: 'pilot', at, yaw: car.heading }]
	});
}
function on(run: Run, ms: number, input = still): Run {
	for (let t = 0; t < ms; t += STEP_MS) run = stepRun(run, input, rules).run;
	return run;
}

describe('a car on fire as the city loads (#2486)', () => {
	it('this city has one, among the cars a pilot could drive', () => {
		expect(drivingStock(sim).length).toBeGreaterThan(0);
		expect(alight).toHaveLength(1);
	});

	it('is wrecked and burning in the run’s record before its first step', () => {
		const run = startRun(rules, { from: 'chase', speed: 150, stages: [] });
		const id = propOf(alight[0]!);
		expect(run.street?.damage.fuses.map((f) => f.key)).toEqual([id]);
		expect(wreckOf(run.street?.breaks.down[id], run.clock)).toBe(1);
		expect(Object.keys(run.street!.breaks.down)).toEqual([String(id)]);
		expect(throughJson(run.street)).toEqual(run.street);
	});

	it('offers no way in, and a press of the Use does not get in', () => {
		const run = on(beside(alight[0]!), 200);
		expect(run.foot).toBeTruthy();
		expect(kit.condition(alight[0]!.id)).toBe('burning');
		expect(driveOffer(run, rules)).toBeNull();
		expect(stepRun(run, use, rules).run.drive ?? null).toBeNull();
	});

	it('leaves every other car whole, and one nearby still drives', () => {
		const run = on(beside(parked[0]!), 200);
		expect(parked.filter((c) => kit.condition(c.id) !== 'whole')).toEqual([]);
		expect(driveOffer(run, rules)).toBe('in');
		expect(stepRun(run, use, rules).run.drive?.id).toBe(parked[0]!.id);
	});

	it('blows once when its fuse burns down, silent till then, and burns again in a new run', () => {
		const id = propOf(alight[0]!);
		let run = startRun(rules, { from: 'chase', speed: 150, stages: [] });
		const blasts: { id: number; at: number }[] = [];
		const broke: number[] = [];
		while (run.clock < CAR_FUSE.ms + 500) {
			const step = stepRun(run, still, rules);
			run = step.run;
			for (const b of step.street?.blasts ?? []) blasts.push({ id: b.id, at: run.clock });
			if (run.clock < CAR_FUSE.ms) broke.push(...(step.street?.broke ?? []).map((b) => b.id));
		}
		expect(blasts.map((b) => b.id)).toEqual([id]);
		expect(Math.abs(blasts[0]!.at - CAR_FUSE.ms)).toBeLessThanOrEqual(STEP_MS);
		expect(broke).not.toContain(id);
		expect(run.street?.breaks.gone[id]).toBe('blown');
		const again = startRun(rules, { from: 'chase', speed: 150, stages: [] });
		expect(again.street?.breaks.gone).toEqual({});
		expect(kit.condition(alight[0]!.id)).toBe('burning');
	});
});
