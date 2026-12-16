// The depots cost the city nothing (#446): each stands in a building that
// cost more to draw, and their fittings come out of the lobbies' counted cap
// (render/city/lobbies.checks adds DEPOT_TRIANGLES).
import { describe, expect, it } from 'vitest';
import { macrossCity } from '../../core/city/levels';
import { DEPOT, depotsOf, withDepots } from '../../core/depot/depots';
import { depotMast } from '../../core/depot/mast';
import { shadowHulls } from './shadowHull';
import { depotCostChecks } from './depot.checks';
import {
	carriedGeometry,
	DEPOT_FITTING_TRIANGLES,
	DEPOT_TRIANGLES,
	fittings,
	KIT_MODEL_TRIANGLES,
	MAST_TRIANGLES,
	mastGeometry,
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

describe('the depots’ comms masts (#1617)', () => {
	const city = withDepots(macrossCity(29));
	const list = depotsOf(city);

	it('draws the mast in MAST_TRIANGLES, every face lit from outside', () => {
		for (const d of list) {
			const m = depotMast(d, d.ground + DEPOT.height);
			const g = geometry();
			mastGeometry(g, m);
			expect(g.positions.length / 9).toBe(MAST_TRIANGLES);
			for (let t = 0; t < g.positions.length / 9; t++) {
				const o = t * 9;
				const cx = (g.positions[o]! + g.positions[o + 3]! + g.positions[o + 6]!) / 3;
				const cy = (g.positions[o + 1]! + g.positions[o + 4]! + g.positions[o + 7]!) / 3;
				const cz = (g.positions[o + 2]! + g.positions[o + 5]! + g.positions[o + 8]!) / 3;
				const [nx, ny, nz] = [g.normals[o]!, g.normals[o + 1]!, g.normals[o + 2]!];
				// The panels (after the lattice's 36) are boxes, wound as supplyView's.
				if (t >= 36 && t < 72) continue;
				expect(Math.abs(ny)).toBeLessThan(0.5);
				// Out of the mast's axis.
				expect(
					(cx - m.x) * nx + (cz - m.z) * nz,
					`triangle ${t} at ${cy.toFixed(1)} m`
				).toBeGreaterThan(-1e-6);
			}
		}
	});

	it('leaves the mast out with ?depotmast=off', () => {
		const d = list[0]!;
		const on = geometry(),
			off = geometry();
		fittings(on, d, d.ground + DEPOT.height);
		fittings(off, d, d.ground + DEPOT.height, true, false);
		expect((on.positions.length - off.positions.length) / 9).toBe(MAST_TRIANGLES);
	});

	it('casts: each depot’s run of the shadow hull holds its mast, and none with the switch off', () => {
		const count = (masts: boolean) => {
			const by = new Map<number, number>();
			for (const t of shadowHulls(city, masts))
				for (const b of t.buildings) by.set(b.id, (by.get(b.id) ?? 0) + b.count);
			return by;
		};
		const on = count(true),
			off = count(false);
		for (const d of list) {
			const top = Math.max(...city.buildings[d.building]!.parts.map((p) => p.y1));
			const tall = depotMast(d, top).head;
			expect(on.get(d.building)! - off.get(d.building)!).toBe(8 * 3);
			expect(tall).toBeGreaterThan(top + 30);
		}
	});
});
