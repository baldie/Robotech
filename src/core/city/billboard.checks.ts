// What billboard.test.ts and billboard.sweep.test.ts share (#2713).
import { cityLayout } from './layout';

export const SEEDS = Array.from({ length: 8 }, (_, i) => i * 7919 + 3);
// A city takes a while to lay out: each seed's once for the whole file.
export const cities = new Map<number, ReturnType<typeof cityLayout>>();
export const city = (seed: number) => {
	let layout = cities.get(seed);
	if (!layout) cities.set(seed, (layout = cityLayout(seed)));
	return layout;
};
