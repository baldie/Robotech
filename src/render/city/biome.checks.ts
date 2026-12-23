// One city 3 for every test of a file that loads it (#472), shared by
// biome.test.ts and biome.sweep.test.ts.
import { expect } from 'vitest';

type Levels = typeof import('../../core/city/levels');

/** `core/city/levels` with each city made once, and `freshMacrossCity` to make one again: for `vi.mock`. */
export function madeOnce(real: Levels) {
	const made = new Map<number, ReturnType<Levels['macrossCity']>>();
	return {
		...real,
		macrossCity: (seed: number) => {
			if (!made.has(seed)) made.set(seed, real.macrossCity(seed));
			return made.get(seed)!;
		},
		freshMacrossCity: real.macrossCity
	};
}

/** Nothing the file's loads did changed the city 3 they share. */
export async function layoutUntouched() {
	const levels = (await import('../../core/city/levels')) as unknown as ReturnType<typeof madeOnce>;
	expect(levels.macrossCity(3)).toEqual(levels.freshMacrossCity(3));
}
