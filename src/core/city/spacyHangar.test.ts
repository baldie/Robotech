import { describe, expect, it } from 'vitest';
import type { Box } from '../collision/proxy';
import { cityWorld } from '../world/city';
import type { CityLayout } from './layout';
import { cityLayout } from './simCity';
import { pickSpacyHangar, spacyFloor, spacyHangarsOf, type SpacyHangar } from './spacyHangar';
import { groundSlabs, streetPlateOf } from './ground';
import { tunnelPlan } from './tunnel';

const overlaps = (a: { x0: number; x1: number; z0: number; z1: number }, b: typeof a, pad = 0) =>
	a.x0 - pad < b.x1 && b.x0 - pad < a.x1 && a.z0 - pad < b.z1 && b.z0 - pad < a.z1;

/** Whether an upright box holds the point. */
const holds = (b: Box, x: number, y: number, z: number) =>
	Math.abs(x - b.center.x) < b.half.x &&
	Math.abs(y - b.center.y) < b.half.y &&
	Math.abs(z - b.center.z) < b.half.z;

/** A city's layout, made once for every test here (#2713). */
const layouts = new Map<string, CityLayout>();
function layoutOf(search: string, seed: number): CityLayout {
	const key = `${search}#${seed}`;
	const l = layouts.get(key) ?? cityLayout(search, seed);
	layouts.set(key, l);
	return l;
}

// A sample of seeds (#472).
describe('the U.N. Spacy hangar (#1258)', () => {
	it('is on, `?unhangar=off` the city laid out as before', () => {
		expect(pickSpacyHangar('')).toBe(true);
		expect(pickSpacyHangar('?unhangar=on')).toBe(true);
		expect(pickSpacyHangar('?unhangar=off')).toBe(false);
		expect(layoutOf('', 7).spacyHangars?.length).toBeGreaterThan(0);
		expect(layoutOf('?unhangar=off', 7).spacyHangars).toBeUndefined();
	});

	for (const seed of [1, 7, 42])
		it(`city ${seed}: one depot's apron takes the lift, clear of its blockhouse and room, the hall clear of the tunnel`, () => {
			const layout = layoutOf('?unhangar=on', seed);
			const h = layout.spacyHangars?.[0] as SpacyHangar;
			expect(h).toBeTruthy();
			const b = layout.buildings[h.building]!;
			const bunker = b.bunker!;
			expect(bunker).toBeTruthy();
			const p = h.pad;
			const f = bunker.foot;
			expect(p.x0 >= f.x0 && p.x1 <= f.x1 && p.z0 >= f.z0 && p.z1 <= f.z1).toBe(true);
			expect(overlaps(p, bunker.house)).toBe(false);
			expect(overlaps(p, bunker.room)).toBe(false);
			// The shaft opens into the hall, under the bunker's room.
			expect(p.x0 >= h.hall.x0 && p.x1 <= h.hall.x1 && p.z0 >= h.hall.z0 && p.z1 <= h.hall.z1).toBe(
				true
			);
			expect(h.ceiling).toBeLessThan(bunker.deep - 1);
			if (layout.tunnel) expect(overlaps(h.hall, tunnelPlan(layout.tunnel))).toBe(false);
			expect(h.lights).toHaveLength(4);
			expect(h.destroids).toHaveLength(3);
			expect(spacyHangarsOf(layout)[0]).toEqual(h);
		});

	it("digs the hall and the shaft out of the hold's floor, the deck closing the shaft's head", () => {
		const layout = layoutOf('?unhangar=on', 7);
		const h = layout.spacyHangars![0]!;
		const world = cityWorld(layout);
		const solidAt = (x: number, y: number, z: number) =>
			world.boxes.some((e) => holds(e.box, x, y, z));
		const mid = { x: (h.hall.x0 + h.hall.x1) / 2, z: (h.hall.z0 + h.hall.z1) / 2 };
		// Air over the lift's foot and down the shaft; slab under the hall's floor and over its ceiling.
		expect(solidAt(h.at.x, h.floor + 5, h.at.z)).toBe(false);
		expect(solidAt(h.at.x, h.ground - 3, h.at.z)).toBe(false);
		expect(solidAt(h.at.x, h.ground - 0.1, h.at.z)).toBe(true);
		expect(solidAt(mid.x, h.floor - 1, mid.z)).toBe(true);
		// Beside the shaft, over the hall, the street's slab is still there.
		expect(solidAt(h.hall.x0 + 2, h.ceiling + 1, h.hall.z0 + 2)).toBe(true);
		// The bounds take a machine in the hall.
		const { bounds } = world;
		expect(bounds).toBeTruthy();
		// What stands in the hall is solid.
		const d = h.destroids[0]!;
		expect(solidAt(d.x, d.y + 10, d.z)).toBe(true);
	});

	it('stands a machine in the hall on its floor, and one on the street on the street', () => {
		const layout = layoutOf('?unhangar=on', 7);
		const h = layout.spacyHangars![0]!;
		const floor = spacyFloor(h, () => 0);
		expect(floor(h.at.x, h.at.z, h.floor + 6)).toBe(h.floor);
		expect(floor(h.at.x, h.at.z, h.ground + 6)).toBe(0);
		expect(floor(h.hall.x0 - 50, h.at.z, h.floor + 6)).toBe(0);
	});

	// #1479: the apron's paving and the street plate ran whole over the lift, so the open door
	// showed the floor, not the deck and the shaft under it.
	for (const seed of [1, 5, 7, 42])
		it(`city ${seed}: the street and the apron's paving are open over the shaft, and whole without the hangar`, () => {
			const layout = layoutOf('?unhangar=on', seed);
			const h = layout.spacyHangars?.[0] as SpacyHangar;
			const over = (r: { x0: number; x1: number; z0: number; z1: number }) =>
				overlaps(r, h.pad, -1e-6);
			expect(groundSlabs(layout).filter(over)).toEqual([]);
			expect(streetPlateOf(layout).filter(over)).toEqual([]);
			// Round it, the apron is paved up to the pad's edge.
			const lip = { ...h.pad, x0: h.pad.x0 - 0.5, x1: h.pad.x1 + 0.5 };
			expect(groundSlabs(layout).some((g) => overlaps(g, lip, -1e-6))).toBe(true);
			// Off, the same spot is paved and plated as before.
			const off = layoutOf('?unhangar=off', seed);
			expect(groundSlabs(off).some(over)).toBe(true);
			expect(streetPlateOf(off).some(over)).toBe(true);
		});
});
