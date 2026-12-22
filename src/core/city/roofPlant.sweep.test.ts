import { describe, expect, it } from 'vitest';
import {
	expectEveryItem,
	expectInside,
	expectReplaced,
	expectUnbroken,
	itemsOf,
	PLANT_BUDGET,
	plantCity,
	shapesOf,
	worstPlant
} from './roofPlant.checks';

// The exhaustive case behind roofPlant.test.ts (#1215, #472): every piece of
// every seed's city inside its prop's box, every item and shape somewhere in
// the sweep, and the plant's net cost under the slice's budget at every eye of
// a grid, at street height and over the roofs, on both tiers. Not in ci:fast;
// `npm test`, `npm run ci` and CI's `ci` job run it.
describe('the rooftop plant on every city (#1215)', () => {
	const items = new Set<string>();
	const shapes = new Set<string>();
	for (let seed = 0; seed < 12; seed++)
		it(`seed ${seed}`, () => {
			const city = plantCity(seed);
			expectInside(city);
			expectUnbroken(city);
			expectReplaced(city);
			for (const i of itemsOf(city)) items.add(i);
			for (const s of shapesOf(city)) shapes.add(s);
			for (const lowPower of [false, true]) {
				const worst = worstPlant(city, lowPower);
				expect(
					worst.triangles,
					`${lowPower ? 'low power' : 'desktop'} at ${worst.at.join(', ')}`
				).toBeLessThan(PLANT_BUDGET);
			}
		}, 300_000);
	it('draws every item and every shape somewhere in the sweep', () => {
		expectEveryItem(items);
		for (const s of [
			'duct/up/turbine',
			'duct/up/grille',
			'duct/up/louvre',
			'duct/grille/turbine',
			'duct/grille/grille',
			'duct/grille/louvre',
			'pipe/cap',
			'pipe/down',
			'cabinets/transformer+cabinet',
			'cabinets/cabinet+transformer+cabinet',
			'cabinets/transformer+transformer',
			'vent/ventilator'
		])
			expect(shapes.has(s), s).toBe(true);
	});
});
