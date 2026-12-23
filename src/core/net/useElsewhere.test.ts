/**
 * The Battloid's grapple is on for everyone (#2476), and the Use does what it
 * did wherever no foe or car is in reach: getting out and in, a store's door,
 * a depot's rack and its store. Each press is played on the city's own rules
 * (core/net/cityRules, a room's and a single player's alike) as they ship, and
 * again with `?grapple=off`: the same offers and the same run, step for step.
 */
import { describe, expect, it } from 'vitest';
import { storeNow } from '../run';
import { both } from './useElsewhere.checks';

describe('the Use with the grapple on, no foe or car in reach (#2476)', () => {
	it('gets the pilot out of the Battloid, and back in', () => {
		const { offers, runs } = both('backtohull', () => [], [2, 40], 60);
		expect(offers[0]).toBe('out');
		expect(runs[10]!.foot).not.toBeNull();
		expect(offers[39]).toBe('in');
		expect(runs.at(-1)!.foot).toBeNull();
	});

	it('takes a depot’s toolkit from its rack', () => {
		const { offers, runs } = both(
			'chase',
			() => [{ kind: 'repair', pose: 'rack', out: null }],
			[2],
			10
		);
		expect(offers[0]).toBe('kit');
		expect(runs.at(-1)!.repair?.toolkit).toBe(true);
	});

	it('leaves a depot’s store open to the pilot at its console', () => {
		const { rules, runs } = both(
			'chase',
			(r) => {
				const { at } = r.consoles![0]!;
				return [
					{ kind: 'pilot', at, yaw: 0 },
					{ kind: 'store', left: 30, dolls: 12 }
				];
			},
			[2],
			10
		);
		expect(storeNow(runs[0]!, rules)).not.toBeNull();
		expect(storeNow(runs.at(-1)!, rules)).not.toBeNull();
	});
});
