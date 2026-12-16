// The comms mast over each depot (#1617): on its roof, clear of the roundel,
// its light over the blocks round it.
import { describe, expect, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { depotsOf, withDepots } from './depots';
import { DEPOT_MAST, depotMast, mastRing, pickDepotMast } from './mast';

describe('the depots’ comms masts (#1617)', () => {
	for (const seed of [29, 11, 7]) {
		const city = withDepots(macrossCity(seed));
		it(`stands each on its own roof, clear of the roundel, the light 44 m up (seed ${seed})`, () => {
			const list = depotsOf(city);
			expect(list.length).toBeGreaterThan(0);
			for (const d of list) {
				const top = Math.max(...city.buildings[d.building]!.parts.map((p) => p.y1));
				const m = depotMast(d, top);
				const r = d.bunker ? d.bunker.house : d.foot;
				// Every leg's foot on the roof.
				for (const [x, z] of mastRing(m, 0)) {
					expect(x).toBeGreaterThan(r.x0);
					expect(x).toBeLessThan(r.x1);
					expect(z).toBeGreaterThan(r.z0);
					expect(z).toBeLessThan(r.z1);
				}
				// Off the roof's roundel (render/city/depotView: a third of the shorter side).
				const cx = (r.x0 + r.x1) / 2,
					cz = (r.z0 + r.z1) / 2;
				const R = Math.min(r.x1 - r.x0, r.z1 - r.z0) * 0.32;
				expect(Math.hypot(m.x - cx, m.z - cz) - DEPOT_MAST.foot / Math.sqrt(3)).toBeGreaterThan(R);
				// Toward the back, away from the street.
				expect((m.x - cx) * d.out.x + (m.z - cz) * d.out.z).toBeLessThan(0);
				expect(m.y).toBe(top);
				expect(m.light.y).toBe(top + DEPOT_MAST.height);
				expect(m.head).toBeLessThan(m.light.y);
			}
		});
	}

	it('narrows to its head and turns a face to the street', () => {
		const d = depotsOf(withDepots(macrossCity(29)))[0]!;
		const m = depotMast(d, 4);
		const side = (ring: [number, number][]) =>
			Math.hypot(ring[1]![0] - ring[0]![0], ring[1]![1] - ring[0]![1]);
		expect(side(mastRing(m, 0))).toBeCloseTo(DEPOT_MAST.foot);
		expect(side(mastRing(m, 1))).toBeCloseTo(DEPOT_MAST.head);
		// The corner pointing back: the face across from it looks down the street.
		const [x, z] = mastRing(m, 0)[0]!;
		expect((x - m.x) * d.out.x + (z - m.z) * d.out.z).toBeLessThan(0);
	});

	it('goes with ?depotmast=off, the kill switch', () => {
		expect(pickDepotMast('')).toBe(true);
		expect(pickDepotMast('?depotmast=off')).toBe(false);
		expect(pickDepotMast('?depotmast=0')).toBe(false);
	});
});
