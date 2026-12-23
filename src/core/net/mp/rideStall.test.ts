// A passenger's ride through a stalled connection (#2675): the longer stall here,
// the shorter and the driver getting out meanwhile in rideStall.sweep.test.ts.
import { describe } from 'vitest';
import { stallChecks } from './rideStall.checks';

describe('a passenger through a stall (#2675)', () => {
	stallChecks([2000]);
});
