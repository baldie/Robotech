import { describe, expect, it } from 'vitest';
import { daylightAt, daylightIn, type Daylight } from '../city/daylight';
import { createInteriors, streetDoorsOf, type Interior } from '../city/interior';
import { itemSize, isShell, type ItemRef } from '../city/kits';
import { furnishOfficeFloor, officeKits, planOfficeFloor } from '../city/office';
import { shopFitOf } from '../city/shopFit';
import { shotPilotSpot } from '../city/shotSpots';
import { cityLayout, citySim } from '../city/simCity';
import { officeFloor } from '../city/wreck';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { boxOf } from '../onfoot/furniture';
import { code } from '../players/hands.checks';
import { GONE_PANES } from './brokenPanes';
import { checkHouses } from './houses.checks';
import { isRuinId } from './ruinPlans';
import { TOWN, townLayout } from './town';

const layout = townLayout(5);
const interiors = createInteriors(layout, TOWN.houses);
const houses = layout.buildings
	.map((b, id) => (b.prefab && isRuinId(b.prefab.id) ? null : interiors.interiorFor(id)))
	.filter((h): h is Interior => h !== null);
const pieces = (id: number, k: number) =>
	furnishOfficeFloor(houses[id]!, k).filter((p) => !isShell(p.item));

describe("the Earth town's houses (#2892)", () => {
	it('are homes you can walk through, windows and doors on every wall they need', () => {
		expect(checkHouses(5)).toEqual([]);
		// ...and the shots find a kitchen, a living room and a bedroom to stand in.
		for (const use of ['kitchen', 'living', 'bedroom'] as const)
			expect(shotPilotSpot(layout, { kind: 'room', use }), use).not.toBeNull();
	});

	it('are picked over, no two alike: things gone, some down, some still standing, the same every visit', () => {
		const all = houses.flatMap((_, id) => pieces(id, 0));
		const furniture = all.filter((p) => itemSize(p.item)[1] > 0.4);
		const down = furniture.filter((p) => p.tip);
		expect(down.length).toBeGreaterThan(furniture.length * 0.15);
		expect(down.length).toBeLessThan(furniture.length * 0.6);
		// A kitchen with no fridge, a bedroom with no bed: somebody took them.
		const share = (item: ItemRef) => all.filter((p) => p.item === item).length / houses.length;
		expect(share('rooms/sink')).toBeGreaterThan(share('rooms/fridge'));
		expect(share('office/paper')).toBeGreaterThan(1);
		const looks = houses.map((h, id) =>
			JSON.stringify([
				[...planOfficeFloor(h, 0).uses.values()],
				pieces(id, 0)
					.map((p) => p.item)
					.sort()
			])
		);
		expect(new Set(looks).size).toBe(houses.length);
		const again = createInteriors(townLayout(5), 1).interiorFor(8);
		expect(furnishOfficeFloor(again, 0)).toEqual(furnishOfficeFloor(houses[8]!, 0));
	});

	it('stop the pilot where a piece lies, not where it stood', () => {
		const inside = houses.find((_, id) =>
			pieces(id, 0).some((p) => p.item === 'rooms/bookshelf' && p.tip)
		)!;
		expect(inside).toBeDefined();
		const p = furnishOfficeFloor(inside, 0).find((q) => q.item === 'rooms/bookshelf' && q.tip)!;
		const box = boxOf(p, inside.floors[0]!)!;
		const [, h, d] = itemSize(p.item);
		expect(box.half.z * 2).toBeCloseTo(h, 1);
		expect(box.half.y * 2).toBeCloseTo(Math.max(d, 0.6), 1);
		expect(Math.hypot(box.center.x - p.x, box.center.z - p.z)).toBeCloseTo(h / 2, 5);
	});

	it('have no light of their own: no panel, no TV on, every lamp a dead bulb', () => {
		const lamps = houses.flatMap((h, id) => {
			expect(h.tvs).toBe(false);
			return h.floors.flatMap((_, k) => pieces(id, k).filter((p) => p.item === 'rooms/floor-lamp'));
		});
		expect(lamps.length).toBeGreaterThan(0);
		expect(lamps.map((p) => p.char)).toEqual(lamps.map(() => -1));
		// Badly hurt, its lamps are scorched no brighter, and what is down stays where it lies.
		for (const h of houses.slice(0, 6)) {
			const was = furnishOfficeFloor(h, 0).filter((p) => p.tip);
			const now = officeFloor(h, 0, true);
			for (const p of was)
				expect(now.some((q) => q.item === p.item && q.x === p.x && q.z === p.z)).toBe(true);
			for (const p of now) if (p.item === 'rooms/floor-lamp') expect(p.char).toBe(-1);
		}
	});

	it('keep a shop or two on the main street, picked over too', () => {
		const shops = houses.filter((h) => h.shop !== undefined);
		expect(shops.length).toBeGreaterThan(0);
		for (const h of shops) {
			// No sign says what it sold; its fittings do.
			expect(h.shop).not.toBe('');
			expect(shopFitOf(h, 0).length).toBeGreaterThan(0);
			expect(officeKits(h)).toContain('shopfit');
			expect(streetDoorsOf(layout, h.id).some((d) => !d.back)).toBe(true);
		}
	});
});

