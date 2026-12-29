// The brake slide (#3587) all over many towns: core/net/brakeSlide.test.ts is the sample.
import { expect, it } from 'vitest';
import { slideTown } from './brakeSlide.checks';

for (const seed of [1, 2, 3, 5, 7, 11])
	it(`goes into nothing wherever it is done in seed ${seed}`, () => {
		const { slid, hit } = slideTown(seed, 60);
		expect(slid).toBeGreaterThan(50);
		expect(hit, 'some of them run into things').toBeGreaterThan(3);
	}, 180_000);
