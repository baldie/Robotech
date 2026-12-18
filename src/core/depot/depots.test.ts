import { describe, expect, it } from 'vitest';
import { groundTop } from '../city/ground';
import { macrossCity } from '../city/levels';
import { gap } from '../city/placement';
import { Ruins, pickDepotFall, rubbleShape, type RuinEvent } from '../city/ruin';
import { deadEndLot, lotOnLegs } from '../city/reach';
import { placeSupplies } from '../city/supplies';
import { SUPPLIES } from '../meters/supplies';
import {
	DEPOT,
	depotCandidates,
	depotsOf,
	footOf,
	pickDepots,
	pickRepair,
	withDepots
} from './depots';

const layout = macrossCity(7);

describe('pickRepair (#446)', () => {
	it('is on by default (#605 A); ?repair=off is the kill switch', () => {
		expect(pickRepair('')).toBe(true);
		expect(pickRepair('?repair=on')).toBe(true);
		expect(pickRepair('?repair=off')).toBe(false);
		expect(pickRepair('?repair=0')).toBe(false);
	});
});

describe('the depots (#446)', () => {
	it('are a few, spread across the city, on the wide streets, the same for the same city', () => {
		for (const seed of [0, 7, 11, 29]) {
			const city = macrossCity(seed);
			const ids = pickDepots(city);
			expect(ids.length).toBeGreaterThanOrEqual(2);
			expect(ids.length).toBeLessThanOrEqual(DEPOT.max);
			expect(pickDepots(macrossCity(seed))).toEqual(ids);
			for (let a = 0; a < ids.length; a++)
				for (let b = a + 1; b < ids.length; b++)
					expect(
						gap(city.buildings[ids[a]!]!.lot, city.buildings[ids[b]!]!.lot)
					).toBeGreaterThanOrEqual(DEPOT.spacing);
			const ok = new Set(depotCandidates(city));
			for (const id of ids) {
				expect(ok.has(id)).toBe(true);
				// #439 rules 6 and 7: reached on foot from the street, never up a dead end.
				const lot = city.buildings[id]!.lot;
				expect(lotOnLegs(city, lot)).toBe(true);
				expect(deadEndLot(city, lot)).toBe(false);
			}
		}
	});

	it('as sheds (?depot=shed) take an ordinary building’s place: its footprint, squat, everything else as it was', () => {
		const ids = pickDepots(layout, DEPOT, 'shed');
		const city = withDepots(layout, ids, DEPOT, 'shed');
		expect(city.buildings).toHaveLength(layout.buildings.length);
		expect(city.streets).toBe(layout.streets);
		layout.buildings.forEach((b, id) => {
			const now = city.buildings[id]!;
			if (!ids.includes(id)) {
				expect(now).toBe(b);
				return;
			}
			expect(now.depot).toBe(true);
			expect(now.lot).toEqual(b.lot);
			expect(footOf(now)).toEqual(footOf(b));
			expect(now.parts).toHaveLength(1);
			const p = now.parts[0]!;
			expect(p.y0).toBe(Math.min(...b.parts.map((q) => q.y0)));
			expect(p.y1 - p.y0).toBe(DEPOT.height);
			expect(p.shops).toBe(false);
		});
		// Nothing left floating where the old building's roof was.
		for (const id of ids) {
			const f = footOf(layout.buildings[id]!);
			const g = city.buildings[id]!.parts[0]!.y0;
			for (const prop of city.props)
				if (prop.x > f.x0 && prop.x < f.x1 && prop.z > f.z0 && prop.z < f.z1)
					expect(prop.y).toBeLessThanOrEqual(g + 1);
		}
		// Off, the city is as it was.
		expect(withDepots(layout, [])).toBe(layout);
	});

	it('as sheds, each has its doors and its rack on its street front, on the sidewalk outside its wall', () => {
		const city = withDepots(layout, undefined, DEPOT, 'shed');
		const depots = depotsOf(city);
		expect(depots.length).toBe(pickDepots(layout, DEPOT, 'shed').length);
		for (const d of depots) {
			expect(d.doors.length).toBeGreaterThanOrEqual(1);
			expect(d.doors.length).toBeLessThanOrEqual(DEPOT.doors);
			const f = d.foot;
			// Outside the walls, just off the front.
			const inside = d.rack.x > f.x0 && d.rack.x < f.x1 && d.rack.z > f.z0 && d.rack.z < f.z1;
			expect(inside).toBe(false);
			expect(gap(f, { x0: d.rack.x, x1: d.rack.x, z0: d.rack.z, z1: d.rack.z })).toBeCloseTo(
				DEPOT.rackOut,
				5
			);
			// On the sidewalk's paving, a kerb over the depot's ground (#971 S6).
			expect(d.rack.y).toBe(groundTop(layout, d.rack.x, d.rack.z));
			expect(d.rack.y - d.ground).toBeLessThanOrEqual(0.25 + 1e-9);
		}
	});
});

/** Harms building `id` by `amount` with gun rounds on its footprint's middle: the one building a round lands on. */
function harm(ruins: Ruins, id: number, amount: number) {
	const b = ruins.layout.buildings[id]!;
	const f = footOf(b);
	const at = { x: (f.x0 + f.x1) / 2, y: b.parts[0]!.y0 + 1, z: (f.z0 + f.z1) / 2 };
	for (let i = 0; i < Math.round(amount); i++) ruins.hit('round', at, 0);
	ruins.step(0);
}

