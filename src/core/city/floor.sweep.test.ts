import { describe } from 'vitest';
import { floorCases, floorSample } from './floor.checks';

/** Every case of floor.test.ts's sample (#902, #472): many more points and modes, a few seeds. */
describe("the city's floor holds, every case (#902)", () => {
	for (const seed of [902, 7, 1138])
		floorSample(
			`drives the Veritech at the street: 60 cases from seed ${seed}`,
			floorCases(seed, 60)
		);
});
