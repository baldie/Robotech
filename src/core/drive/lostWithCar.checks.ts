// What lostWithCar.test.ts and lostWithCar.sweep.test.ts share (#2713).
import { expect } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { stepRun, type Run, type RunInput, type RunStep } from '../run';
import { citySim } from '../city/simCity';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun } from '../net/start';
import { type CarSeat, type Drive } from './drive';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
export const dataOf = (query: string) =>
	cityRulesData(query, { seed: 5, lowPower: false, arrival: true });
// One city for both sets of rules: `?death=off` lays nothing out differently (#2713).
export const sim = citySim('?cityseed=5', 5, {
	lowPower: false,
	graze: dataOf('?cityseed=5').graze
});
export const city = (query: string) => buildCityRules(dataOf(query), code, { sim });
// Death's rules on, as they ship (#619).
export const rules = city('?cityseed=5');
export const kit = rules.drive!;

export const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => onFoot.STAND_STILL
};

export const SEATS: readonly CarSeat[] = ['driver', 'passenger'];

/** The pilot in the drivable car nearest the craft, in `seat`; `dying`: its health gone, so its own step kills it. */
export function seated(seat: CarSeat, dying = false, r = rules): Run {
	const run = startRun(r, { from: 'chase', speed: 150, stages: [{ kind: 'drive', dying }] });
	return { ...run, drive: { ...run.drive!, seat } };
}

export const step = (run: Run, drive: Drive): RunStep => ({
	run: { ...run, drive },
	contact: null,
	hit: null
});

/**
 * Steps `run` (its car emptied, or emptied on its first step) still at the
 * wheel until the car blows (#1853): that step, never MIA before it.
 */
export function blast(run: Run, r = rules): RunStep {
	for (let i = 0; i < 900; i++) {
		const out = stepRun(run, still, r);
		if (out.carBlasts?.length) return out;
		expect(out.run.death.mia, 'not MIA while it burns').toBeNull();
		expect(out.run.drive!.burning, 'burning').toBeDefined();
		run = out.run;
	}
	throw new Error('it never blew');
}

/** Says the pilot was lost with the car on this step: MIA, the event and the stamp. */
export function expectLost(out: RunStep): void {
	expect(out.death).toEqual({ hull: false, mia: true });
	expect(out.drive?.lost).toBe(true);
	expect(out.run.death.mia).toMatchObject({ atMs: out.run.clock });
}
