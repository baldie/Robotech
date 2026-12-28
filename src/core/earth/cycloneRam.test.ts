// The Cyclone into a car left in the Earth town (#3071), through `stepRun`:
// however fast, and wherever across the car it hits, it bumps and is slowed.
// A sample of the places across it; every one is `cycloneRam.sweep.test.ts`'s.
import { describe, expect, it } from 'vitest';
import { left, missedAt, mounted, SPEEDS } from './cycloneRam.checks';

describe('the Cyclone into a parked car (#3071)', () => {
	it('has a car to ram', () => {
		expect(mounted.drive?.cls).toBe('cyclone');
		expect(left.length).toBeGreaterThan(0);
	});

	it.each(SPEEDS)('bumps and is slowed by hits across its width at %i m/s', (speed) =>
		expect(missedAt(speed, 13)).toEqual([])
	);
});
