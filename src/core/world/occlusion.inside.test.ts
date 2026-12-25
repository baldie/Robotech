// `inside` (#3084): a point in a building, which nothing outside it can see.
import { describe, expect, it } from 'vitest';
import type { Box } from '../collision/proxy';
import { LAYER } from './layers';
import { boxOccluders, inside } from './occlusion';

const box: Box = {
	center: { x: 0, y: 10, z: 0 },
	half: { x: 20, y: 10, z: 20 },
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	chamfer: 8
};

describe('inside (#3084)', () => {
	const o = boxOccluders([box]);
	it('in the building, not over it, on its roof or beside it', () => {
		expect(inside(o, { x: 0, y: 4, z: 0 }, 'lock')).toBe(true);
		expect(inside(o, { x: 0, y: 24, z: 0 }, 'lock')).toBe(false);
		expect(inside(o, { x: 0, y: 20, z: 0 }, 'lock')).toBe(false);
		expect(inside(o, { x: 30, y: 4, z: 0 }, 'lock')).toBe(false);
	});
	it('not in the air of its cut corner', () => {
		expect(inside(o, { x: 19, y: 4, z: 19 }, 'lock')).toBe(false);
		expect(inside(o, { x: 19, y: 4, z: 0 }, 'lock')).toBe(true);
	});
	it('not in what the use passes', () => {
		expect(inside(boxOccluders([box], LAYER.CAR), { x: 0, y: 4, z: 0 }, 'lock')).toBe(false);
	});
});
