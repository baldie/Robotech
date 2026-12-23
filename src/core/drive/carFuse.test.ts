// An emptied car burns for CAR_FUSE (12 s, #2050; first 5 s) before it blows (#1853, David 2026-12-16: "when
// the car is ready to explode it should be on fire, and give the player 5
// seconds before it explodes to get out"), on a real city's run stepped by
// `stepRun`: the driven car, a car moved and left, and a car the city parked,
// by one rule. The hit that empties it lights the fuse with no blast; the
// blast comes the full fuse of sim time on, never sooner; hits while it burns change
// nothing; the pilot can get out, and still in the seat is lost with it.
import { describe, expect, it } from 'vitest';
import { applyHit, stepRun } from '../run';
import { STEP_MS } from '../loop';
import { CarDamage } from '../city/carBlast';
import { type MovedCar } from './drive';
import { rules, kit, FUSE, still, dying, untilBlast } from './carFuse.checks';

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
