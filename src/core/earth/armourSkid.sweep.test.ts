// Skidding into armour (#3372) all over many towns: core/net/skid.test.ts is the sample.
import { expect, it } from 'vitest';
import { checkTown } from './armourSkid.checks';

for (const seed of [1, 2, 3, 5, 7, 11])
	it(`ends well wherever it is done in seed ${seed}`, () => {
		expect(checkTown(seed, 60), 'some of them run into things').toBeGreaterThan(5);
	}, 180_000);
