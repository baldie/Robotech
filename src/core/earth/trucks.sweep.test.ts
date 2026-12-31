import { describe, it } from 'vitest';
import { checkTrucks, CROWDED } from './trucks.checks';

describe('the Earth town’s trucks, many seeds (#2903)', () => {
	it.each([0, 1, 2, 3])(
		'stand clear, spread out and in reach (part %i)',
		(part) => {
			for (let seed = 100 + part; seed < 140; seed += 4) checkTrucks(seed);
		},
		60_000
	);

	it.each(CROWDED)(
		'stand so too where the main street is crowded near the start: seed %i (#4215)',
		(seed) => checkTrucks(seed),
		60_000
	);
});
