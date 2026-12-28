// The Enforcer in a run of towns (#3426): through no house, never stuck, and never unwarned.
import { expect, it } from 'vitest';
import { prowls } from './enforcerTowns.checks';

it.each([1, 2, 3, 7, 9, 12, 21, 29, 42, 77])(
	'walks in from the sand and about the town, into no house and never stuck (town %i)',
	(seed) => {
		const { walked, fired, stuck, wrong } = prowls(seed, 8);
		expect(wrong).toEqual([]);
		expect(walked).toBeGreaterThan(300);
		expect(fired).toBeGreaterThan(8);
		expect(stuck).toBeLessThan(6);
	},
	60_000
);
