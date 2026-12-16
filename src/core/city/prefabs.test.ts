import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withDepots } from '../depot/depots';
import { interiorFor, streetDoorsOf } from './interior';
import { ITEM_SIZES, ITEM_TRIANGLES, PREFAB_IDS, TOWER_IDS, type PrefabId } from './kits';
import { MAX_TOP, type CityLayout, type Rect } from './layout';
import type { Side } from '../depot/depots';
import { macrossCity } from './levels';
import {
	BAKED_PREFABS,
	PREFAB,
	PREFABS,
	pickBakedCollision,
	pickPrefabLots,
	pickPrefabs,
	pickTowers,
	placeRect,
	placeSide,
	prefabKit,
	prefabPicks,
	TOWERS,
	towerPicks,
	withPrefabs,
	withTowers
} from './prefabs';
import { frontOf } from '../depot/depots';
import { cityLayout } from './simCity';
import { roofHoles } from './stairFrame';

// Pre-built buildings (#1295): a whole model on a lot of its size, its parts the
// boxes every rule reads. A few seeds: the mechanism, not every city (#472).
const SEEDS = [5, 2];
const base = new Map<number, CityLayout>();
const cityOf = (seed: number) => {
	if (!base.has(seed)) base.set(seed, withDepots(macrossCity(seed)));
	return base.get(seed)!;
};

const within = (a: { x0: number; x1: number; z0: number; z1: number }, b: typeof a) =>
	a.x0 >= b.x0 - 1e-6 && a.x1 <= b.x1 + 1e-6 && a.z0 >= b.z0 - 1e-6 && a.z1 <= b.z1 + 1e-6;

describe('pre-built buildings: collision baked from their models (#1525)', () => {
	it('is standard, `?bakedcollision=off` the hand-made boxes', () => {
		expect(pickBakedCollision('')).toBe('baked');
		expect(pickBakedCollision('?bakedcollision=off')).toBe('off');
		const baked = cityLayout('?prefabdoors=sealed', 5).buildings.filter((b) => b.prefab?.baked);
		expect(baked.length).toBeGreaterThan(0);
		for (const b of baked)
			expect(b.parts.length, b.prefab!.id).toBe(
				BAKED_PREFABS[b.prefab!.id as PrefabId].parts.length
			);
		const off = cityLayout('?prefabdoors=sealed&bakedcollision=off', 5).buildings.filter(
			(b) => b.prefab
		);
		expect(off.some((b) => b.prefab!.baked)).toBe(false);
		for (const b of off.filter((q) => prefabKit(q.prefab!.id) === 'prefabs'))
			expect(b.parts.length, b.prefab!.id).toBe(PREFABS[b.prefab!.id].parts.length);
	});

	it("keeps each one's footprint, main roof last, and its stand-in as the hand-made one drew it", () => {
		for (const id of PREFAB_IDS) {
			const p = BAKED_PREFABS[id];
			for (const q of p.parts) expect(within(q, p.foot), `${id} ${JSON.stringify(q)}`).toBe(true);
			expect(p.parts[0]!.y0, id).toBe(0);
			const top = p.parts.at(-1)!;
			const area = (q: Rect) => (q.x1 - q.x0) * (q.z1 - q.z0);
			expect(area(top), id).toBeGreaterThanOrEqual(Math.max(...p.parts.map(area)) / 2);
			// The stand-in: the hand-made parts set in, or the hand-made stand-in.
			const hand = PREFABS[id];
			expect(p.standIn!.length, id).toBe(
				hand.standIn?.length ?? hand.parts.filter((q) => !q.solidOnly).length
			);
		}
	});
});

