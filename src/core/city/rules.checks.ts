// What rules.test.ts and rules.sweep.test.ts share (#2713).
import { cityLayout, type CityLayout } from './layout';
import { macrossCity } from './levels';

/** Flat and built up, both as the Options toggle offers them (#297). */
export const cities: CityLayout[] = [1, 7, 42, 99, 555].flatMap((s) => [
	cityLayout(s),
	macrossCity(s)
]);
export const name = (c: CityLayout) => `city ${c.seed}${c.levels ? ' with levels' : ''}`;
export const open = () => false;
export const runs = [1, 2, 3, 4];

export const intersections = (c: CityLayout) => {
	const xs = c.streets.filter((s) => s.axis === 'z');
	const zs = c.streets.filter((s) => s.axis === 'x');
	return xs.flatMap((a) => zs.map((b) => ({ x: a.at, z: b.at })));
};
export const inLot = (c: CityLayout, x: number, z: number) =>
	c.buildings.some((b) => x > b.lot.x0 && x < b.lot.x1 && z > b.lot.z0 && z < b.lot.z1);

/** Rule 5's evenness, in metres: the farthest any intersection may be from a supply. */
export const SPREAD = { anyWithin: 500 };
