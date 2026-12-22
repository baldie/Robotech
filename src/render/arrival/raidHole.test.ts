import { describe, expect, it } from 'vitest';
import { CITY, cityLayout } from '../../core/city/layout';
import { wallBreach } from '../../core/arrival/wall';
import { pickHole } from '../../core/waves/raid';
import { shutterFootGeometry, shutterGeometry, wallGeometry, woundRim } from './wall';

const doors = wallBreach(cityLayout(7));

describe('a raid’s hole, drawn (#834)', () => {
	it('tears on any wall it opens in, into the hold, never behind the wall', () => {
		for (let seed = 1; seed <= 12; seed++) {
			const hole = pickHole(CITY, doors, [], seed, 1);
			const g = wallGeometry(hole, { frame: false, seed: 8340 });
			expect(g.indices.length % 3).toBe(0);
			for (let i = 0; i < g.positions.length; i += 3) {
				const p = { x: g.positions[i]!, y: g.positions[i + 1]!, z: g.positions[i + 2]! };
				const into = (p.x - hole.hole.x) * hole.heading.x + (p.z - hole.hole.z) * hole.heading.z;
				expect(into).toBeGreaterThanOrEqual(-1e-9);
				expect(p.y).toBeLessThan(CITY.ceiling);
			}
		}
	});

	it('tears each hole its own way, and has no frame', () => {
		const hole = pickHole(CITY, doors, [], 1, 1);
		expect(woundRim(hole, 8340)).not.toEqual(woundRim(hole, 8357));
		const framed = wallGeometry(hole);
		const bare = wallGeometry(hole, { frame: false });
		expect(bare.positions.length).toBeLessThan(framed.positions.length);
	});

	it('slams a shutter as wide as the hole, from its top down a unit', () => {
		const g = shutterGeometry(30);
		const ys = g.positions.filter((_, i) => i % 3 === 1);
		const zs = g.positions.filter((_, i) => i % 3 === 2);
		expect(Math.max(...ys)).toBeCloseTo(0);
		expect(Math.min(...ys)).toBeCloseTo(-1);
		expect(Math.min(...zs)).toBeCloseTo(-30);
		expect(Math.max(...zs)).toBeCloseTo(30);
		expect(shutterFootGeometry(30).indices.length).toBeGreaterThan(0);
	});
});
