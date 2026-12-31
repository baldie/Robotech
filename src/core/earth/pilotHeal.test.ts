// The Earth rider mends (#4072), as the game plays it: hurt through the one
// damage path, stepped by `stepRun`, on foot, in the saddle and in armour.
import { describe, expect, it } from 'vitest';
import { cityRulesData } from '../net';
import { citySim } from '../city/simCity';
import { inArmour, standsArmoured } from '../drive/armour';
import { ARMOUR } from '../drive/armour';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { HEAL, pilotHarm } from '../onfoot/pilotHealth';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { applyHit, stepRun, type Hit, type Run, type RunInput } from '../run';
import { SCOUT } from './scout';

const SEARCH = '?biome=earth&cityseed=5&saddlegun=off';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const rules = buildCityRules(data, code, { sim });
const STILL = hands();
const change = hands({ transform: () => true });

const steps = (ms: number) => Math.ceil(ms / STEP_MS);
const after = (run: Run, ticks: number, input: RunInput = STILL) => {
	for (let t = 0; t < ticks; t++) run = { ...stepRun(run, input, rules).run, scouts: [] };
	return run;
};
/** On foot beside the parked Cyclone, no Invid about. */
const afoot = (): Run => {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const left = run.cars![0]!;
	return { ...placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0), scouts: [] };
};
const CLAW: Hit = { victim: { kind: 'pilot' }, damage: SCOUT.claw.damage, source: null };
const clawed = (run: Run, by: Hit = CLAW) => applyHit(run, by, rules).run;

describe('the Earth rider mends (#4072)', () => {
	it('stays hurt through the wait, then mends over time until whole', () => {
		const hurt = clawed(afoot());
		const waited = after(hurt, steps(HEAL.waitMs) - 2);
		expect(pilotHarm(waited)).toBeCloseTo(SCOUT.claw.damage, 6);
		const half = after(waited, steps((SCOUT.claw.damage * HEAL.fullMs) / 2));
		expect(pilotHarm(half)).toBeGreaterThan(SCOUT.claw.damage * 0.4);
		expect(pilotHarm(half)).toBeLessThan(SCOUT.claw.damage * 0.6);
		const whole = after(half, steps((SCOUT.claw.damage * HEAL.fullMs) / 2) + 4);
		expect(pilotHarm(whole)).toBe(0);
	});

	it('puts the mending off again at every hurt, a disc’s included', () => {
		const mending = after(clawed(afoot()), steps(HEAL.waitMs + 1000));
		const was = pilotHarm(mending);
		expect(was).toBeLessThan(SCOUT.claw.damage);
		const disc = clawed(mending, { ...CLAW, damage: 0.02, light: true });
		expect(pilotHarm(disc)).toBeCloseTo(was + 0.02, 6);
		expect(pilotHarm(after(disc, steps(HEAL.waitMs) - 2))).toBeCloseTo(was + 0.02, 6);
	});

	it('keeps the hurt through getting on, folding into armour and out again', () => {
		const hurt = clawed(clawed(afoot()));
		expect(pilotHarm(hurt)).toBeCloseTo(SCOUT.claw.damage * 2, 6);
		const on = after(hurt, 1, use);
		expect(on.drive?.cls).toBe('cyclone');
		expect(pilotHarm(on)).toBeCloseTo(SCOUT.claw.damage * 2, 6);
		const rider: Run = { ...on, tank: { level: 10, max: 10 } };
		const changing = steps(ARMOUR.changeMs) + 2;
		const up = after(after(rider, 1, change), changing);
		expect(standsArmoured(up.drive)).toBe(true);
		expect(pilotHarm(up)).toBeCloseTo(SCOUT.claw.damage * 2, 6);
		// In armour the machine takes the blow, and the rider in it still mends in time.
		expect(pilotHarm(clawed(up))).toBeCloseTo(SCOUT.claw.damage * 2, 6);
		const rested = after(up, steps(HEAL.waitMs + 3000));
		expect(pilotHarm(rested)).toBeLessThan(SCOUT.claw.damage * 2);
		expect(pilotHarm(rested)).toBeGreaterThan(SCOUT.claw.damage);
		const down = after(after(rested, 1, change), changing);
		expect(inArmour(down.drive!)).toBe(false);
		expect(pilotHarm(down)).toBeLessThanOrEqual(pilotHarm(rested));
		expect(pilotHarm(down)).toBeGreaterThan(SCOUT.claw.damage);
	});
});
