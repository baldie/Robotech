// #439: the seven placement rules for a randomized Macross City, each pinned
// across several cities and runs. Rule 3 (no patrol in sight of the arrival)
// is pinned where it lives, guide/entry.test.ts; the rest here.
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { CASSETTE } from '../cassette/cassette';
import { cassetteSites, SPACING_STEPS } from '../cassette/sites';
import { SUPPLIES } from '../meters/supplies';
import { bayCandidates } from '../spare/bays';
import { placeBay, SPARE } from '../spare/spare';
import { cityLayout, type CityLayout } from './layout';
import { levelsOf, macrossCity } from './levels';
import { gap, point, spread } from './placement';
import { PROTOCULTURE_SPREAD, protocultureCounts } from './protoculture';
import { deadEndLot, lotOnLegs, onLegs, upADeadEnd } from './reach';
import { likelyFights, placeSupplies } from './supplies';

/** Flat and built up, both as the Options toggle offers them (#297). */
const cities: CityLayout[] = [1, 7, 42, 99, 555].flatMap((s) => [cityLayout(s), macrossCity(s)]);
const name = (c: CityLayout) => `city ${c.seed}${c.levels ? ' with levels' : ''}`;
const open = () => false;
const runs = [1, 2, 3, 4];

const intersections = (c: CityLayout) => {
	const xs = c.streets.filter((s) => s.axis === 'z');
	const zs = c.streets.filter((s) => s.axis === 'x');
	return xs.flatMap((a) => zs.map((b) => ({ x: a.at, z: b.at })));
};
const inLot = (c: CityLayout, x: number, z: number) =>
	c.buildings.some((b) => x > b.lot.x0 && x < b.lot.x1 && z > b.lot.z0 && z < b.lot.z1);

describe('#439 rule 1: protoculture spread out', () => {
	it('keeps the lots of any two buildings holding it the spacing apart, in every city', () => {
		for (const c of cities) {
			const lots = [...protocultureCounts(c).keys()].map((i) => c.buildings[i]!.lot);
			expect(lots.length, name(c)).toBeGreaterThan(100);
			for (let a = 0; a < lots.length; a++)
				for (let b = a + 1; b < lots.length; b++)
					expect(gap(lots[a]!, lots[b]!)).toBeGreaterThanOrEqual(PROTOCULTURE_SPREAD.spacing);
		}
	});
});

describe('#439 rules 2 and 7: the cassette’s shops', () => {
	it('keeps the record store far from the stereo, both reached on legs', () => {
		for (const c of cities.filter((_, i) => i % 3 === 0)) {
			const s = cassetteSites(c);
			expect(s, name(c)).not.toBeNull();
			const lot = (id: number) => c.buildings[id]!.lot;
			for (const store of s!.stores)
				for (const stereo of s!.stereos)
					expect(gap(lot(store.building), lot(stereo.building))).toBeGreaterThanOrEqual(
						CASSETTE.apart * Math.min(...SPACING_STEPS)
					);
			for (const shop of [...s!.stores, ...s!.stereos])
				expect(lotOnLegs(c, lot(shop.building)), name(c)).toBe(true);
		}
	});
});

describe('#439 rules 4 and 7: the spare’s bay', () => {
	it('opens well away from where the machine was parked, on the street, in every city', () => {
		for (const c of cities) {
			const bays = bayCandidates(c);
			const rnd = seeded(c.seed);
			for (let k = 0; k < 6; k++) {
				const wreck = bays[Math.floor(rnd() * bays.length)]!;
				const bay = placeBay(bays, wreck, null, rnd)!;
				expect(Math.hypot(bay.x - wreck.x, bay.z - wreck.z), name(c)).toBeGreaterThanOrEqual(
					SPARE.near
				);
				expect(onLegs(c, bay.x, bay.z)).toBe(true);
				expect(bay.y).toBe(0);
			}
		}
	});
});

