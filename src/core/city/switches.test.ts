/**
 * The city's switches travel with its layout (#1980, multiplayer 4a item 2):
 * the glass ends (#933, `?glassfix=off`) and the TVs (#1059, `?tvs=off`) are
 * read where a city is planned, never from module state, so building a second
 * city in the same process changes nothing in the first.
 */
import { describe, expect, it } from 'vitest';
import { cityLayout } from './simCity';
import { SEED, planned, tvsIn, sample } from './switches.checks';

describe("a city's switches are its own (#1980)", () => {
	it('lays out a ?glassfix=off city with its glass open, on every part', () => {
		const open = cityLayout('?glassfix=off', SEED);
		expect(open.openEnds).toBe(true);
		expect(open.buildings.every((b) => b.parts.every((p) => p.openEnds))).toBe(true);
		expect(cityLayout('', SEED).openEnds).toBeUndefined();
	});

	it('still plans the second city with no TVs', () => {
		const off = sample('?tvs=off', SEED);
		expect(off.map(planned).reduce((n, f) => n + tvsIn(f), 0)).toBe(0);
	});
});
