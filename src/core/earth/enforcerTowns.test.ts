// The Enforcer gets about a town through no house, and never stuck (#3426): one town. ./enforcerTowns.sweep has more.
import { expect, it } from 'vitest';
import { prowls } from './enforcerTowns.checks';

it('walks in from the sand and about the town, into no house and never stuck (town 5)', () => {
	const { walked, fired, stuck, wrong } = prowls(5, 5);
	expect(wrong).toEqual([]);
	expect(walked).toBeGreaterThan(200);
	expect(fired).toBeGreaterThan(3);
	expect(stuck).toBeLessThan(6);
});
