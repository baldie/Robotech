// What evacuation.test.ts and evacuation.sweep.test.ts share (#2713).
import { dressCity } from './dressing';
import { evacuate } from './evacuation';
import { itemSize } from './kits';
import { macrossCity } from './levels';

// One run per seed and power, shared by every test: the city is built once.
export const SEEDS = [5, 9, 29] as const;
export const runs = SEEDS.map((seed) => {
	const layout = macrossCity(seed);
	const full = evacuate(layout, { lowPower: false }, dressCity(layout, { lowPower: false }));
	const lite = evacuate(layout, { lowPower: true }, dressCity(layout, { lowPower: true }));
	return { seed, layout, full, lite };
});

export const box = (c: { item: string; x: number; z: number; yaw: number }) => ({
	x: c.x,
	z: c.z,
	yaw: c.yaw,
	hw: itemSize(c.item as never)[0] / 2,
	hd: itemSize(c.item as never)[2] / 2
});
