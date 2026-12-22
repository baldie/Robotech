import { describe, expect, it } from 'vitest';
import { bridgeDoors } from './bridgeDoor';
import { checkCrossing, checkDoors, checkRails, walkWorld } from './bridgeWalk.checks';
import { macrossCity } from './levels';
import { storeyOpenings } from './openings';

/**
 * Working doors onto the footbridges (#996), a seeded sample: three bridges
 * of one city. bridgeWalk.sweep.test walks every bridge of several (#472).
 */
const layout = macrossCity(5);
const world = walkWorld(layout);
const SAMPLE = [0, Math.floor(layout.bridges.length / 2), layout.bridges.length - 1];

describe('the footbridges’ doors (#996)', () => {
	it('opens every end of every bridge: one opening for each door #866 drew', () => {
		expect(layout.bridges.length).toBeGreaterThan(5);
		expect(storeyOpenings(layout)).toHaveLength(layout.bridges.length * 2);
		expect(bridgeDoors(layout)).toHaveLength(layout.bridges.length * 2);
	});

	it('puts each door on its floor, reachable from the stair, nothing in front of it', () => {
		checkDoors(layout, (id) => world.interior(id), SAMPLE);
	});

	for (const i of SAMPLE) {
		it(`walks the pilot across bridge ${i}, door to door`, () => checkCrossing(layout, world, i));
		it(`keeps the pilot between bridge ${i}’s rails`, () => checkRails(layout, world, i));
	}

	it('keeps every bridge #866 laid with `landings` off, its ends onto no floor closed', () => {
		const all = macrossCity(5, { landings: false });
		expect(all.bridges.length).toBeGreaterThan(layout.bridges.length - 1);
		expect(storeyOpenings(all).length).toBeLessThanOrEqual(all.bridges.length * 2);
	});
});
