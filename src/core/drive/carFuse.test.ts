// An emptied car burns for CAR_FUSE (12 s, #2050; first 5 s) before it blows (#1853, David 2026-12-16: "when
// the car is ready to explode it should be on fire, and give the player 5
// seconds before it explodes to get out"), on a real city's run stepped by
// `stepRun`: the driven car, a car moved and left, and a car the city parked,
// by one rule. The hit that empties it lights the fuse with no blast; the
// blast comes the full fuse of sim time on, never sooner; hits while it burns change
// nothing; the pilot can get out, and still in the seat is lost with it.
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { applyHit, stepRun, type Run, type RunInput, type RunStep } from '../run';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun } from '../net/start';
import { STEP_MS } from '../loop';
import { CarDamage } from '../city/carBlast';
import { withMoved, type MovedCar } from './drive';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules = buildCityRules(
	cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: true }),
	code
);
const kit = rules.drive!;
/** The fuse, pinned so a change to it is deliberate: David's 5 s (#1853), lengthened to 12 s (#2050). */
const FUSE = 12_000;

const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => onFoot.STAND_STILL
};
const getOut: RunInput = { ...still, exit: () => true };

/** The pilot at the wheel of a car whose health is gone, so its first step empties it. */
const dying = (): Run =>
	startRun(rules, { from: 'chase', speed: 150, stages: [{ kind: 'drive', dying: true }] });

/** Steps `run` until a car blows (or `limit` steps): the step it blew on, or null. */
function untilBlast(
	run: Run,
	input: (i: number) => RunInput = () => still,
	limit = 900
): { step: RunStep; steps: RunStep[] } | null {
	const steps: RunStep[] = [];
	for (let i = 0; i < limit; i++) {
		const out = stepRun(run, input(i), rules);
		steps.push(out);
		if (out.carBlasts?.length) return { step: out, steps };
		run = out.run;
	}
	return null;
}

describe('a car emptied under the pilot burns before it blows (#1853)', () => {
	it('lights a 12 s fuse on the emptying step: no blast, no MIA', () => {
		const out = stepRun(dying(), still, rules);
		expect(out.run.drive).toMatchObject({ health: 0, dead: true });
		expect(out.run.drive!.burning).toEqual({ until: out.run.clock + FUSE });
		expect(out.carBlasts).toBeUndefined();
		expect(out.run.death.mia).toBeNull();
		expect(out.drive?.lost).toBeUndefined();
	});

	it('blows at exactly the fuse of sim time, not before, and the pilot in the seat is lost with it', () => {
		const first = stepRun(dying(), still, rules);
		const lit = first.run.clock;
		const blown = untilBlast(first.run);
		expect(blown, 'it blew').not.toBeNull();
		const { step, steps } = blown!;
		// Every step before it: still burning, nobody MIA.
		for (const s of steps.slice(0, -1)) {
			expect(s.run.drive!.burning).toBeDefined();
			expect(s.run.death.mia).toBeNull();
		}
		expect(step.run.clock - lit).toBeGreaterThanOrEqual(FUSE);
		expect(step.run.clock - lit).toBeLessThan(FUSE + STEP_MS);
		expect(step.carBlasts).toEqual([
			{ id: step.run.drive!.id, at: expect.objectContaining({ x: step.run.drive!.x }) }
		]);
		expect(step.run.drive).toMatchObject({ blown: true });
		expect(step.run.drive!.burning).toBeUndefined();
		// Still at the wheel (#1404): MIA on the blast's step.
		expect(step.drive?.lost).toBe(true);
		expect(step.run.death.mia).toMatchObject({ atMs: step.run.clock });
		// It blows once.
		expect(stepRun(step.run, still, rules).carBlasts).toBeUndefined();
	});

	it('lets the pilot get out on foot during the fuse; the car still blows on time, with nobody lost', () => {
		const first = stepRun(dying(), still, rules);
		const lit = first.run.clock;
		const id = first.run.drive!.id;
		// The exit press 2 s in.
		const at = Math.round(2000 / STEP_MS);
		const blown = untilBlast(first.run, (i) => (i === at ? getOut : still));
		expect(blown).not.toBeNull();
		const { step, steps } = blown!;
		const out = steps[at]!;
		expect(out.run.drive).toBeNull();
		expect(out.run.foot).toBeTruthy();
		// Parked where it stood, still burning on the same fuse.
		expect(out.run.cars!.find((c) => c.id === id)!.burning).toEqual({ until: lit + FUSE });
		expect(step.run.clock - lit).toBeGreaterThanOrEqual(FUSE);
		expect(step.run.clock - lit).toBeLessThan(FUSE + STEP_MS);
		expect(step.carBlasts!.map((b) => b.id)).toEqual([id]);
		expect(step.run.cars!.find((c) => c.id === id)).toMatchObject({ blown: true });
		expect(step.run.death.mia).toBeNull();
		expect(step.drive?.lost).toBeUndefined();
	});

	it('never shortens the fuse for the hits it takes while burning', () => {
		let run = stepRun(dying(), still, rules).run;
		const until = run.drive!.burning?.until;
		expect(until).toBeDefined();
		for (let i = 0; i < 20; i++) {
			run = applyHit(run, { victim: { kind: 'pilot' }, damage: 1 }, rules).run;
			run = stepRun(run, still, rules).run;
			expect(run.drive!.burning).toEqual({ until });
			expect(run.death.mia).toBeNull();
		}
	});
});

