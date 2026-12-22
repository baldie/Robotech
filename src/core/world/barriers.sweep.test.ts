import { describe, expect, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { createFootWorld } from '../onfoot/world';
import { checkBarriers, CITY_BARRIERS } from './barriers.checks';
import { cityWorld, footBoxes, groundBoxes } from './city';

/**
 * barriers.test's sample, exhaustive (#1089, #472): every rail out in the
 * city of seven cities (the tunnel's and the grid one among them), and in
 * each a spread of its roofs' parapets and rails (some 700 a city) and of its
 * stairs' rails (some 25,000), so the file stays near a minute.
 */
const CITIES = [
	...[1, 2, 3, 5, 7, 11].map((seed) => ({
		name: `macrossCity(${seed}) with its tunnel`,
		layout: macrossCity(seed, { tunnel: true })
	})),
	{ name: 'macrossCity(7) grid', layout: macrossCity(7, { avenue: false, hull: false }) }
];

describe.each(CITIES)('the barriers of $name (#1089)', ({ layout }) => {
	const world = cityWorld(layout);
	const foot = createFootWorld(layout, footBoxes(world), {
		ground: groundBoxes(world),
		offices: true
	});

	it('stops the body at every rail out in the city', () => {
		expect(checkBarriers(layout, foot, CITY_BARRIERS).bad).toEqual([]);
	});

	it('stops the body at a spread of its roofs’ edges', () => {
		expect(checkBarriers(layout, foot, ['roofParapet', 'roofRail'], { most: 120 }).bad).toEqual([]);
	});

	it('stops the body at a spread of its stairs’ rails', () => {
		const { bad, walked } = checkBarriers(layout, foot, ['stairRail'], { most: 60 });
		expect(bad).toEqual([]);
		expect(walked.stairRail).toBeGreaterThan(0);
	});
});