describe('their daylight (#2892)', () => {
	it('comes in at the windows, falls off across a room, and never through a wall', () => {
		// (A shop's is all glass; the pack's homes, #2912, have theirs in ./homes.test.)
		const plain = houses.filter((h) => h.shop === undefined && !layout.buildings[h.id]!.prefab);
		expect(plain.length).toBeGreaterThan(3);
		for (const h of plain) {
			const d = daylightIn(h)!;
			expect(d.floors).toBe(h.floors.length);
			const f = h.floors[0]!;
			for (const w of f.perimeter)
				for (const g of w.glass) {
					const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
					const m = (g.u0 + g.u1) / 2 / l;
					const at = (deep: number) =>
						[0, 1].map((i) => w.a[i]! + (w.b[i]! - w.a[i]!) * m - w.out[i]! * deep);
					const [x, z] = at(1);
					expect(daylightAt(d, x!, z!, 0), `house ${h.id}, by a window`).toBeGreaterThan(0.25);
				}
			// Somewhere in the house is the dark of it.
			const all = insideOf(h, d);
			expect(Math.min(...all)).toBeLessThan(Math.max(...all) / 2);
		}
	});

	it('is stopped by an inside wall, and let through a doorway', () => {
		const h = houses.find((q) => q.floors.length === 1 && q.floors[0]!.walls.length > 3)!;
		expect(h).toBeDefined();
		const f = h.floors[0]!;
		// One window left in the house, its street doors gone.
		const sunny = f.perimeter.findIndex((w) => w.glass.length);
		const perimeter = f.perimeter.map((w, i) => ({
			...w,
			doors: [],
			glass: i === sunny ? w.glass.slice(0, 1) : []
		}));
		// Walls enough to shut a room off: every one, with its doorways or without.
		const dark = (walls: typeof f.walls) => {
			const inside = { ...h, floors: [{ ...f, perimeter, walls }] };
			return insideOf(h, daylightIn(inside)!).filter((l) => l === 0).length;
		};
		const shut = dark(f.walls.map((w) => ({ ...w, gaps: [] })));
		expect(shut).toBeGreaterThan(dark(f.walls));
		expect(dark(f.walls)).toBeGreaterThanOrEqual(dark([]));
	});
});

/** The light on the ground floor, spot by spot, off the outer walls. */
function insideOf(h: Interior, d: Daylight): number[] {
	const xs = h.floors[0]!.outline.map((p) => p[0]),
		zs = h.floors[0]!.outline.map((p) => p[1]);
	const out: number[] = [];
	for (let x = Math.min(...xs) + 1; x < Math.max(...xs) - 1; x += 0.5)
		for (let z = Math.min(...zs) + 1; z < Math.max(...zs) - 1; z += 0.5)
			out.push(daylightAt(d, x, z, 0));
	return out;
}

describe('the windows already broken (#2892)', () => {
	const SEARCH = '?biome=earth&cityseed=5';
	const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });

	it('are a few in every town, in the run from its first tick, the same for the seed', () => {
		const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
		const rules = buildCityRules(data, code, { sim });
		const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		const all = layout.buildings.flatMap((_, id) => sim.roam.panes!.ofBuilding(id));
		expect(run.broken).toEqual(sim.brokenPanes.map((p) => p.id));
		expect(run.broken!.length).toBeGreaterThan(all.length * GONE_PANES[0]);
		expect(run.broken!.length).toBeLessThan(all.length * GONE_PANES[1]);
		const again = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
		expect(again.brokenPanes.map((p) => p.id)).toEqual(run.broken);
	});

	it("are the Earth town's alone: a city starts whole", () => {
		const city = citySim('?cityseed=5', 5, { lowPower: true, graze: data.graze });
		expect(city.brokenPanes).toEqual([]);
		expect(cityLayout('?cityseed=5', 5).locale).toBeUndefined();
	});
});
