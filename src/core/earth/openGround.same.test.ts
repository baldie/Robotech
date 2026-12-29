// The ways round a town are the plain search's to the last bit (#3414), however they are
// worked out: nothing an Invid does may hang on how quick the search is, or on what it was
// asked before. These passed before it was made quicker too.
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { localeOf } from '../world/locale';
import { grown, OPEN_GROUND, openFloor, openGround, type Floor, type Spot } from './openGround';
import { plainFloor } from './openGround.checks';
import { townOf } from './scout.checks';

const floorOf = (seed: number, fallen: readonly number[] = []): Floor => {
	const { sim } = townOf(seed);
	const { standing, height } = openGround(sim.layout, sim.world.boxes, fallen);
	return {
		bounds: grown(localeOf(sim.layout).ground, -OPEN_GROUND.edge),
		body: OPEN_GROUND.body,
		standing,
		height
	};
};
/** Anywhere in the town, inside a house as soon as not. */
const spotsOf = (seed: number, many: number): Spot[] => {
	const rnd = seeded(seed);
	return Array.from({ length: many }, () => ({ x: (rnd() - 0.5) * 420, z: (rnd() - 0.5) * 300 }));
};

describe('the ways round a town, worked out quickly (#3414)', () => {
	it.each([
		[5, []],
		[42, []],
		[5, [0, 3, 8]]
	] as const)('are the plain search’s (seed %i, down: %j)', (seed, fallen) => {
		const floor = floorOf(seed, fallen);
		const [quick, plain] = [openFloor(floor), plainFloor(floor)];
		const spots = spotsOf(seed, 90);
		// Corner to corner too: on the very edge of what stands.
		const reach = OPEN_GROUND.body + OPEN_GROUND.clear;
		for (const r of floor.standing.slice(0, 20)) spots.push({ x: r.x0 - reach, z: r.z1 + reach });
		let bent = 0;
		spots.forEach((a, k) => {
			const b = spots[(k * 7 + 3) % spots.length]!;
			const way = quick.way(a, b);
			if (way.length > 2) bent++;
			expect(way, `${k}`).toEqual(plain.way(a, b));
			// Asked again, and the other way about, once it has been that way before.
			expect(quick.way(a, b), `${k} again`).toEqual(way);
			expect(quick.way(b, a), `${k} back`).toEqual(plain.way(b, a));
			expect(quick.straight(a, b), `${k} straight`).toBe(plain.straight(a, b));
			expect(quick.free(a), `${k} free`).toEqual(plain.free(a));
			const held = { from: b, most: 3 };
			expect(quick.out(a), `${k} out`).toEqual(plain.out(a));
			expect(quick.out(a, held), `${k} out, held`).toEqual(plain.out(a, held));
		});
		expect(bent).toBeGreaterThan(20);
	});
});
