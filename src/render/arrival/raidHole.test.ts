import { describe, expect, it } from 'vitest';
import { CITY, cityLayout } from '../../core/city/layout';
import { wallBreach } from '../../core/arrival/wall';
import { pickHole } from '../../core/waves/raid';
import { LEAF_PROUD, leavesGeometry, SHUTTER_LIP, wallGeometry, woundRim } from './wall';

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

	it('turns the shutter’s outer edges back into the torn plating (#2776): no ray slips in behind', () => {
		const xs = leavesGeometry(30, 18, SHUTTER_LIP).positions.filter((_, i) => i % 3 === 0);
		// Under the plating's own face, over the space box's mouth.
		const back = LEAF_PROUD + Math.min(...xs);
		expect(back).toBeLessThan(0.3);
		expect(back).toBeGreaterThan(0.25);
	});
});
