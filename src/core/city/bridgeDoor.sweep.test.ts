import { describe, expect, it } from 'vitest';
import { bridgeDoors } from './bridgeDoor';
import { macrossCity } from './levels';

/** The exhaustive case behind bridgeDoor.test.ts's one city (#472): every bridge, both ends, a door. */
describe('bridge doors across seeds (#866)', () => {
	it.each([1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 42])(
		'seed %i: a door at both ends of every bridge',
		(seed) => {
			const city = macrossCity(seed);
			const doors = bridgeDoors(city);
			const short = city.bridges
				.map((_, i) => i)
				.filter((i) => doors.filter((d) => d.bridge === i).length !== 2);
			expect(short).toEqual([]);
		}
	);
});
