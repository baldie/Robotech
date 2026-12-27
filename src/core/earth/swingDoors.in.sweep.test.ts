// Every street door of the town, run at from the street (#3366). Its twin runs the other way.
import { expect, it } from 'vitest';
import { doors, throughEvery } from './swingDoors.checks';

it('every swing door (#3366) gives way to somebody running at it from the street, and only as they reach it', () => {
	expect(doors.length).toBeGreaterThan(20);
	expect(throughEvery(2.4)).toBe('');
});
