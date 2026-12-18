/**
 * The city's switches travel with its layout (#1980, multiplayer 4a item 2):
 * the glass ends (#933, `?glassfix=off`) and the TVs (#1059, `?tvs=off`) are
 * read where a city is planned, never from module state, so building a second
 * city in the same process changes nothing in the first.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { interiorFor, type Interior } from './interior';
import { planOfficeFloor } from './office';
import { cityLayout, citySim } from './simCity';
import { TV_ITEM } from './tvs';

const SEED = 7;

/** Every placement on every floor of `ids`, planned afresh (the plans are cached per inside). */
function planned(inside: Interior) {
	return inside.floors.map((_, k) => planOfficeFloor(inside, k).placements);
}

const tvsIn = (floors: ReturnType<typeof planned>) =>
	floors.flat().filter((p) => p.item === TV_ITEM).length;

/** The first few buildings of the city with floors to plan. */
function sample(search: string, seed: number, n = 6): Interior[] {
	const layout = cityLayout(search, seed);
	const out: Interior[] = [];
	for (let id = 0; id < layout.buildings.length && out.length < n; id++) {
		const inside = interiorFor(layout, id);
		if (inside.floors.length > 1) out.push(inside);
	}
	return out;
}

describe("a city's switches are its own (#1980)", () => {
	it('building a second city with ?tvs=off and ?glassfix=off changes nothing in the first', () => {
		const first = sample('', SEED);
		const floors = first.map(planned);
		expect(floors.reduce((n, f) => n + tvsIn(f), 0)).toBeGreaterThan(0);
		// The second city, as a host process with two worlds would build it.
		citySim('?tvs=off&glassfix=off', SEED + 1, { lowPower: true, graze: defaultGrazeTuning });
		// The first city's insides planned again, from scratch: the same panes and the same floors.
		const again = sample('', SEED);
		expect(JSON.stringify(again)).toBe(JSON.stringify(first));
		expect(again.map(planned)).toEqual(floors);
	});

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
