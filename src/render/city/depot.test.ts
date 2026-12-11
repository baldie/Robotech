// The depots cost the city nothing (#446): each stands in a building that
// cost more to draw, and their fittings come out of the lobbies' counted cap
// (render/city/lobbies.checks adds DEPOT_TRIANGLES).
import { describe, expect, it } from 'vitest';
import { macrossCity } from '../../core/city/levels';
import { DEPOT, depotsOf, pickDepots, withDepots } from '../../core/depot/depots';
import { buildCity, DEPOT_BODY_TRIANGLES, triangleCounts } from './build';
import {
	carriedGeometry,
	DEPOT_FITTING_TRIANGLES,
	DEPOT_TRIANGLES,
	fittings,
	KIT_MODEL_TRIANGLES,
	TOOLKIT_TRIANGLES
} from './depotView';
import { geometry } from './supplyView';

const total = (g: ReturnType<typeof buildCity>) =>
	Object.values(triangleCounts(g)).reduce((a, b) => a + b, 0);
/** Each building's triangles: every range it owns (its body, its roof's dressing, its signs). */
const owned = (g: ReturnType<typeof buildCity>) =>
	g.ruins!.map((r) => r.ranges.reduce((n, x) => n + x.count / 3, 0));

describe('the depots’ cost (#446)', () => {
	// The heaviest cities (render/city/build.checks) and a spread of others.
	for (const seed of [29, 11, 2, 27, 0, 7]) {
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

	it('keeps each depot’s fittings and the carried toolkit within what the lobbies’ cap gives them', () => {
		for (const seed of [29, 11, 7]) {
			const city = withDepots(macrossCity(seed));
			for (const d of depotsOf(city)) {
				const g = geometry();
				fittings(g, d, d.ground + DEPOT.height);
				expect(g.positions.length / 9).toBeLessThanOrEqual(DEPOT_FITTING_TRIANGLES);
			}
		}
		expect(carriedGeometry().positions.length / 9).toBe(TOOLKIT_TRIANGLES);
		expect(DEPOT_TRIANGLES).toBeGreaterThanOrEqual(
			DEPOT.max * DEPOT_FITTING_TRIANGLES + TOOLKIT_TRIANGLES
		);
	});

	it('with the kit model (#756), the racks drop their code box and one model fits the same reserve', () => {
		for (const seed of [29, 11, 7]) {
			const city = withDepots(macrossCity(seed));
			for (const d of depotsOf(city)) {
				const g = geometry();
				fittings(g, d, d.ground + DEPOT.height, false);
				expect(g.positions.length / 9).toBeLessThanOrEqual(
					DEPOT_FITTING_TRIANGLES - TOOLKIT_TRIANGLES
				);
			}
		}
		expect(DEPOT_TRIANGLES).toBeGreaterThanOrEqual(
			DEPOT.max * (DEPOT_FITTING_TRIANGLES - TOOLKIT_TRIANGLES) + KIT_MODEL_TRIANGLES
		);
		// A small pickup: a few hundred triangles, not the source's thousands.
		expect(KIT_MODEL_TRIANGLES).toBeLessThanOrEqual(250);
	});
});