describe('#439 rule 5: supplies spread evenly', () => {
	it('leaves no intersection far from a top-up of any kind', () => {
		for (const c of cities)
			for (const run of runs) {
				const list = placeSupplies(c, open, run);
				for (const p of intersections(c)) {
					const near = (l: typeof list) =>
						Math.min(...l.map((s) => Math.hypot(s.x - p.x, s.z - p.z)));
					expect(near(list), `${name(c)} run ${run}`).toBeLessThan(SPREAD.anyWithin);
				}
			}
	});

	it('puts one near each place a fight is likely', () => {
		for (const c of cities.filter((_, i) => i % 3 === 0)) {
			const shops = cassetteSites(c)!;
			const fights = likelyFights(c, shops);
			// The landing, and before every record store and radio shop (#1482).
			expect(fights).toHaveLength(1 + shops.stores.length + shops.stereos.length);
			for (const run of runs) {
				const list = placeSupplies(c, open, run, SUPPLIES, { fights });
				for (const f of fights)
					expect(
						Math.min(...list.map((s) => Math.hypot(s.x - f.x, s.z - f.z))),
						`${name(c)} run ${run}`
					).toBeLessThanOrEqual(SUPPLIES.nearFight + 1e-6);
				const n = (k: string) => list.filter((s) => s.kind === k).length;
				expect(n('missiles')).toBe(SUPPLIES.count.missiles);
				expect(n('shield')).toBe(SUPPLIES.count.shield);
				expect(n('dumbfire')).toBe(SUPPLIES.count.dumbfire);
			}
		}
	});

	it('lays a missile crate by each UN Spacy cache (#446’s hook), the count unchanged', () => {
		const c = cities[0]!;
		const caches = [
			{ x: -300, z: 120 },
			{ x: 400, z: -200 }
		];
		for (const run of runs) {
			const list = placeSupplies(c, open, run, SUPPLIES, { caches });
			for (const cache of caches)
				expect(
					list.some(
						(s) =>
							s.kind === 'missiles' && Math.hypot(s.x - cache.x, s.z - cache.z) <= SUPPLIES.atCache
					)
				).toBe(true);
			expect(list.filter((s) => s.kind === 'missiles')).toHaveLength(SUPPLIES.count.missiles);
		}
	});

	it('keeps every crate, missiles above all, at the kerb, never in a building’s lot', () => {
		for (const c of cities)
			for (const s of placeSupplies(c, open, 5)) expect(inLot(c, s.x, s.z), name(c)).toBe(false);
	});
});

describe('#439 rule 6: the best pickups off dead ends', () => {
	it('finds the cities’ dead ends: some built-up cities raise a block with one way up', () => {
		const raised = cities.flatMap((c) =>
			levelsOf(c).terraces.filter((t) => upADeadEnd(c, (t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2))
		);
		expect(raised.length).toBeGreaterThan(0);
	});

	it('never puts protoculture in a dead-end building', () => {
		for (const c of cities)
			for (const id of protocultureCounts(c).keys())
				expect(deadEndLot(c, c.buildings[id]!.lot), `${name(c)} building ${id}`).toBe(false);
	});

	it('every supply, the rare dumbfire with them, stands on a through street', () => {
		for (const c of cities)
			for (const s of placeSupplies(c, open, 3)) expect(upADeadEnd(c, s.x, s.z)).toBe(false);
	});
});

describe('#439 rule 7: every key item reached on legs, no afterburner', () => {
	it('reaches every raised block from the street by its ramps, stairs and bridges', () => {
		for (const c of cities)
			for (const t of levelsOf(c).terraces)
				expect(onLegs(c, (t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2), name(c)).toBe(true);
	});

	it('protoculture and supplies all stand on ground reached on legs', () => {
		for (const c of cities) {
			for (const id of protocultureCounts(c).keys())
				expect(lotOnLegs(c, c.buildings[id]!.lot)).toBe(true);
			for (const s of placeSupplies(c, open, 2)) expect(onLegs(c, s.x, s.z)).toBe(true);
		}
	});

	it('a raised block with no way up is out of reach, and its buildings hold nothing', () => {
		const c = macrossCity(7);
		const lv = levelsOf(c);
		const cut: CityLayout = { ...c, levels: { ...lv, ramps: [], overpasses: [] } };
		const t = lv.terraces[0]!;
		expect(onLegs(cut, (t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2)).toBe(false);
		const up = (id: number) => {
			const l = cut.buildings[id]!.lot;
			return lv.terraces.some(
				(r) =>
					(l.x0 + l.x1) / 2 > r.x0 &&
					(l.x0 + l.x1) / 2 < r.x1 &&
					(l.z0 + l.z1) / 2 > r.z0 &&
					(l.z0 + l.z1) / 2 < r.z1
			);
		};
		expect([...protocultureCounts(cut).keys()].filter(up)).toEqual([]);
	});
});

describe('spread’s rules for #439', () => {
	const squares = Array.from({ length: 100 }, (_, n) => ({
		id: n,
		x: (n % 10) * 20,
		z: Math.floor(n / 10) * 20
	}));
	const at = (s: (typeof squares)[number]) => point(s.x, s.z);

	it('serves each `near` place first, and never picks what `where` turns down', () => {
		for (let seed = 1; seed <= 20; seed++) {
			const picks = spread(squares, at, seeded(seed), {
				spacing: 50,
				near: [{ area: point(90, 90), within: 15 }],
				where: (s) => s.id % 2 === 0
			});
			expect(picks.some((p) => Math.hypot(p.x - 90, p.z - 90) <= 15)).toBe(true);
			expect(picks.every((p) => p.id % 2 === 0)).toBe(true);
		}
	});
});

/** Rule 5's evenness, in metres: the farthest any intersection may be from a supply. */
const SPREAD = { anyWithin: 500 };
