// The Cyclone into a parked car (#3071) at every 10 cm across it: cycloneRam.test.ts is the sample.
import { describe, expect, it } from 'vitest';
import { missedAt, SPEEDS } from './cycloneRam.checks';

describe('the Cyclone into a parked car, every place across it (#3071)', () => {
	it.each(SPEEDS)(
		'bumps and is slowed by every hit at %i m/s',
		(speed) => expect(missedAt(speed, 1)).toEqual([]),
		60_000
	);
});
