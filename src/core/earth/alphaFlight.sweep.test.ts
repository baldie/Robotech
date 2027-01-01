// The Alpha Fighter's whole trip (#4473) in ten towns: net/alphaFlight.test.ts takes it in one.
import { expect, it } from 'vitest';
import { checkTrip } from './alphaFlight.checks';

it('flies out of its hangar and home again in ten towns', () => {
	expect(Array.from({ length: 10 }, (_, k) => k + 1).flatMap(checkTrip)).toEqual([]);
}, 300_000);