describe('pre-built buildings (#1295)', () => {
	it('are standard, `?prefabs=old` the generated city', () => {
		expect(pickPrefabs('')).toBe('prefab');
		expect(pickPrefabs('?prefabs=old')).toBe('old');
		const with5 = cityLayout('', 5).buildings.filter((b) => b.prefab).length;
		expect(with5).toBeGreaterThan(0);
		expect(cityLayout('?prefabs=old&landmarks=off', 5).buildings.some((b) => b.prefab)).toBe(false);
		// The Tactical City ones alone go with `?prefabs=old`: the landmark towers stay (#1294).
		const old = cityLayout('?prefabs=old', 5).buildings.filter((b) => b.prefab);
		expect(old.length).toBeGreaterThan(0);
		expect(old.every((b) => prefabKit(b.prefab!.id) === 'towers')).toBe(true);
	});

	it("each prefab's part list matches its baked model", () => {
		const kits = JSON.parse(
			readFileSync(join(__dirname, '../../../public/assets/kits/kits.json'), 'utf8')
		) as { id: string; items: { id: string; size: number[]; triangles: number }[] }[];
		for (const id of [...PREFAB_IDS, ...TOWER_IDS]) {
			const kit = prefabKit(id);
			const item = kits.find((k) => k.id === kit)!.items.find((i) => i.id === id)!;
			expect(ITEM_SIZES[`${kit}/${id}`]).toEqual(item.size);
			expect(ITEM_TRIANGLES[`${kit}/${id}`]).toBe(item.triangles);
			const p = PREFABS[id];
			// Its foot holds every part, and is the model's own footprint (to 0.1 m).
			for (const q of p.parts) expect(within(q, p.foot), id).toBe(true);
			expect(p.foot.x1 - p.foot.x0).toBeCloseTo(item.size[0]!, 0);
			expect(p.foot.z1 - p.foot.z0).toBeCloseTo(item.size[2]!, 0);
			// Its last part is its main roof, the tallest, and every part stays under the girders.
			// A parapet round it (#1406: the garage's decks) may stand over it as a generated
			// roof's rim does: no more than 0.3 m thick nor 1.2 m over it.
			const top = p.parts.at(-1)!;
			const rim = (q: (typeof p.parts)[number]) =>
				Math.min(q.x1 - q.x0, q.z1 - q.z0) <= 0.3 && q.y1 - top.y1 <= 1.2;
			expect(Math.max(...p.parts.filter((q) => !rim(q)).map((q) => q.y1))).toBe(top.y1);
			expect(item.size[1]!).toBeLessThan(MAX_TOP);
			expect(top.solidOnly).toBeUndefined();
			expect(p.parts[0]!.y0, id).toBe(0);
			// An own stand-in lies in its footprint, from the ground to no higher than the model.
			for (const q of p.standIn ?? []) {
				expect(within(q, p.foot), id).toBe(true);
				expect(q.y0).toBeGreaterThanOrEqual(0);
				expect(q.y1).toBeLessThanOrEqual(item.size[1]!);
			}
		}
	});

	it("the parking garage's decks are slabs over open storeys, its stand-in its concrete", () => {
		const g = PREFABS.parking_garage;
		const decks = g.parts.filter((q) => !q.slope && q.y0 > 3 && q.x1 - q.x0 > 1 && q.z1 - q.z0 > 1);
		const roof = g.parts.at(-1)!;
		expect(roof.y1).toBe(6.7);
		expect(decks.length).toBe(6);
		// Each deck a slab, no thicker than 0.4 m: the storeys between them open.
		for (const d of decks) expect(d.y1 - d.y0).toBeLessThan(0.4);
		// The ramp's opening (#1406) is left open in both: no part but the ramp's runs over its middle.
		const over = g.parts.filter((q) => q.x0 < 8 && q.x1 > 8 && q.z0 < 0 && q.z1 > 0);
		expect(over.length).toBe(2);
		for (const q of over) expect(q.slope?.side).toBe('z1');
		// The stand-in is no closed box: every box of it a slab, a parapet or a column,
		// none fills a storey (thin in one direction at least, under 0.6 m).
		expect(g.standIn?.length).toBeGreaterThan(0);
		for (const q of g.standIn!) {
			const thin = Math.min(q.x1 - q.x0, q.y1 - q.y0, q.z1 - q.z0);
			expect(thin).toBeLessThan(0.6);
		}
		// Its open storey under deck 2 is clear in the stand-in but for the columns.
		const columns = g.standIn!.filter((q) => q.y0 < 1);
		for (const q of columns) expect(Math.max(q.x1 - q.x0, q.z1 - q.z0)).toBeLessThan(0.6);
	});

	for (const seed of SEEDS)
		it(`seed ${seed}: shows several kinds, one of each at most, each on its own pick`, () => {
			const city = cityOf(seed);
			const picks = prefabPicks(city);
			const kinds = picks.map((p) => p.kind);
			expect(new Set(kinds).size).toBe(kinds.length);
			expect(kinds.length).toBeGreaterThanOrEqual(3);
			const laid = withPrefabs(city);
			for (const { id, kind } of picks) expect(laid.buildings[id]!.prefab?.id).toBe(kind);
		});

	for (const seed of SEEDS)
		it(`seed ${seed}: three or four landmark towers (#1294), one of each kind, downtown, apart`, () => {
			const city = withPrefabs(cityOf(seed));
			const picks = towerPicks(city);
			const kinds = picks.map((p) => p.kind);
			expect(new Set(kinds).size).toBe(kinds.length);
			expect(kinds.length).toBeGreaterThanOrEqual(3);
			expect(kinds.length).toBeLessThanOrEqual(TOWERS.max);
			// Their own stream: the same every time (the Tactical City picks, drawn first, stay: below).
			expect(towerPicks(city)).toEqual(picks);
			const laid = withTowers(city);
			for (const { id, kind } of picks) {
				const old = city.buildings[id]!;
				expect(old.prefab).toBeUndefined();
				expect(old.depot).toBeUndefined();
				// On a downtown street; a tower in a tall building's place, the town hall in any.
				expect(frontOf(city, old)!.width).toBeGreaterThanOrEqual(TOWERS.street);
				if (kind !== 'town_hall')
					expect(Math.max(...old.parts.map((p) => p.y1))).toBeGreaterThanOrEqual(TOWERS.tall);
				const b = laid.buildings[id]!;
				expect(b.prefab?.id).toBe(kind);
				expect(b.parts.length).toBe(PREFABS[kind].parts.length);
				for (const p of b.parts) {
					expect(within(p, b.lot)).toBe(true);
					expect(p.y1).toBeLessThan(MAX_TOP);
				}
			}
			// No two within TOWERS.spacing of each other, wall to wall.
			for (const a of picks)
				for (const c of picks) {
					if (a === c) continue;
					const la = city.buildings[a.id]!.lot,
						lc = city.buildings[c.id]!.lot;
					const gap = Math.max(la.x0 - lc.x1, lc.x0 - la.x1, la.z0 - lc.z1, lc.z0 - la.z1);
					expect(gap).toBeGreaterThanOrEqual(TOWERS.spacing - 1e-6);
				}
			// Only their lots changed.
			laid.buildings.forEach((b, id) => {
				if (!picks.some((p) => p.id === id)) expect(b).toBe(city.buildings[id]);
			});
			expect(laid.streets).toBe(city.streets);
		});

	it('the landmark towers are standard, `?landmarks=off` the generated towers', () => {
		expect(pickTowers('')).toBe('on');
		expect(pickTowers('?landmarks=off')).toBe('off');
		const on = cityLayout('', 5).buildings.filter(
			(b) => b.prefab && prefabKit(b.prefab.id) === 'towers'
		);
		expect(on.length).toBeGreaterThanOrEqual(3);
		expect(
			cityLayout('?landmarks=off', 5).buildings.some(
				(b) => b.prefab && prefabKit(b.prefab.id) === 'towers'
			)
		).toBe(false);
	});

	it("a landmark tower's parts stand in bands, bottom to top, the last its main roof", () => {
		for (const id of TOWER_IDS) {
			const parts = PREFABS[id].parts;
			let band = 0;
			for (const q of parts) {
				// Each box at least 2 m across, so its stand-in set in 0.5 m is a box.
				expect(Math.min(q.x1 - q.x0, q.z1 - q.z0), id).toBeGreaterThanOrEqual(2);
				// Bands stack: each starts where one before it ends, never below.
				expect(q.y0, id).toBeGreaterThanOrEqual(band);
				band = q.y0;
			}
			// Its main roof is under the model's top and every part under the girders.
			expect(parts.at(-1)!.y1).toBeLessThanOrEqual(ITEM_SIZES[`towers/${id}`]![1]!);
		}
	});

	it("negates a rect's x as the model is drawn, then turns it a quarter at a time about its origin (#1413)", () => {
		const r = { x0: -1, x1: 2, z0: 0, z1: 3 };
		// The pack's x negated (render/city/kitView draws every kit item so): -2..1.
		expect(placeRect(r, 10, 20, 0)).toEqual({ x0: 8, x1: 11, z0: 20, z1: 23 });
		// Its front (+z) to +x.
		expect(placeRect(r, 0, 0, Math.PI / 2)).toEqual({ x0: 0, x1: 3, z0: -1, z1: 2 });
		expect(placeRect(r, 0, 0, Math.PI)).toEqual({ x0: -1, x1: 2, z0: -3, z1: 0 });
	});

	it('turns a slope with its rect (#1406): its low side lands where its low edge does', () => {
		const r = { x0: -1, x1: 2, z0: 0, z1: 3 };
		const edge: Record<Side, Rect> = {
			x0: { ...r, x1: r.x0 },
			x1: { ...r, x0: r.x1 },
			z0: { ...r, z1: r.z0 },
			z1: { ...r, z0: r.z1 }
		};
		for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2])
			for (const side of ['x0', 'x1', 'z0', 'z1'] as const) {
				const placed = placeRect(r, 5, 7, yaw);
				const low = placeRect(edge[side], 5, 7, yaw);
				const to = placeSide(side, yaw);
				expect(low[to], `${side} at ${yaw}`).toBe(placed[to]);
				// And the edge is that side's line: no width across it.
				expect(to[0] === 'x' ? low.x1 - low.x0 : low.z1 - low.z0).toBe(0);
			}
	});

	for (const seed of SEEDS)
		it(`seed ${seed}: replaces whole lots, moving no street, prop or other building`, () => {
			const city = cityOf(seed);
			const ids = pickPrefabLots(city);
			expect(ids.length).toBeGreaterThan(0);
			expect(ids.length).toBeLessThanOrEqual(PREFAB.max);
			// Its own stream: the same picks every time, and none a depot.
			expect(pickPrefabLots(city)).toEqual(ids);
			for (const id of ids) expect(city.buildings[id]!.depot).toBeUndefined();
			const laid = withPrefabs(city, ids);
			expect(laid.streets).toBe(city.streets);
			expect(laid.buildings.length).toBe(city.buildings.length);
			laid.buildings.forEach((b, id) => {
				if (!ids.includes(id)) return expect(b).toBe(city.buildings[id]);
				expect(b.prefab).toBeDefined();
				expect(b.lot).toBe(city.buildings[id]!.lot);
				// Seated on the paving (#1500): its first part at its seat, none under it
				// (the parking garage's decks are slabs over its open storeys).
				expect(b.parts[0]!.y0).toBe(b.prefab!.y);
				expect(b.prefab!.y).toBeGreaterThan(0);
				for (const p of b.parts) {
					// On its lot, clear of its neighbours, under the girders.
					expect(within(p, b.lot)).toBe(true);
					expect(p.y0).toBeGreaterThanOrEqual(0);
					expect(p.y1).toBeLessThan(MAX_TOP);
				}
			});
			// Only what stood on or against the old buildings goes.
			const kept = new Set(laid.props);
			for (const p of city.props)
				if (!kept.has(p))
					expect(
						ids.some((id) =>
							within({ x0: p.x, x1: p.x, z0: p.z, z1: p.z }, city.buildings[id]!.lot)
						)
					).toBe(true);
		});

	it('is sealed: no street door, no inside, no stair through its roof', () => {
		const laid = withPrefabs(cityOf(5));
		const id = laid.buildings.findIndex((b) => b.prefab);
		const b = laid.buildings[id]!;
		expect(streetDoorsOf(laid, id)).toEqual([]);
		const inside = interiorFor(laid, id);
		expect(inside.floors).toEqual([]);
		expect(inside.roof).toBeNull();
		expect(roofHoles(laid.seed, id, b).every((h) => h === null)).toBe(true);
		// No neighbour opens a party doorway into it.
		laid.buildings.forEach((q, j) => {
			if (j === id || q.prefab) return;
			const l = q.lot;
			if (
				l.x0 > b.lot.x1 + 0.1 ||
				l.x1 < b.lot.x0 - 0.1 ||
				l.z0 > b.lot.z1 + 0.1 ||
				l.z1 < b.lot.z0 - 0.1
			)
				return;
			for (const d of streetDoorsOf(laid, j)) {
				const mx = (d.a[0] + d.b[0]) / 2 + d.out[0],
					mz = (d.a[1] + d.b[1]) / 2 + d.out[1];
				expect(within({ x0: mx, x1: mx, z0: mz, z1: mz }, b.lot), `door of ${j}`).toBe(false);
			}
		});
	});
});
