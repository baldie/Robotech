// The slower cases of lostWithCar.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { applyHit, lostWithCar } from '../run';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import { carsWorld, stepDrive, withMoved, type Drive, type MovedCar } from './drive';
import { nearCars, shoveCars } from './impact';
import { rules, kit, SEATS, seated, step, blast, expectLost } from './lostWithCar.checks';

describe('the pilot lost with the car (#1404)', () => {
	it('is MIA on the step a car a ram emptied blows, in either seat', () => {
		// The ram's own damage (drive/impact `shoveCars`), as the run's drive step takes it.
		const base: FootSurroundings = { near: () => [] };
		for (const seat of SEATS) {
			const run = seated(seat);
			const d = run.drive!;
			const car = kit.cars[d.id]!;
			const other = kit.cars.find((c) => c.id !== d.id)!;
			// One hit left, flat out up the struck car's nose.
			let drive: Drive = {
				...d,
				health: 1,
				x: other.x,
				z: other.z - (other.hd + car.hd + 0.5),
				heading: 0,
				vx: 0,
				vz: 25
			};
			let moved: readonly MovedCar[] | undefined = [];
			let killed: Drive | null = null;
			for (let i = 0; i < 30 && !killed; i++) {
				const others = nearCars(kit.cars, moved, kit.condition, drive, 12).filter(
					(o) => o.car.id === other.id
				);
				const open = carsWorld(base, kit.cars, moved, [drive.id, other.id]);
				const s = stepDrive(drive, car, kit.code.STILL, open, STEP_MS, kit.tuning);
				const hit = shoveCars(s.drive, car, others, kit.tuning);
				for (const m of hit.struck) moved = withMoved(moved, m);
				if (hit.died) killed = hit.drive;
				else drive = hit.drive;
			}
			expect(killed, 'the ram emptied the car').not.toBeNull();
			// Not lost on the ram's step: it burns first (#1853) ...
			expect(lostWithCar({ ...run, drive }, step(run, killed!), rules).death).toBeUndefined();
			// ... and the pilot goes with it when it blows.
			expectLost(blast({ ...run, drive: killed! }));
		}
	});

	it("is MIA on the step a car the foes' fire emptied blows, in either seat", () => {
		for (const seat of SEATS) {
			const run = seated(seat);
			const last = { ...run, drive: { ...run.drive!, health: 1 } };
			const struck = applyHit(last, { victim: { kind: 'pilot' }, damage: 1 }, rules).run;
			// The car took it, not the pilot ...
			expect(struck.drive).toMatchObject({ health: 0, dead: true });
			expect(struck.death.mia).toBeNull();
			// ... not lost on that step: it burns first (#1853) ...
			expect(lostWithCar(last, step(last, struck.drive!), rules).death).toBeUndefined();
			// ... and the pilot goes with it when it blows.
			expectLost(blast(struck));
		}
	});
});
