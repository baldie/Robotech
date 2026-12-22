// Every building's street doors from afar (#923), shared by two test files (#472):
//
//   farDoors.test.ts        one city's doors against a sample of its buildings,
//                           in `npm run ci:fast`, so the edit loop stays fast;
//   farDoors.sweep.test.ts  every building of several cities, the exhaustive
//                           sweep, in `npm test`, `npm run ci` and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { createFarDoorPlan, type FarDoor } from './farDoors';
import { streetDoorsOf, walkDoor } from './interior';
import type { CityLayout } from './layout';
import { shutterKey } from './shutters';

/** Every door the plan finds for `city`, planned from its middle until none waits. */
export function planAll(city: CityLayout): FarDoor[] {
	const plan = createFarDoorPlan(city);
	const out: FarDoor[] = [];
	while (plan.pending) out.push(...plan.step(0, 0, 50));
	return out;
}

export interface FarDoorChecks {
	readonly cases: readonly { readonly city: CityLayout; readonly ids: readonly number[] }[];
}

/** Registers the check: the far doors are exactly each building's street doors, none missing, none extra. */
export function farDoorChecks({ cases }: FarDoorChecks): void {
	it('plans every building’s street doors, and only those, for the Veritech to see', () => {
		for (const { city, ids } of cases) {
			const all = planAll(city);
			// Each door once.
			expect(new Set(all.map((d) => `${d.id}:${d.key}`)).size).toBe(all.length);
			const mismatched: string[] = [];
			let doors = 0;
			for (const id of ids) {
				// The street doors and those up a storey onto a footbridge (#996).
				const want = streetDoorsOf(city, id).filter(walkDoor).map(shutterKey).sort();
				const got = all
					.filter((d) => d.id === id)
					.map((d) => d.key)
					.sort();
				doors += want.length;
				if (want.join('|') !== got.join('|')) mismatched.push(`building ${id}`);
			}
			expect(mismatched.slice(0, 10)).toEqual([]);
			// Not a vacuous pass: the buildings checked have doors.
			expect(doors).toBeGreaterThan(ids.length / 2);
		}
	});
}
