import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { cityWorld, landBoxes } from '../world/city';
import { macrossCity } from '../city/levels';
import { floorBelow, floorIndex } from './floor';
import { box } from './proxy';

describe('the floor under a point (#1039)', () => {
	it('is the highest top at or under it, none from inside a box, -Infinity off everything', () => {
		const boxes = [
			box({ x: 0, y: -0.5, z: 0 }, { x: 10, y: 0.5, z: 10 }),
			box({ x: 0, y: 0.5, z: 0 }, { x: 1, y: 0.5, z: 1 })
		];
		expect(floorBelow(boxes, 0, 2, 0)).toBe(1);
		expect(floorBelow(boxes, 0, 0.5, 0)).toBe(0);
		expect(floorBelow(boxes, 5, 2, 5)).toBe(0);
		expect(floorBelow(boxes, 50, 2, 5)).toBe(-Infinity);
	});

	it('reads the same through its grid as over every box, over a city', () => {
		const boxes = landBoxes(cityWorld(macrossCity(2, { tunnel: true })));
		const index = floorIndex(boxes);
		const r = seeded(1039);
		for (let n = 0; n < 400; n++) {
			const x = (r() - 0.5) * 2400,
				z = (r() - 0.5) * 1200,
				y = r() * 40 - 20;
			expect(index.below(x, y, z)).toBe(floorBelow(boxes, x, y, z));
		}
	});

	it('reads a long thin box only from the cells it covers, a wide slab from everywhere (#4268)', () => {
		const at = { x: 0, y: 0, z: 0 };
		/** How often a query far from `half`'s box reads it. */
		const readsFromAfar = (half: { x: number; y: number; z: number }, x: number, z: number) => {
			const b = box(at, half);
			let reads = 0;
			const watched = new Proxy(b, {
				get: (t, k, self) => (k === 'center' && reads++, Reflect.get(t, k, self))
			});
			const index = floorIndex([watched]);
			reads = 0;
			expect(index.below(x, 5, z)).toBe(floorBelow([b], x, 5, z));
			return reads;
		};
		// A city's kerb, and the same kerb over the point.
		expect(readsFromAfar({ x: 665, y: 0.5, z: 1 }, 0, 100)).toBe(0);
		expect(readsFromAfar({ x: 665, y: 0.5, z: 1 }, 600, 0.5)).toBeGreaterThan(0);
		// The hold's slab: too many cells to list it in.
		expect(readsFromAfar({ x: 900, y: 0.5, z: 900 }, 0, 5000)).toBeGreaterThan(0);
	});
});
