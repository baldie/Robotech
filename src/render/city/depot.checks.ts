// The depots cost the city nothing (#446): each stands in a building that
// cost more to draw. Shared by depot.test.ts (the two heaviest cities) and its
// sweep (a spread of others, #472, #1118).
import { expect, it } from 'vitest';
import { macrossCity } from '../../core/city/levels';
import { pickDepots, withDepots } from '../../core/depot/depots';
import { buildCity, DEPOT_BODY_TRIANGLES, triangleCounts } from './build';

const total = (g: ReturnType<typeof buildCity>) =>
	Object.values(triangleCounts(g)).reduce((a, b) => a + b, 0);
/** Each building's triangles: every range it owns (its body, its roof's dressing, its signs). */
const owned = (g: ReturnType<typeof buildCity>) =>
	g.ruins!.map((r) => r.ranges.reduce((n, x) => n + x.count / 3, 0));

/** One test per seed: the depots never make that city heavier, on either tier. */
export function depotCostChecks(seeds: readonly number[]): void {
	for (const seed of seeds) {
		it(`never makes city ${seed} heavier, on either tier`, () => {
			const plain = macrossCity(seed);
			const ids = pickDepots(plain);
			const city = withDepots(plain, ids);
			for (const lowPower of [false, true]) {
				const before = buildCity(plain, { lowPower, ruins: true });
				const after = buildCity(city, { lowPower, ruins: true });
				expect(total(after)).toBeLessThanOrEqual(total(before));
				const was = owned(before),
					now = owned(after);
				for (const id of ids) {
					// The shell alone, in the building's place, never more than what stood there.
					expect(after.ruins![id]!.ranges[0]!.count / 3).toBe(DEPOT_BODY_TRIANGLES);
					expect(now[id]!).toBeLessThanOrEqual(was[id]!);
					expect(before.ruins![id]!.ranges[0]!.count / 3).toBeGreaterThanOrEqual(
						DEPOT_BODY_TRIANGLES
					);
				}
				// It can still come down: its rubble fits its shell.
				for (const id of ids) expect(after.ruins![id]!.rubble.length).toBeGreaterThan(0);
			}
		});
	}
}
