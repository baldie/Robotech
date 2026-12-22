import { describe, expect, it } from 'vitest';
import { carveBoxes, pickDepotKind, rectBox } from '../city/bunker';
import { macrossCity } from '../city/levels';
import { bunkerCity, checkBunkers, checkTooBig } from './bunker.checks';
import { depotsOf, withDepots } from './depots';

// A sample of seeds (#472): every depot of each. bunker.sweep.test runs every seed.
describe('the depots as bunkers (#1074)', () => {
	for (const seed of [0, 7, 29])
		it(`city ${seed}: each depot has an entrance, a rack inside, and the walk between`, () => {
			checkBunkers(bunkerCity(seed));
		});

	it('lets no machine or foe in', () => {
		checkTooBig();
	});

	it('?depot=shed brings back the sheds; anything else is the bunkers', () => {
		expect(pickDepotKind('')).toBe('bunker');
		expect(pickDepotKind('?depot=shed')).toBe('shed');
		expect(pickDepotKind('?depot=bunker')).toBe('bunker');
		const sheds = depotsOf(withDepots(macrossCity(7), undefined, undefined, 'shed'));
		expect(sheds.length).toBeGreaterThan(0);
		expect(sheds.every((d) => d.bunker === null)).toBe(true);
	});
});

describe('carveBoxes (#1074)', () => {
	it('takes a hole out of a box, the pieces round it filling the rest and nothing more', () => {
		const slab = rectBox({ x0: 0, x1: 10, z0: 0, z1: 10 }, -5, 0);
		const pieces = carveBoxes([slab], [{ x0: 2, x1: 4, z0: 3, z1: 8, y0: -3, y1: 0 }]);
		const volume = (b: (typeof pieces)[number]) => 8 * b.half.x * b.half.y * b.half.z;
		expect(pieces.reduce((s, b) => s + volume(b), 0)).toBeCloseTo(500 - 2 * 5 * 3, 6);
		// Untouched boxes come back as they were.
		const far = rectBox({ x0: 20, x1: 30, z0: 0, z1: 10 }, -5, 0);
		expect(carveBoxes([far], [{ x0: 2, x1: 4, z0: 3, z1: 8, y0: -3, y1: 0 }])[0]).toBe(far);
	});
});
