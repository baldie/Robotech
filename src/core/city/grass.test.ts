import { describe, expect, it } from 'vitest';
import { groundSlabs } from './ground';
import { gardenRoof, grassAreas, grassSlab, overGrass } from './grass';
import { grassFaults } from './grass.checks';
import { cityLayout } from './layout';
import { groundSurface } from './surface';

// A sample of seeds; `grass.sweep.test.ts` runs many.
const SEEDS = [1, 5, 9];

describe('where the grass is (#1038)', () => {
	it.each(SEEDS)(
		'sounds like grass on every drawn patch and concrete off them, seed %i',
		(seed) => {
			expect(grassFaults(seed)).toEqual([]);
		}
	);

	it('is what build.ts draws green: every lawn and median slab, every garden roof', () => {
		const layout = cityLayout(5);
		const areas = grassAreas(layout);
		const slabs = groundSlabs(layout).filter(grassSlab);
		const roofs = layout.buildings.filter((b) => gardenRoof(b));
		expect(areas).toHaveLength(slabs.length + roofs.length);
		expect(areas.filter((a) => a.kind === 'roof')).toHaveLength(roofs.length);
		expect(grassAreas(layout)).toBe(areas);
	});

	it('is concrete in a gap of a median, where the old whole-street strip said grass', () => {
		// The cause of #1038: a median opens where the avenue crosses it and over the
		// tunnel's mouths, and the footsteps took it as one strip along the street.
		let gaps = 0;
		for (const seed of SEEDS) {
			const layout = cityLayout(seed);
			const areas = grassAreas(layout);
			for (const s of layout.streets.filter((m) => m.median > 0 && m.axis === 'x'))
				for (let x = s.from + 6; x <= s.to - 6; x += 2) {
					if (areas.some((a) => overGrass(a, x, s.at))) continue;
					gaps++;
					expect(groundSurface(layout, { x, y: 0.6, z: s.at })).toBe('concrete');
				}
		}
		expect(gaps).toBeGreaterThan(0);
	});

	it('takes a turned median by its own footprint, not its box', () => {
		const a = {
			kind: 'median' as const,
			x0: 0,
			x1: 10,
			z0: 0,
			z1: 10,
			y: 0.6,
			poly: [
				[0, 0],
				[2, 0],
				[10, 8],
				[10, 10]
			] as const
		};
		expect(overGrass(a, 5, 4)).toBe(true);
		expect(overGrass(a, 1, 9)).toBe(false);
		expect(overGrass(a, 9, 1)).toBe(false);
	});
});
