import { describe, expect, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { deckSpots, landings, salvos, spotsAt, takeOffs } from './bossOverhead.checks';
import { rulesFor } from './unstick.checks';

/**
 * The boss lands on and takes off from the street without the contact step
 * throwing her out of what stands over it (#3104). Every deck of four cities
 * is bossOverhead.sweep.test.ts.
 */
const SEED = 11;
const rules = rulesFor(SEED);
const some = deckSpots(rules, 10);
const highway = spotsAt(
	macrossCity(SEED).highway!.spans.filter((_, k) => k % 8 === 0),
	rules
);

describe('the boss under and over the city’s decks (#3104)', () => {
	it('takes off from under the elevated highway without a jump', () => {
		const out = takeOffs(highway, rules);
		expect(out.tried).toBeGreaterThan(2);
		expect(out.jumped).toEqual([]);
		expect(out.stayed).toEqual([]);
	});

	it('does not come down through the elevated highway', () => {
		const out = landings(highway, rules);
		expect(out.jumped).toEqual([]);
		expect(out.landed).toBe(0);
	});

	it('nor by the bridges and the tram’s stations, and still lands and takes off there', () => {
		const up = takeOffs(some, rules);
		expect(up.tried).toBeGreaterThan(10);
		expect(up.jumped).toEqual([]);
		expect(up.stayed).toEqual([]);
		const down = landings(some, rules);
		expect(down.jumped).toEqual([]);
		expect(down.landed).toBeGreaterThan(0);
	});

	it('backs away firing from under a deck without a jump', () => {
		const out = salvos([...highway, ...some], rules);
		expect(out.jumped).toEqual([]);
		expect(out.stayed).toEqual([]);
	});
});
