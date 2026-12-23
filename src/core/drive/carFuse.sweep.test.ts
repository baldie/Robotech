// The slower cases of carFuse.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { stepRun, type Run } from '../run';
import { STEP_MS } from '../loop';
import { withMoved, type MovedCar } from './drive';
import { rules, kit, FUSE, still, getOut, dying, untilBlast } from './carFuse.checks';

describe('a car emptied under the pilot burns before it blows (#1853)', () => {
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
});
