// Smoke, dust and fire inside a hurt building (#1709).
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { macrossCity } from '../city/levels';
import { pickInsideSmoke, volumeOf } from '../city/ruin';
import { ceilingSpots } from '../city/wreck';
import { STOREY } from '../city/interior';
import {
	burningRooms,
	createInsideSmoke,
	firesNear,
	floorAt,
	INSIDE_SMOKE,
	insideSmokeCapacity
} from './insideSmoke';

const layout = macrossCity(5, { avenue: false, hull: false });
const id = layout.buildings.findIndex(
	(b) => !b.bunker && volumeOf(b) > 0 && b.parts[0]!.y1 - b.parts[0]!.y0 > 3 * STOREY
);
const part = layout.buildings[id]!.parts[0]!;
/** Feet on the second storey, in the middle of its first part. */
const feet = {
	x: (part.x0 + part.x1) / 2,
	y: floorAt(part.y0 + STOREY + 0.1).y,
	z: (part.z0 + part.z1) / 2
};

describe('burning rooms (#1709)', () => {
	it('burns the same rooms of a floor every run, on that floor, inside its part', () => {
		const a = burningRooms(layout, id, feet);
		expect(a).toEqual(burningRooms(layout, id, feet));
		const { area, least, most } = INSIDE_SMOKE.fires;
		const floor = (part.x1 - part.x0) * (part.z1 - part.z0);
		expect(a).toHaveLength(Math.min(most, Math.max(least, Math.round(floor / area))));
		for (const p of a) {
			expect(p.y).toBeCloseTo(floorAt(feet.y).y);
			expect(p.x).toBeGreaterThanOrEqual(part.x0);
			expect(p.x).toBeLessThanOrEqual(part.x1);
			expect(p.z).toBeGreaterThanOrEqual(part.z0);
			expect(p.z).toBeLessThanOrEqual(part.z1);
		}
	});

	it('burns other rooms on the next floor up', () => {
		const up = { ...feet, y: floorAt(feet.y + STOREY).y };
		const a = burningRooms(layout, id, feet);
		const b = burningRooms(layout, id, up);
		expect(b[0]!.y).toBeCloseTo(a[0]!.y + STOREY);
		expect(b.map((p) => p.x)).not.toEqual(a.map((p) => p.x));
	});

	it('has none outside the building', () => {
		expect(burningRooms(layout, id, { x: part.x0 - 50, y: feet.y, z: part.z0 - 50 })).toEqual([]);
	});

	it('draws the nearest few in reach, never one underfoot', () => {
		const rooms = [
			{ x: 0.5, y: 0, z: 0 },
			{ x: 3, y: 0, z: 0 },
			{ x: 5, y: 0, z: 0 },
			{ x: 7, y: 0, z: 0 },
			{ x: 9, y: 0, z: 0 },
			{ x: 40, y: 0, z: 0 }
		];
		const near = firesNear(rooms, { x: 0, y: 0, z: 0 });
		expect(near.map((p) => p.x)).toEqual([3, 5, 7].slice(0, INSIDE_SMOKE.fires.shown));
		expect(firesNear(burningRooms(layout, id, feet), feet).length).toBe(INSIDE_SMOKE.fires.shown);
	});
});

describe('the inside pool (#1709)', () => {
	const spots = () => ({
		smoke: ceilingSpots(layout, id, feet, seeded(1), INSIDE_SMOKE.around),
		dust: ceilingSpots(layout, id, feet, seeded(2), INSIDE_SMOKE.dustAround),
		fires: firesNear(burningRooms(layout, id, feet), feet)
	});

	it('lays smoke under the ceiling, above the pilot', () => {
		const s = spots();
		expect(s.smoke.length).toBe(INSIDE_SMOKE.around.spots);
		for (const p of s.smoke) expect(p.y).toBeGreaterThan(feet.y + 2);
	});

	it('smokes in the heavy stage without fire, and burns in the last leg', () => {
		const pool = createInsideSmoke({ lowPower: false, rnd: seeded(3) });
		pool.set(id, 'heavy', spots(), 0);
		for (let t = 0; t < 8; t += 1 / 60) pool.step(t, 1 / 60);
		// The emitters in order: smoke, thick smoke, dust, flames, the flames' smoke.
		const flames = () => pool.system.emitters[3]!.live;
		expect(pool.system.liveCount).toBeGreaterThan(0);
		expect(flames()).toBe(0);
		pool.set(id, 'lastLeg', spots(), 8);
		for (let t = 8; t < 12; t += 1 / 60) pool.step(t, 1 / 60);
		expect(flames()).toBeGreaterThan(0);
		expect(pool.system.liveCount).toBeLessThanOrEqual(pool.capacity);
	});

	it('starts full when the pilot walks in: no empty ceiling filling up', () => {
		const pool = createInsideSmoke({ lowPower: false, rnd: seeded(5) });
		pool.set(id, 'heavy', spots(), 30, true);
		expect(pool.system.emitters[0]!.live).toBeGreaterThan(INSIDE_SMOKE.smoke.desktop / 2);
		expect(pool.system.emitters[3]!.live).toBe(0);
		// The stage come on round them: it builds up.
		const later = createInsideSmoke({ lowPower: false, rnd: seeded(5) });
		later.set(id, 'heavy', spots(), 30);
		expect(later.system.liveCount).toBe(0);
	});

	it('stops when told, its puffs finishing, and not on another building', () => {
		const pool = createInsideSmoke({ lowPower: true, rnd: seeded(4) });
		pool.set(id, 'heavy', spots(), 0);
		pool.set(id + 1, null, spots(), 0);
		expect(pool.building).toBe(id);
		pool.set(id, null, spots(), 0);
		expect(pool.building).toBe(-1);
		for (let t = 0; t < 20; t += 1 / 60) pool.step(t, 1 / 60);
		expect(pool.busy).toBe(false);
	});

	it('is smaller on low power', () => {
		expect(insideSmokeCapacity(true)).toBeLessThan(insideSmokeCapacity(false));
	});
});

describe('?insidesmoke (#1709)', () => {
	it('is on by default, off with its own word or the stages’', () => {
		expect(pickInsideSmoke('')).toBe(true);
		expect(pickInsideSmoke('?insidesmoke=off')).toBe(false);
		expect(pickInsideSmoke('?ruinstages=off')).toBe(false);
	});
});
