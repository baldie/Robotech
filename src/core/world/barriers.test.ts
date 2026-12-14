import { describe, expect, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { createFootWorld } from '../onfoot/world';
import { barrierBoxes, cityRails, CITY_RAIL_KINDS } from './barriers';
import {
	BUILDING_BARRIERS,
	checkBarriers,
	CITY_BARRIERS,
	type BarrierKind
} from './barriers.checks';
import { cityWorld, footBoxes, groundBoxes, solidBoxes } from './city';
import { LAYER } from './layers';
import { LEGACY_MASKS, MASKS } from './occlusion';

/**
 * The barriers stop the pilot's body, not its centre (#1089), on a sample:
 * one city with the tunnel, a few of each kind of rail out in the city, and
 * one building of each roof edge and with an open well. Every barrier of
 * several cities is barriers.sweep.test.ts.
 */
const layout = macrossCity(7, { tunnel: true });
const world = cityWorld(layout);
const foot = createFootWorld(layout, footBoxes(world), {
	ground: groundBoxes(world),
	offices: true
});

/** The first buildings with a parapet round the roof, a rail round it, and an open well. */
function sampleBuildings(): number[] {
	const want = { parapet: -1, rail: -1, well: -1 };
	for (let id = 0; id < layout.buildings.length; id++) {
		const inside = foot.interior(id);
		if (inside.roof?.edge === 'parapet' && want.parapet < 0) want.parapet = id;
		if (inside.roof?.edge === 'rail' && want.rail < 0) want.rail = id;
		if (inside.wells.length && want.well < 0) want.well = id;
		if (want.parapet >= 0 && want.rail >= 0 && want.well >= 0) break;
	}
	return [...new Set(Object.values(want))].filter((id) => id >= 0);
}

describe('the barriers the pilot walks against (#1089)', () => {
	it('stops the body at every kind of rail out in the city, from every side, and slides along it', () => {
		const { bad, walked } = checkBarriers(layout, foot, CITY_BARRIERS, { most: 3 });
		expect(bad).toEqual([]);
		for (const kind of CITY_BARRIERS) expect(walked[kind], kind).toBeGreaterThan(0);
	});

	it('stops the body at a roof’s parapet and rail and at a stair’s rails', () => {
		const ids = sampleBuildings();
		const { bad, walked } = checkBarriers(layout, foot, BUILDING_BARRIERS, { most: 3, ids });
		expect(bad).toEqual([]);
		for (const kind of BUILDING_BARRIERS as BarrierKind[])
			expect(walked[kind], kind).toBeGreaterThan(0);
	});

	it('gives the pilot alone the rails: never the machines, fire or sight', () => {
		const rails = new Set(barrierBoxes(layout).map((e) => e.box));
		expect(rails.size).toBe(CITY_RAIL_KINDS.flatMap((k) => cityRails(layout, k)).length);
		for (const e of barrierBoxes(layout)) expect(e.layers).toBe(LAYER.FOOTWAY);
		const inWorld = world.boxes.filter((e) => e.layers === LAYER.FOOTWAY).length;
		expect(inWorld).toBeGreaterThanOrEqual(rails.size);
		const solid = new Set(
			solidBoxes(world).map((b) => `${b.center.x},${b.center.y},${b.center.z}`)
		);
		for (const b of rails)
			expect(solid.has(`${b.center.x},${b.center.y},${b.center.z}`)).toBe(false);
		for (const [use, mask] of [...Object.entries(MASKS), ...Object.entries(LEGACY_MASKS)])
			expect(mask.stop & LAYER.FOOTWAY, use).toBe(0);
	});
});
