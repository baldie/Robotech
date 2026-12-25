// The Destroid cutscene's impact shot sees its shells land (#3076), over many cities.
import { describe, it } from 'vitest';
import { checkStands } from './stand.checks';

describe('the impact shot is clear of the buildings (#3076): many cities', () => {
	for (let seed = 1; seed <= 10; seed++) it(`city ${seed}`, () => checkStands(seed, 3, 4), 60_000);
});
