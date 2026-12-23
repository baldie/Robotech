// What levels.test.ts and levels.sweep.test.ts share (#2713).
import { cityLayout, type CityLayout, type Rect } from './layout';
import { macrossCity, type Ramp } from './levels';

/** Macross City built up over itself (#297), standard since David's call of 2026-12-09. */
export const SEEDS = Array.from({ length: 16 }, (_, i) => i);
export const cities = SEEDS.map((seed) => macrossCity(seed));
export const city = cities[7]!;
export const flat = cityLayout(7);

export const overlaps = (a: Rect, b: Rect, slack = 0) =>
	a.x0 < b.x1 - slack && b.x0 < a.x1 - slack && a.z0 < b.z1 - slack && b.z0 < a.z1 - slack;
export const crossings = (layout: CityLayout): Rect[] => {
	const along = layout.streets.filter((s) => s.axis === 'x');
	const across = layout.streets.filter((s) => s.axis === 'z');
	return along.flatMap((a) =>
		across.map((c) => ({
			x0: c.at - c.width / 2,
			x1: c.at + c.width / 2,
			z0: a.at - a.width / 2,
			z1: a.at + a.width / 2
		}))
	);
};

export const flatBridges = (seed: number) => cityLayout(seed).bridges.length;
export const opposite = (s: Ramp['wall']): Ramp['wall'] =>
	s === 'x0' ? 'x1' : s === 'x1' ? 'x0' : s === 'z0' ? 'z1' : 'z0';
export const touches = (r: Rect, t: Rect) =>
	r.x0 <= t.x1 + 0.01 && t.x0 <= r.x1 + 0.01 && r.z0 <= t.z1 + 0.01 && t.z0 <= r.z1 + 0.01;
