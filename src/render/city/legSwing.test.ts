// Which side a leg goes over the Cyclone from (#4086): the rider's own, and never through a wall.
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../../core/collision/proxy';
import { boardCar, CYCLONE_SIZE, cycloneAt } from '../../core/drive';
import { createPilot, PILOT } from '../../core/onfoot/pilot';
import { fromBike, mountSide, pickLegSwing, standsStill } from './legSwing';

const street = box({ x: 0, y: -1, z: 0 }, { x: 50, y: 1, z: 50 });
/** Walls close along its left (-1) or right (1), for a bike heading +z. */
const wall = (side: number) => box({ x: side * 0.7, y: 1, z: 0 }, { x: 0.1, y: 1, z: 3 });
const side = (x: number, z: number, walls: readonly Box[] = [], heading = 0) => {
	const drive = boardCar({ car: cycloneAt(0, { x: 0, y: 0, z: 0 }, heading), runs: true }, []);
	const world = { near: () => [street, ...walls] };
	return mountSide({ x, z }, drive, CYCLONE_SIZE, world, PILOT);
};

describe('getting on the Cyclone (#4086)', () => {
	it('is from the side they stand on, whichever way it points', () => {
		expect([side(-1, 0), side(1, 0.4)]).toEqual([-1, 1]);
		expect([side(-1, 0, [], Math.PI), side(1, 0, [], Math.PI)]).toEqual([1, -1]);
		expect(fromBike({ x: 0, z: 2 }, { x: 0, z: 1, heading: Math.PI / 2 }).right).toBeCloseTo(-1);
	});

	it('keeps off a wall beside it: the other side from an end, and no swing where none has room', () => {
		expect([side(0.1, -1.8), side(0.1, -1.8, [wall(1)])]).toEqual([1, -1]);
		expect(side(-1, 0, [wall(1)])).toBe(-1);
		expect(side(1, 0, [wall(1)])).toBeNull();
		expect(side(0.1, -1.8, [wall(1), wall(-1)])).toBeNull();
	});

	it('is not for a rider sliding off it at speed (#4042)', () => {
		const stood = createPilot({ x: 0, y: 0, z: 0 }, 0);
		expect([standsStill(stood), standsStill({ ...stood, slide: true })]).toEqual([true, false]);
	});

	it('is off unless switched on', () => {
		expect([pickLegSwing(''), pickLegSwing('?legswing=on')]).toEqual([false, true]);
	});
});
