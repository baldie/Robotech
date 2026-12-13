// The depots cost the city nothing (#446): each stands in a building that
// cost more to draw, and their fittings come out of the lobbies' counted cap
// (render/city/lobbies.checks adds DEPOT_TRIANGLES).
import { describe, expect, it } from 'vitest';
import { macrossCity } from '../../core/city/levels';
import { DEPOT, depotsOf, withDepots } from '../../core/depot/depots';
import { depotCostChecks } from './depot.checks';
import {
	carriedGeometry,
	DEPOT_FITTING_TRIANGLES,
	DEPOT_TRIANGLES,
	fittings,
	KIT_MODEL_TRIANGLES,
	TOOLKIT_TRIANGLES
} from './depotView';
import { geometry } from './supplyView';

describe('the depots’ cost (#446)', () => {
	// The heaviest cities (render/city/build.checks); a spread of others is the sweep's.
	depotCostChecks([29, 11]);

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