describe('a car moved and left burns before it blows, by the same rule (#1853)', () => {
	it('lights on the strike that empties it, and blows the fuse on', () => {
		const start = dying();
		const d = start.drive!;
		const left: MovedCar = kit.code.parkCar({ ...d, health: 1, dead: false });
		// The pilot out and standing off; a foe's round lands on the car on the first step.
		const run: Run = {
			...start,
			drive: null,
			cars: withMoved(start.cars, left),
			carStrikes: [{ id: d.id, due: start.clock, damage: 1, point: { x: d.x, y: d.y + 1, z: d.z } }]
		};
		const first = stepRun(run, still, rules);
		const car = first.run.cars!.find((c) => c.id === d.id)!;
		expect(car).toMatchObject({ health: 0, dead: true });
		expect(car.burning).toEqual({ until: first.run.clock + FUSE });
		expect(first.carBlasts).toBeUndefined();
		const blown = untilBlast(first.run);
		expect(blown).not.toBeNull();
		expect(blown!.step.run.clock - first.run.clock).toBeGreaterThanOrEqual(FUSE);
		expect(blown!.step.run.clock - first.run.clock).toBeLessThan(FUSE + STEP_MS);
		expect(blown!.step.carBlasts!.map((b) => b.id)).toEqual([d.id]);
		expect(blown!.step.run.death.mia).toBeNull();
	});

	it('keeps its fuse when somebody gets back in: boarding never relights it', () => {
		const start = dying();
		const d = start.drive!;
		const left: MovedCar = {
			...kit.code.parkCar(d),
			health: 0,
			dead: true,
			burning: { until: 1234 }
		};
		const offer = { car: kit.cars[d.id]!, runs: false };
		expect(kit.code.boardCar(offer, [left], kit.tuning).burning).toEqual({ until: 1234 });
	});
});

describe('a car the city parked burns before it blows, by the same rule (#1853)', () => {
	it('lights on the round that empties it and blows the fuse after that round landed', () => {
		const cars = new CarDamage<string>(12, 3);
		for (let i = 0; i < 11; i++) cars.shoot('a', 100);
		cars.shoot('a', 200);
		const lit = cars.frame(200);
		expect(lit.map((h) => h.kind)).toContain('ignite');
		expect(lit.map((h) => h.kind)).not.toContain('blast');
		expect(cars.isBurning('a')).toBe(true);
		// Hits while it burns: they ring, and never bring it sooner.
		cars.shoot('a', 300, 50);
		expect(cars.frame(300).map((h) => h.kind)).toEqual(['hit']);
		expect(cars.frame(200 + FUSE - 1)).toEqual([]);
		expect(cars.frame(200 + FUSE)).toEqual([{ key: 'a', kind: 'blast', at: 200 + FUSE }]);
		expect(cars.isBurning('a')).toBe(false);
		expect(cars.isWreck('a')).toBe(true);
	});
});
