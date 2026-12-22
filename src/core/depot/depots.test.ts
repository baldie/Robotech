import { describe, expect, it } from 'vitest';
import { groundTop } from '../city/ground';
import { macrossCity } from '../city/levels';
import { gap } from '../city/placement';
import { Ruins } from '../city/ruin';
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
	toughenLastDepot,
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

describe('the last depot standing (#446, David)', () => {
	it('takes 1.5 times the hits, its damage kept as a share', () => {
		const city = withDepots(layout);
		const ids = depotsOf(city).map((d) => d.building);
		expect(ids.length).toBeGreaterThanOrEqual(2);
		// #454's buildings: no last leg's floor (#1632) to wait out between the hits.
		const ruins = new Ruins(city, { floor: false });
		const [last, ...rest] = ids as [number, ...number[]];
		const fresh = ruins.health(last);
		// The one that will be last loses a third first.
		harm(ruins, last, Math.round(fresh.max / 3));
		const hurt = ruins.health(last);
		expect(hurt.hp).toBeLessThan(hurt.max);
		expect(toughenLastDepot(ruins, ids)).toBeNull();
		// Then the others come down.
		for (const id of rest) {
			harm(ruins, id, ruins.health(id).max + 1);
			expect(ruins.standing(id)).toBe(false);
		}
		expect(toughenLastDepot(ruins, ids)).toBe(last);
		const now = ruins.health(last);
		expect(now.max).toBeCloseTo(hurt.max * DEPOT.lastToughness, 9);
		expect(now.hp).toBeCloseTo(hurt.hp * DEPOT.lastToughness, 9);
		expect(now.hp / now.max).toBeCloseTo(hurt.hp / hurt.max, 9);
		// It takes 1.5 times the hits it had left to bring down.
		harm(ruins, last, hurt.hp);
		expect(ruins.standing(last)).toBe(true);
		harm(ruins, last, now.hp - hurt.hp + 1);
		expect(ruins.standing(last)).toBe(false);
		// Once: asking again changes nothing.
		expect(toughenLastDepot(ruins, ids)).toBeNull();
		// A new run: every building as tough as its size again.
		ruins.reset();
		expect(ruins.health(last)).toMatchObject({ hp: fresh.max, max: fresh.max });
		expect(ruins.toughened(last)).toBe(false);
	});

	it('is never toughened while two stand, nor once none does', () => {
		const city = withDepots(layout);
		const ids = depotsOf(city).map((d) => d.building);
		const ruins = new Ruins(city);
		expect(toughenLastDepot(ruins, ids)).toBeNull();
		for (const id of ids) harm(ruins, id, ruins.health(id).max + 1);
		expect(toughenLastDepot(ruins, ids)).toBeNull();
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
