import { describe, expect, it } from 'vitest';
import type { Run } from '../run';
import { near, isDesync, ownHash, ownOf, poseError } from './own';
import { flyer } from './predict.checks';

/** What a client and the server compare a player by (#2432, multiplayer spec section 4.7). */
const run = flyer(0);
const moved = (dx: number): Run => ({
	...run,
	craft: { ...run.craft, position: { ...run.craft.position, x: run.craft.position.x + dx } }
});

describe('the own record two sides compare (#2432)', () => {
	it('is the player and their Veritech, and nothing of the world', () => {
		const own = ownOf(run);
		expect(own.machine.craft).toEqual(run.craft);
		expect(own.player.gun).toEqual(run.gun);
		expect(own.player).not.toHaveProperty('waves');
	});

	it('hashes exactly: the last bit of one number shows, the order of its keys and a copy do not', () => {
		expect(ownHash(run)).toMatch(/^[0-9a-f]{8}:\d+$/);
		const bit = { ...run, craft: { ...run.craft, speed: run.craft.speed * (1 + Number.EPSILON) } };
		expect(bit.craft.speed).not.toBe(run.craft.speed);
		expect(ownHash(bit)).not.toBe(ownHash(run));
		const turned = Object.fromEntries(Object.entries(run).reverse()) as unknown as Run;
		expect(ownHash(turned)).toBe(ownHash(run));
		expect(ownHash(structuredClone(run))).toBe(ownHash(run));
	});

	it('does not hash the world', () => {
		expect(ownHash({ ...run, smashed: ['x'] } as unknown as Run)).toBe(ownHash(run));
		expect(ownHash(run)).not.toBe('');
	});

	it('leaves out where a round in flight’s foe stood: the page’s foes run behind (#2722)', () => {
		const shotAt = (x: number, dx = 0): Run => ({
			...run,
			gun: {
				waitMs: 0,
				fired: 1,
				rounds: [
					{
						leftMs: 100,
						onTarget: true,
						tag: 1,
						from: { x: 0, y: 10, z: 0 },
						direction: { x: dx, y: 0, z: 1 },
						target: { x, y: 10, z: 300 }
					}
				]
			}
		});
		expect(ownHash(shotAt(2))).toBe(ownHash(shotAt(0)));
		expect(near(ownOf(shotAt(2)), ownOf(shotAt(0)))).toBe(true);
		// Its own line still counts.
		expect(near(ownOf(shotAt(0, 0.1)), ownOf(shotAt(0)))).toBe(false);
	});

	it('is near within a tenth of a millimetre, and not past it', () => {
		expect(near(ownOf(run), ownOf(moved(0.00005)))).toBe(true);
		expect(near(ownOf(run), ownOf(moved(0.01)))).toBe(false);
		expect(near({ a: null }, {})).toBe(false);
		expect(near({ a: undefined }, {})).toBe(true);
		expect(near([1, 2], [1])).toBe(false);
		expect(near(Infinity, Infinity)).toBe(true);
	});

	it('measures the pose, and calls past a centimetre or a milliradian a desync', () => {
		expect(poseError(run, moved(0.02)).metres).toBeCloseTo(0.02, 9);
		const half = 0.004 / 2;
		const orientation = { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
		const turned = { ...run, craft: { ...run.craft, orientation } };
		const level = { ...run, craft: { ...run.craft, orientation: { x: 0, y: 0, z: 0, w: 1 } } };
		expect(poseError(level, turned).radians).toBeCloseTo(0.004, 6);
		expect(isDesync({ metres: 0.009, radians: 0.0009 })).toBe(false);
		expect(isDesync({ metres: 0.011, radians: 0 })).toBe(true);
		expect(isDesync({ metres: 0, radians: 0.0011 })).toBe(true);
	});
});
