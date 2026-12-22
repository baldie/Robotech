// The checks behind depotStores.test (a seeded sample) and depotStores.sweep.test
// (every seed): the UN Spacy stores on each depot's apron (#1213).
import { expect } from 'vitest';
import { withDepots } from '../depot/depots';
import { GATHER_SLACK, reachOf } from './budget';
import { apronRoundel, BUNKER, bunkersOf, type Bunker } from './bunker';
import { apronFrame, DEPOT_STORES, depotStores, storeBoxes, type StorePiece } from './depotStores';
import { DEPOT_STORES as STORE_ITEMS, itemSize, itemTriangles } from './kits';
import { macrossCity } from './levels';
import type { CityLayout } from './layout';

/** Never on an apron: the outbreak and fortified-line pieces the spec keeps out (#1179, G3). */
const OFF_THEME = /zombie|quarantine|decon|barbed|hedgehog|spike|apc|hazard|watchtower|sandbag/i;

/** A store's footprint corners on plan, as drawn. */
function corners(p: StorePiece): [number, number][] {
	const { x, z, yaw, item } = p.placement;
	const [w, , d] = itemSize(item);
	const c = Math.cos(yaw),
		s = Math.sin(yaw);
	return [
		[-w / 2, -d / 2],
		[w / 2, -d / 2],
		[w / 2, d / 2],
		[-w / 2, d / 2]
	].map(([lx, lz]) => [x + lx! * c + lz! * s, z - lx! * s + lz! * c]);
}

/** A world point in the apron's frame: (u along the front, v in from it). */
function local(b: Bunker, x: number, z: number): { u: number; v: number } {
	const f = apronFrame(b);
	const o = f.at(0, 0),
		eu = f.at(1, 0),
		ev = f.at(0, 1);
	const dx = x - o.x,
		dz = z - o.z;
	return {
		u: dx * (eu.x - o.x) + dz * (eu.z - o.z),
		v: dx * (ev.x - o.x) + dz * (ev.z - o.z)
	};
}

/** The city as the game lays it with its depots. */
export function storeCity(seed: number): CityLayout {
	return withDepots(macrossCity(seed));
}

/** Every rule the stores keep, on one city. */
export function checkStores(seed: number): { aprons: number; pieces: number; masts: number } {
	const layout = storeCity(seed);
	const pieces = depotStores(layout);
	const bunkers = bunkersOf(layout);
	const hw = BUNKER.houseWidth / 2;
	const t = DEPOT_STORES;
	for (const { building, bunker: b } of bunkers) {
		const mine = pieces.filter((p) => p.building === building);
		const at = `city ${seed} depot ${building}`;
		// A depot reads as one: never a bare apron, never over its cap.
		expect(mine.length, at).toBeGreaterThanOrEqual(6);
		const triangles = mine.reduce((s, p) => s + itemTriangles(p.placement.item), 0);
		expect(triangles, at).toBeLessThanOrEqual(t.cap);
		// The flag pole by the blockhouse and the site office on every apron (the mast where the lot is wide enough).
		for (const id of ['flag', 'office'])
			expect(
				mine.some((p) => p.placement.item === `depotstores/${id}`),
				`${at} ${id}`
			).toBe(true);
		const mark = apronRoundel(b);
		const markLocal = local(b, mark.x, mark.z);
		const land = Math.max(t.landing, mark.r + t.landingPad);
		const f = apronFrame(b);
		const rects = mine.map((p) => {
			const cs = corners(p).map(([x, z]) => local(b, x, z));
			return {
				p,
				u0: Math.min(...cs.map((c) => c.u)),
				u1: Math.max(...cs.map((c) => c.u)),
				v0: Math.min(...cs.map((c) => c.v)),
				v1: Math.max(...cs.map((c) => c.v))
			};
		});
		for (const r of rects) {
			const what = `${at} ${r.p.placement.item}`;
			expect(OFF_THEME.test(r.p.placement.item), what).toBe(false);
			expect(STORE_ITEMS.includes(r.p.placement.item.slice(12) as never), what).toBe(true);
			// On its own lot.
			expect(r.u0, what).toBeGreaterThanOrEqual(-f.length / 2 - 1e-6);
			expect(r.u1, what).toBeLessThanOrEqual(f.length / 2 + 1e-6);
			expect(r.v0, what).toBeGreaterThanOrEqual(-1e-6);
			expect(r.v1, what).toBeLessThanOrEqual(f.depth + 1e-6);
			// Off the blockhouse, its blast door's front, and the roundel and its landing room.
			const flag = r.p.placement.item === 'depotstores/flag';
			const offHouse = r.u1 <= -hw || r.u0 >= hw || r.v0 >= BUNKER.houseDepth;
			expect(offHouse, `${what} on the blockhouse`).toBe(true);
			if (!flag) {
				const offFront =
					r.u1 <= -hw - t.frontSide || r.u0 >= hw + t.frontSide || r.v0 >= t.frontDeep;
				expect(offFront, `${what} before the blast door`).toBe(true);
			} else
				expect(Math.abs((r.u0 + r.u1) / 2), `${what} before the blast door`).toBeGreaterThan(hw);
			const offPad =
				r.u1 <= markLocal.u - land ||
				r.u0 >= markLocal.u + land ||
				r.v1 <= markLocal.v - land ||
				r.v0 >= markLocal.v + land;
			expect(offPad, `${what} on the landing room`).toBe(true);
		}
		// Never into each other.
		for (let i = 0; i < rects.length; i++)
			for (let j = i + 1; j < rects.length; j++) {
				const a = rects[i]!,
					c = rects[j]!;
				const apart = a.u1 <= c.u0 || c.u1 <= a.u0 || a.v1 <= c.v0 || c.v1 <= a.v0;
				expect(apart, `${at} ${a.p.placement.item} into ${c.p.placement.item}`).toBe(true);
			}
		// The big ones are solid; the small ones are kicked through.
		for (const p of mine)
			expect(storeBoxes(p).length > 0, `${at} ${p.placement.item}`).toBe(p.solid);
	}
	// At most two aprons' stores in reach of any eye (the spec's N4 budget): eyes on a grid round each apron.
	const reach = reachOf('depotstores/office', false) + GATHER_SLACK;
	const step = 20;
	for (const e of pieces.filter((p) => p.placement.item === 'depotstores/office'))
		for (let dx = -reach; dx <= reach; dx += step)
			for (let dz = -reach; dz <= reach; dz += step) {
				const x = e.placement.x + dx,
					z = e.placement.z + dz;
				const near = new Set(
					pieces
						.filter((p) => Math.hypot(p.placement.x - x, p.placement.z - z) < reach)
						.map((p) => p.building)
				);
				expect(
					near.size,
					`city ${seed} eye (${x.toFixed(0)}, ${z.toFixed(0)})`
				).toBeLessThanOrEqual(2);
			}
	const masts = pieces.filter((p) => p.placement.item === 'depotstores/mast').length;
	return { aprons: bunkers.length, pieces: pieces.length, masts };
}
