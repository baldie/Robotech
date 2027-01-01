// The Cyclone's armour folded against a wall (#4450): the bike is longer than the armour stood
// there, and is let out of the wall a little at a time as it folds, never in one jump.
import { describe, expect, it } from 'vitest';
import { overlap, rectOf } from '../drive/impact';
import { armoured, rulesOf } from './armourJump.checks';
import { against, checkFold, checkHouses, fold, moved, STANCES, sunk } from './foldWall.checks';
import { EAST, OPEN, standing, staysOn, wall } from './thrown.checks';

const open = staysOn(rulesOf(5));

describe("the Cyclone's armour folded against a wall (#4450)", () => {
	for (const [what, thick] of [
		['a house wall', 1],
		['a thin wall', 0.15]
	] as const)
		it.each(Object.entries(STANCES))(`${what}, %s: no jump, and not in it`, (how, off) => {
			const face = OPEN.x + 4;
			const rules = standing(open, [wall(4, { thick })]);
			const run = against(rules, OPEN.x, OPEN.z, EAST, off);
			expect(run.drive!.x, `${how}: up against it`).toBeGreaterThan(face - 0.6);
			const end = checkFold(rules, run, how);
			expect(end.x, `${how}: still this side of it`).toBeLessThan(face);
		});

	it('is as still as ever in the open', () => {
		const run = armoured(open, OPEN.x, OPEN.z, EAST);
		const { leap, turned } = moved(run, fold(open, run));
		expect(leap).toBeLessThan(1e-6);
		expect(turned).toBeLessThan(1e-6);
	});

	it('beside a parked car: no jump, and not in it', () => {
		const car = open.drive!.cars.find((c) => c.cls === 'sedan')!;
		for (const side of [1, -1])
			for (const [how, off] of Object.entries(STANCES)) {
				const out = car.hw + 0.5;
				const x = car.x + Math.cos(car.heading) * out * side;
				const z = car.z - Math.sin(car.heading) * out * side;
				const run = armoured(open, x, z, car.heading - (Math.PI / 2) * side + off);
				const steps = fold(open, run);
				expect(moved(run, steps).leap, how).toBeLessThan(0.05);
				const { hw, hd } = open.drive!.cars[run.drive!.id]!;
				const end = steps.at(-1)!.run.drive!;
				const into = overlap(
					rectOf(end.x, end.z, end.heading, hw, hd),
					rectOf(car.x, car.z, car.heading, car.hw, car.hd)
				);
				expect(into?.depth ?? 0, `${how}: clear of it`).toBeLessThan(0.06);
			}
	});

	it('folds against the houses of the town', () => {
		expect(checkHouses(5, (i) => i % 24 === 0)).toBeGreaterThan(12);
	});

	it('across an alley shorter than the bike, it comes round along it and not through a wall', () => {
		for (const wide of [1.2, 1.6, 2, 2.3]) {
			const rules = standing(open, [wall(wide / 2), wall(-wide / 2 - 1)]);
			for (const off of [0, 0.3, -0.3]) {
				const run = armoured(rules, OPEN.x, OPEN.z, EAST + off);
				const steps = fold(rules, run);
				const it = `${wide} m wide, ${off} off across it`;
				expect(moved(run, steps).leap, it).toBeLessThan(0.1);
				const end = steps.at(-1)!.run.drive!;
				expect(Math.abs(end.x - OPEN.x), `${it}: in the alley`).toBeLessThan(wide / 2);
				expect(sunk(rules, end), `${it}: in no wall`).toBeLessThan(0.05);
			}
		}
	});
});
