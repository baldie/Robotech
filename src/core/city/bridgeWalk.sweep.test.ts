import { describe, expect, it } from 'vitest';
import { checkCrossing, checkDoors, checkRails, walkWorld } from './bridgeWalk.checks';
import { macrossCity } from './levels';
import { storeyOpenings } from './openings';

/**
 * Working doors onto the footbridges (#996), every bridge of eight cities
 * (the grid one and the hull's edge among them): bridgeWalk.test's sample,
 * exhaustive (#472).
 */
const CITIES = [
	...[1, 2, 3, 5, 7, 11, 31].map((seed) => ({
		name: `macrossCity(${seed})`,
		layout: macrossCity(seed)
	})),
	{ name: 'macrossCity(7) grid', layout: macrossCity(7, { avenue: false, hull: false }) }
];

describe.each(CITIES)('the footbridges’ doors of $name (#996)', ({ layout }) => {
	const world = walkWorld(layout);
	const all = layout.bridges.map((_, i) => i);

	it('opens both ends of every bridge', () => {
		expect(storeyOpenings(layout)).toHaveLength(layout.bridges.length * 2);
	});

	it('puts every door on its floor, reachable from the stair, nothing in front of it', () => {
		checkDoors(layout, (id) => world.interior(id), all);
	});

	it('walks the pilot across every bridge, between its rails', () => {
		for (const i of all) {
			checkCrossing(layout, world, i);
			checkRails(layout, world, i);
		}
	});
});
