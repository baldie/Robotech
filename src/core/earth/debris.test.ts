// Where the Earth town's barricades lie (#3270), a few seeds; many in debris.sweep.test.
import { describe, expect, it } from 'vitest';
import { dressCity } from '../city/dressing';
import { barricadesOf, checkBarricades, town } from './debris.checks';

describe('barricades in the Earth town (#3270)', () => {
	it.each([1, 5, 42])('lie in the way, and can all be ridden round (seed %i)', (seed) => {
		checkBarricades(seed);
	});

	it('moves nothing else, and is gone with ?saddlegun=off', () => {
		const sim = town(5);
		const bare = town(5, '&saddlegun=off');
		expect(barricadesOf(sim).length).toBeGreaterThan(0);
		expect(barricadesOf(bare)).toEqual([]);
		expect(sim.dressing.filter((p) => !p.barricade)).toEqual(bare.dressing);
	});

	it('is the same on a phone: they are met, not only seen', () => {
		const { layout } = town(5);
		const pieces = (lowPower: boolean) =>
			dressCity(layout, { lowPower }).filter((p) => p.barricade);
		expect(pieces(false).length).toBeGreaterThan(0);
		expect(pieces(true)).toEqual(pieces(false));
	});
});
