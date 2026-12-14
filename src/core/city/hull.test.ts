import { describe, expect, it } from 'vitest';
import { EXPERIMENTS, experimentSearch } from '../experiments';
import { HULL_EDGE, hullDepth, inBand, inHull, kerbAt, makeHull } from './hull';
import { straightFaults, hullFaults } from './hull.checks';
import { CITY, cityLayout } from './layout';
import { pickHullEdge } from './pick';

// A sample of seeds; `hull.sweep.test.ts` runs the same checks over many.
const SAMPLE = [1, 7];

describe('the hull at the city’s edges (#672)', () => {
	it.each(SAMPLE)('keeps seed %i sound, with the avenue and without', (seed) => {
		expect(hullFaults(seed)).toEqual([]);
		expect(hullFaults(seed, cityLayout(seed, { avenue: false }))).toEqual([]);
	});

	it('leaves the straight-walled city as it was with the switch off, and is the same every time', () => {
		expect(straightFaults(SAMPLE[0]!)).toEqual([]);
	});

	it('rounds a corner to a quarter circle: as deep as its radius at the end wall, flat past it', () => {
		const h = makeHull(1, { avenue: null, highway: null });
		const R = h.corners.south;
		expect(R).toBe(HULL_EDGE.corner);
		expect(hullDepth(h, 'south', CITY.x0)).toBeCloseTo(R, 6);
		expect(hullDepth(h, 'south', CITY.x0 + R)).toBeCloseTo(0, 6);
		// Halfway round: R(1 - sin 45°) in from both walls.
		const s = R * (1 - Math.SQRT1_2);
		expect(hullDepth(h, 'south', CITY.x0 + s)).toBeCloseTo(s, 6);
		expect(inHull(h, CITY.x0 + 5, CITY.z0 + 5)).toBe(true);
		expect(inHull(h, CITY.x0 + R, CITY.z0 + R)).toBe(false);
	});

	it('sets two or three bulges a wall, 60–120 m deep, and bends the road round each', () => {
		const h = makeHull(1, { avenue: null, highway: null });
		for (const wall of ['south', 'north'] as const)
			expect(h.bulges.filter((b) => b.wall === wall).length).toBeGreaterThanOrEqual(2);
		for (const b of h.bulges) {
			expect(b.depth).toBeGreaterThanOrEqual(HULL_EDGE.depth[0]);
			expect(b.depth).toBeLessThanOrEqual(HULL_EDGE.depth[1]);
			// The road's far kerb a road's width in from the plateau; the band takes it in.
			expect(kerbAt(h, b.wall, b.x)).toBeCloseTo(b.depth + HULL_EDGE.road, 6);
			const z = b.wall === 'south' ? CITY.z0 : CITY.z1;
			const inward = b.wall === 'south' ? 1 : -1;
			expect(inBand(h, b.x, z + inward * (b.depth + HULL_EDGE.road - 1))).toBe(true);
			expect(inBand(h, b.x, z + inward * (b.depth + HULL_EDGE.road + 1))).toBe(false);
		}
		expect(makeHull(1, { avenue: null, highway: null })).toEqual(h);
	});

	it('ships on, decided (#984): a kill word for the straight walls, no Options switch', () => {
		expect(pickHullEdge('')).toBe(true);
		expect(pickHullEdge('?hulledge=off')).toBe(false);
		expect(cityLayout(1, { hull: false }).hull ?? null).toBeNull();
		expect(EXPERIMENTS.some((e) => e.param === 'hulledge')).toBe(false);
		// A pick stored while it was a toggle is ignored: the rounded walls stay.
		const search = experimentSearch('', { hulledge: 'off' });
		expect(search).toBe('');
		expect(pickHullEdge(search)).toBe(true);
		// The link still turns them off.
		expect(pickHullEdge(experimentSearch('?hulledge=off', { hulledge: 'off' }))).toBe(false);
	});
});
