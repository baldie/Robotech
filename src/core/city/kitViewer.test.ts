import { describe, expect, it } from 'vitest';
import { kitLineup, pickKitViewer, VIEWER_GAP } from './kitViewer';
import { macrossCity } from './levels';
import { pickBiome } from './pick';

describe('the kit viewer (#436)', () => {
	it('opens for ?kit=<a kit>, in the city, and for nothing else', () => {
		expect(pickKitViewer('?kit=sd_macross')).toBe('sd_macross');
		expect(pickKitViewer('?kit=SD_Macross')).toBe('sd_macross');
		expect(pickKitViewer('?kit=nope')).toBeNull();
		expect(pickKitViewer('')).toBeNull();
		expect(pickBiome('?kit=sd_macross')).toBe('city');
		expect(pickBiome('')).toBe('space');
	});

	it('stands the items in a row on the street, facing the eye down the road', () => {
		const layout = macrossCity(3);
		const { placements, eye, target } = kitLineup(layout, 'sd_macross');
		expect(placements.map((p) => p.item)).toEqual([
			'sd_macross/regult',
			'sd_macross/glaug',
			'sd_macross/miriya',
			'sd_macross/battlesuit'
		]);
		for (const p of placements) {
			expect(p.y).toBe(0);
			expect(p.scale).toBe(1);
			// Front (+z) turned to -x, toward the eye.
			expect(Math.sin(p.yaw)).toBeCloseTo(-1);
			expect(eye.x).toBeLessThan(p.x);
		}
		// Side by side across the road, apart.
		for (let i = 1; i < placements.length; i++)
			expect(placements[i - 1]!.z - placements[i]!.z).toBeGreaterThan(VIEWER_GAP);
		expect(target.x).toBe(placements[0]!.x);
	});

	it("leaves a kit's stand-ins out of the row", () => {
		const items = kitLineup(macrossCity(3), 'trees').placements.map((p) => p.item);
		expect(items).toEqual(['trees/pine', 'trees/fir', 'trees/spruce', 'trees/sapling']);
	});
});
