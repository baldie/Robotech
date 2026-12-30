// The Cyclone into a parked car (#3071) at every 10 cm across it: cycloneRam.test.ts is the sample.
import { describe, expect, it } from 'vitest';
import { left, missedAt, SPEEDS } from './cycloneRam.checks';

describe('the Cyclone into a parked car, every place across it (#3071)', () => {
	it.each(SPEEDS.flatMap((speed) => left.map((car) => [car.cls, speed, car] as const)))(
		'bumps and is slowed by every hit on a %s at %i m/s',
		(_, speed, car) => expect(missedAt(speed, 1, [car])).toEqual([]),
		60_000
	);
});
