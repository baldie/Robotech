// What breakThrough.test.ts and breakThrough.sweep.test.ts share (#2713).
import type { Placement } from './dressing';
import type { Path } from '../mission/path';

export const at = (item: Placement['item'], x = 0, z = 0, yaw = 0, scale = 1): Placement => ({
	item,
	x,
	y: 0,
	z,
	yaw,
	scale,
	prop: -1
});

export function makePath(): Path {
	// A route straight up +z at 20 m, 1000 m long.
	return {
		samples: Array.from({ length: 11 }, (_, i) => ({ x: 0, y: 20, z: i * 100 })),
		lengths: Array.from({ length: 11 }, (_, i) => i * 100),
		knots: [0, 1000],
		total: 1000
	};
}
export const SEEDS = [5, 29];
