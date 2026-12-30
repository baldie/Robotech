// Every street door of the town, run at from the street (#3366). Its twin runs the other way.
import { expect, it } from 'vitest';
import { doors, PARTS, throughEvery } from './swingDoors.checks';

it.each(Array.from({ length: PARTS }, (_, part) => part))(
	'every swing door (#3366) gives way to somebody running at it from the street, and only as they reach it (part %i)',
	(part) => {
		expect(doors.length).toBeGreaterThan(10);
		expect(throughEvery(2.4, part)).toBe('');
	}
);
