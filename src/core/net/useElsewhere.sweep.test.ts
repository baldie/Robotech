// The slower cases of useElsewhere.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { both } from './useElsewhere.checks';

describe('the Use with the grapple on, no foe or car in reach (#2476)', () => {
	it('reaches in through a store’s door for the disc', () => {
		const { offers, runs } = both('reach', () => [], [60], 240);
		expect(offers[60]).toBe('reach');
		expect(runs[70]!.mode?.reach).toBeDefined();
		expect(runs.at(-1)!.cassette?.phase).toBe('carried');
		expect(runs.at(-1)!.foot).toBeNull();
	});
});
