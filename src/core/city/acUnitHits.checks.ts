// Air conditioners taking fire (#1124): the checks behind acUnitHits.test.ts
// (a seeded sample) and acUnitHits.sweep.test.ts (every seed of the sweep).
// On one unit of every kind of building that holds them: a round aimed at it
// stops on its face, and the hole it would have laid on the wall behind is
// not laid; after AC_HITS.rounds it lets go through the wound's own fall,
// once; a missile close by is enough at once; and nothing solid stands where
// it hangs, so the pilot and the foes still pass it.
import { expect } from 'vitest';
import { pushOut } from '../collision/proxy';
import { scorchSurfaces } from '../exhaust/scorch';
import { createHolePool, layHole } from '../gun/holes';
import type { Vec3 } from '../math';
import { AC_HITS, AcUnitHits, middleOf } from './acUnitHits';
import { AC_UNITS, AcUnits, type AcUnit } from './acUnits';
import { kindOf, type AcCity } from './acUnits.checks';
import { cityProxies } from './biome';
import { itemSize } from './kits';

const [W, H, D] = itemSize(AC_UNITS.item);
const concrete = () => 'concrete' as const;

/** One unit of every kind of building in the city's list. */
export function oneOfEachKind(city: AcCity): AcUnit[] {
	const seen = new Map<string, AcUnit>();
	for (const u of city.desktop)
		if (!seen.has(kindOf(city.layout, u))) seen.set(kindOf(city.layout, u), u);
	return [...seen.values()];
}

/** A muzzle `out` metres out from the unit's face and `up` over it, and the wall point behind its middle. */
function aim(u: AcUnit, out = 1, up = 0.25): { from: Vec3; wall: Vec3 } {
	const c = middleOf(u);
	const back = AC_UNITS.off + D / 2;
	return {
		from: { x: c.x + u.out[0] * out, y: c.y + up, z: c.z + u.out[1] * out },
		wall: { x: c.x - u.out[0] * back, y: c.y, z: c.z - u.out[1] * back }
	};
}

/** Every check, on `units` (one of each kind, or a sample). */
export function expectTakesFire(city: AcCity, units: readonly AcUnit[]): void {
	const { layout } = city;
	// No two units share space (a stepped block's parts share a wall plane), so a round finds one.
	for (const u of units)
		for (const v of city.desktop)
			if (v !== u && v.building === u.building) {
				const a = middleOf(u),
					b = middleOf(v);
				const along = Math.abs((b.x - a.x) * u.out[1] - (b.z - a.z) * u.out[0]);
				const apart =
					Math.abs(b.y - a.y) >= H || along >= W || u.out[0] !== v.out[0] || u.out[1] !== v.out[1];
				expect(apart, `${kindOf(layout, u)} building ${u.building}: two units overlap`).toBe(true);
			}
	const proxies = cityProxies(layout, [], { cars: false });
	const surfaces = scorchSurfaces(proxies);
	for (const u of units) {
		const at = `${kindOf(layout, u)} building ${u.building} part ${u.part} wall ${u.face}`;
		const ac = new AcUnits(layout, city.desktop);
		const hits = new AcUnitHits(ac);
		const { from, wall } = aim(u);
		// The round would have struck the wall behind it: the facade takes a hole there.
		expect(layHole(createHolePool(4), surfaces, from, wall, 0, concrete), at).not.toBeNull();
		// Aimed at the unit, it stops on the unit's face.
		const strike = hits.strike(from, wall);
		expect(strike?.unit, at).toBe(u);
		const face = (strike!.at.x - wall.x) * u.out[0] + (strike!.at.z - wall.z) * u.out[1];
		expect(face, at).toBeCloseTo(AC_UNITS.off + D + AC_HITS.pad, 3);
		// And lays no hole on the wall behind: the wall is past a hole's reach from where it stopped.
		expect(layHole(createHolePool(4), surfaces, from, strike!.at, 0, concrete), at).toBeNull();
		// Nothing solid where it hangs: the pilot and the foes pass it.
		expect(pushOut(proxies, middleOf(u), 0.1), at).toBeNull();
		// A round over its head, or past it along the street, passes.
		const c = middleOf(u);
		expect(hits.strike({ ...from, y: c.y + 3 }, { ...wall, y: c.y + 3 }), at).toBeNull();
		// A few rounds, and it lets go when the last lands: the wound's own fall.
		const now = 10;
		for (let i = 1; i < AC_HITS.rounds; i++) {
			expect(hits.shoot(from, wall, now, 0.2)?.unit, at).toBe(u);
			expect(ac.stateOf(u), at).toBeUndefined();
		}
		expect(hits.shoot(from, wall, now, 0.2)?.unit, at).toBe(u);
		expect(hits.hits(u), at).toBe(AC_HITS.rounds);
		const fall = ac.stateOf(u)!;
		expect(fall, at).toBeDefined();
		expect(fall.at, at).toBeCloseTo(now + 0.2 * strike!.t, 9);
		expect(fall.lands, at).toBeGreaterThan(fall.at);
		// Down, it stops nothing: the next round goes on to the wall.
		expect(hits.strike(from, wall)?.unit === u, at).toBe(false);
		// A spark and a puff for each round, when each lands.
		expect(hits.landed(now), at).toEqual([]);
		expect(
			hits.landed(Infinity).filter((h) => h.unit === u),
			at
		).toHaveLength(AC_HITS.rounds);
		// The building badly hurt on that wall later: never let go twice.
		ac.wound(u.building, c, now + 1);
		expect(ac.stateOf(u), at).toBe(fall);
		expect(ac.release(u, now + 2), at).toBe(false);
		expect(
			ac.landed(Infinity).filter((v) => v === u),
			at
		).toHaveLength(1);
		// A new run: whole and back on the wall.
		ac.reset();
		hits.reset();
		expect(hits.hits(u), at).toBe(0);
		expect(hits.strike(from, wall)?.unit, at).toBe(u);
		// One missile close by is enough; one far off is not.
		const off = { x: c.x + u.out[0] * 30, y: c.y, z: c.z + u.out[1] * 30 };
		// (It may reach a unit across the street; never this one.)
		hits.blast('missile', off, 1, now);
		expect(ac.stateOf(u), at).toBeUndefined();
		const near = { x: c.x + u.out[0] * 2, y: c.y, z: c.z + u.out[1] * 2 };
		expect(hits.blast('missile', near, 1, now), at).toBeGreaterThanOrEqual(1);
		expect(ac.stateOf(u), at).toBeDefined();
		// Rounds are counted on their line, never as a burst.
		expect(hits.blast('round', near, 1, now), at).toBe(0);
	}
}