describe('the depots as bunkers (#1074)', () => {
	it('take the same kind of lot: only the blockhouse stands on it, on its front, as tough as the shed', () => {
		const ids = pickDepots(layout);
		const city = withDepots(layout, ids);
		const sheds = withDepots(layout, ids, DEPOT, 'shed');
		expect(city.buildings).toHaveLength(layout.buildings.length);
		for (const id of ids) {
			const b = layout.buildings[id]!;
			const now = city.buildings[id]!;
			expect(now.depot).toBe(true);
			expect(now.lot).toEqual(b.lot);
			expect(now.bunker!.foot).toEqual(footOf(b));
			expect(now.parts).toHaveLength(1);
			// Its part is the blockhouse, on the street's level, inside the old walls.
			expect(footOf(now)).toEqual(now.bunker!.house);
			const f = footOf(b);
			const h = now.bunker!.house;
			expect(
				h.x0 >= f.x0 - 1e-9 && h.x1 <= f.x1 + 1e-9 && h.z0 >= f.z0 - 1e-9 && h.z1 <= f.z1 + 1e-9
			).toBe(true);
			expect(now.parts[0]!.y0).toBe(0);
			// #454: as tough as the shed would have been.
			expect(new Ruins(city, { floor: false }).health(id).max).toBe(
				new Ruins(sheds, { floor: false }).health(id).max
			);
		}
		// Every candidate is on the street's level: never a terrace.
		for (const id of depotCandidates(layout))
			expect(Math.min(...layout.buildings[id]!.parts.map((p) => p.y0))).toBe(0);
	});
});

describe('depots can never be destroyed (#1955, David: "underground bunkers basically")', () => {
	const city = withDepots(layout);
	const ids = depotsOf(city).map((d) => d.building);
	const centre = (id: number) => {
		const b = city.buildings[id]!;
		const f = footOf(b);
		return { x: (f.x0 + f.x1) / 2, y: b.parts[0]!.y0 + 1, z: (f.z0 + f.z1) / 2 };
	};

	it("?depotfall=on alone brings back #454's falling depots (sim, comparison only)", () => {
		expect(pickDepotFall('')).toBe(false);
		expect(pickDepotFall('?depotfall=off')).toBe(false);
		expect(pickDepotFall('?depotfall=on')).toBe(true);
		expect(pickDepotFall('?depotfall=1')).toBe(true);
	});

	it('takes no harm from rounds, missiles or slams: never hurt, never rumbling, never down', () => {
		expect(ids.length).toBeGreaterThanOrEqual(2);
		for (const floor of [true, false]) {
			const ruins = new Ruins(city, { floor });
			for (const id of ids) {
				const at = centre(id);
				const fresh = ruins.health(id);
				const events: RuinEvent[] = [];
				for (let i = 0; i < 60; i++) {
					expect(ruins.hit('round', at, i)).not.toContain(id);
					ruins.hit('missile', at, i);
					ruins.hit('slam', at, i, 1);
					ruins.hit('dumbfire', at, i);
					events.push(...ruins.step(i));
				}
				// Long past any last leg's floor.
				events.push(...ruins.step(60 + 600));
				expect(events.filter((e) => e.building === id)).toEqual([]);
				expect(ruins.health(id)).toMatchObject({ hp: fresh.max, stage: 'standing', level: 0 });
				expect(ruins.damageStage(id)).toBeNull();
				expect(ruins.standing(id)).toBe(true);
				expect(ruins.fallen(id)).toBe(false);
				expect(ruins.hits(id)).toEqual([]);
			}
		}
	});

	it('a building next door still comes down, beside it', () => {
		const ruins = new Ruins(city, { floor: false });
		const id = ids[0]!;
		const next = ruins.near(centre(id), 200).find((n) => !city.buildings[n.id]!.depot)!;
		expect(next).toBeDefined();
		harm(ruins, next.id, ruins.health(next.id).max + 1);
		expect(ruins.standing(next.id)).toBe(false);
		expect(ruins.standing(id)).toBe(true);
	});

	it("its neighbours' rubble stops at its lot line (#1771 stands)", () => {
		const inside = (a: { x0: number; x1: number; z0: number; z1: number }, b: typeof a) =>
			Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.01 &&
			Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 0.01;
		for (const id of ids) {
			const lot = city.buildings[id]!.lot;
			city.buildings.forEach((b, other) => {
				if (other === id || b.depot) return;
				expect(inside(rubbleShape(city, other).foot, lot)).toBe(false);
			});
		}
	});

	it('with ?depotfall=on, falls as #454 built it', () => {
		const ruins = new Ruins(city, { floor: false, depotFall: true });
		const id = ids[0]!;
		harm(ruins, id, ruins.health(id).max + 1);
		expect(ruins.standing(id)).toBe(false);
	});
});

describe('missile crates at the depots (#439 rule 5)', () => {
	it('puts one by each depot, as a cache', () => {
		const city = withDepots(layout);
		const depots = depotsOf(city);
		const supplies = placeSupplies(city, () => false, 5, SUPPLIES, {
			caches: depots.map((d) => ({ x: d.rack.x, z: d.rack.z }))
		});
		for (const d of depots)
			expect(
				supplies.some(
					(s) => s.kind === 'missiles' && Math.hypot(s.x - d.rack.x, s.z - d.rack.z) <= 40
				)
			).toBe(true);
	});
});
