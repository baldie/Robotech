// The shop fixtures' checks (#1218), shared by the seeded sample
// (shopFit.test.ts) and the whole city on several seeds (shopFit.sweep.test.ts).
// Plain checks gathered into lists, one expect each at the end (#472).
import { cassetteSites, OWN_DESK } from '../cassette/sites';
import { shelvesOf } from '../onfoot/shelfGoods';
import type { Placement } from './dressing';
import { type Interior, type XZ } from './interior';
import { inShopUnits } from './shopUnits';
import { itemSize, itemTriangles } from './kits';
import type { CityLayout } from './layout';
import {
	drawnTriangles,
	floorArea,
	FLOOR_TRIANGLES,
	furnishOfficeFloor,
	overlaps,
	siteOf,
	type Footprint
} from './office';
import {
	CUP_SHELF,
	FIXTURE_ITEMS,
	fitOf,
	fixtureItem,
	footprintOf,
	inUnit,
	laneOf,
	LONG_FIXTURES,
	SHOP_FITS,
	shopFitOf,
	shopZones
} from './shopFit';
import { obstacle, walkable } from './walkable.checks';

export interface FitTally {
	/** Shop floors seen, and those with fixtures. */
	floors: number;
	fitted: number;
	/** Fixtures placed, by item. */
	items: Map<string, number>;
	/** Kinds seen that got their first piece at least once. */
	kinds: Set<string>;
}

export const newTally = (): FitTally => ({
	floors: 0,
	fitted: 0,
	items: new Map(),
	kinds: new Set()
});

/** Every check on one building's fixtures; problems pushed onto `bad`. */
export function checkShopFit(
	layout: CityLayout,
	inside: Interior,
	bad: string[],
	tally: FitTally
): void {
	const known = new Set(FIXTURE_ITEMS);
	inside.floors.forEach((floor, k) => {
		const fit = shopFitOf(inside, k);
		const at = `seed ${layout.seed} building ${inside.id} floor ${k}`;
		// Only the street floor's, and only under a shop's sign (#1487: a lobby's too).
		if (k > 0 || (floor.plan !== 'shops' && floor.plan !== 'lobby') || inside.shop === undefined) {
			if (fit.length) bad.push(`${at}: ${fit.length} fixtures off a shop floor`);
			return;
		}
		tally.floors++;
		if (fit.length) tally.fitted++;
		if (!fitOf(inside.shop).length && fit.length)
			bad.push(`${at}: ${inside.shop} keeps its own dressing, but has ${fit.length} fixtures`);
		const first = fitOf(inside.shop)[0];
		const firsts = first ? [first.item, ...(first.or ? [first.or] : [])].map(fixtureItem) : [];
		if (fit.some((p) => firsts.includes(p.item))) tally.kinds.add(inside.shop);
		const site = siteOf(inside, floor);
		// Its units, and the open floor behind its other signed sides (#1487).
		const units = shopZones(inside, k);
		const lanes = units.map(laneOf);
		const walled = units.filter((u) => !u.open);
		const office = furnishOfficeFloor(inside, k).filter((p) => obstacle(p, floor));
		const foot = (p: Placement) => footprintOf(p.item, p.x, p.z, p.yaw);
		for (const [i, p] of fit.entries()) {
			tally.items.set(p.item, (tally.items.get(p.item) ?? 0) + 1);
			if (!known.has(p.item)) bad.push(`${at}: ${p.item} is not a shop fixture`);
			// Cafe Rosa's cup shelf (#1313) hangs on the wall behind its counter, the rest stand.
			const hung = p.item === CUP_SHELF.item;
			const y = floor.y + (hung ? CUP_SHELF.hang : 0);
			if (p.y !== y) bad.push(`${at}: ${p.item} at y ${p.y}, not on its floor`);
			const f = foot(p);
			if (hung) {
				if (!fit.some((q) => shelfBehind(p, q))) bad.push(`${at}: a cup shelf behind no counter`);
				// Clear of every doorway it hangs by: nothing across a door.
				for (const w of site.walls)
					for (const g of w.gaps) {
						const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
						const m = (g.from + g.to) / 2 / l;
						const door: Footprint = {
							c: [w.a[0] + (w.b[0] - w.a[0]) * m, w.a[1] + (w.b[1] - w.a[1]) * m],
							u: [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l],
							hw: (g.to - g.from) / 2,
							hd: 0.5
						};
						if (overlaps(door, f)) bad.push(`${at}: a cup shelf across a doorway`);
					}
				if (!units.some((u) => inUnit(u, f))) bad.push(`${at}: a cup shelf in no unit`);
				continue;
			}
			// In a unit, out of its lane from the street door to the back door.
			const unit = units.findIndex((u) => {
				const q: XZ = [p.x - u.door[0], p.z - u.door[1]];
				const s = q[0] * u.u[0] + q[1] * u.u[1],
					v = q[0] * u.n[0] + q[1] * u.n[1];
				return s > u.left && s < u.right && v > 0 && v < u.depth;
			});
			if (unit < 0) bad.push(`${at}: ${p.item} in no shop unit or signed front`);
			// A walled unit's piece is behind its walls from an open front's lane (#1487).
			const walledIn = inShopUnits(walled, p.x, p.z);
			for (const [j, lane] of lanes.entries())
				if ((!walledIn || !units[j]!.open) && overlaps(lane, f))
					bad.push(`${at}: ${p.item} in a door-to-door lane`);
			// Clear of every doorway's disc, the street door's 3.5 m included, the spine and the core.
			for (const d of site.discs) {
				const q: XZ = [d.c[0] - f.c[0], d.c[1] - f.c[1]];
				const n: XZ = [-f.u[1], f.u[0]];
				const qx = Math.max(0, Math.abs(q[0] * f.u[0] + q[1] * f.u[1]) - f.hw),
					qz = Math.max(0, Math.abs(q[0] * n[0] + q[1] * n[1]) - f.hd);
				if (Math.hypot(qx, qz) < d.r - 0.01) bad.push(`${at}: ${p.item} in a doorway's room`);
			}
			for (const o of office)
				if (overlaps(foot(o), f)) bad.push(`${at}: ${p.item} on the office's ${o.item}`);
			for (const q of fit.slice(i + 1))
				if (q.item !== CUP_SHELF.item && overlaps(foot(q), f))
					bad.push(`${at}: ${p.item} on ${q.item}`);
			for (const s of shelvesOf(inside, k))
				if (overlaps(foot(s), f)) bad.push(`${at}: ${p.item} on #1061's shelf`);
		}
		// The furnished-floor line: fixtures never take a floor past it.
		const area = floorArea(floor.outline);
		const officeTris = furnishOfficeFloor(inside, k).reduce(
			(t, p) => t + drawnTriangles(p.item, area),
			0
		);
		const fitTris = fit.reduce((t, p) => t + itemTriangles(p.item), 0);
		if (fitTris > 0 && officeTris + fitTris > FLOOR_TRIANGLES)
			bad.push(`${at}: ${officeTris} + ${fitTris} triangles over ${FLOOR_TRIANGLES}`);
		// Every door reaches the stair as it did without them, shelves and all.
		if (!fit.length) return;
		const placed = [...furnishOfficeFloor(inside, k), ...shelvesOf(inside, k)];
		const bare = walkable(inside, k, placed);
		const full = walkable(inside, k, [...placed, ...fit]);
		const bareSeen = bare.reach(bare.near(inside.stair.door));
		const fullSeen = full.reach(full.near(inside.stair.door));
		// Every street door too (#1487): an open front's fixtures stand in the lobby's way in.
		const streetPts = inside.doors
			.filter((d) => d.street && d.party === undefined && !d.onto)
			.map((d): XZ => {
				const ol = Math.hypot(d.out[0], d.out[1]) || 1;
				return [
					(d.a[0] + d.b[0]) / 2 - (d.out[0] / ol) * 0.6,
					(d.a[1] + d.b[1]) / 2 - (d.out[1] / ol) * 0.6
				];
			});
		for (const q of streetPts) {
			const b = bare.near(q);
			if (b < 0 || !bareSeen[b]) continue;
			const f = full.near(q);
			if (!(f >= 0 && fullSeen[f] === 1))
				bad.push(`${at}: street door at ${q} cut off from the stair`);
		}
		for (const u of units) {
			if (u.open) continue;
			const pts: XZ[] = [
				[u.door[0] + u.n[0] * 0.6, u.door[1] + u.n[1] * 0.6],
				...[-0.6, 0.6].map((o): XZ => [
					u.door[0] + u.n[0] * (u.depth + o) + u.u[0] * u.backDoor,
					u.door[1] + u.n[1] * (u.depth + o) + u.u[1] * u.backDoor
				])
			];
			for (const q of pts) {
				const b = bare.near(q);
				if (b < 0 || !bareSeen[b]) continue;
				const f = full.near(q);
				if (!(f >= 0 && fullSeen[f] === 1)) bad.push(`${at}: door at ${q} cut off from the stair`);
			}
		}
	});
}

/**
 * Is cup shelf `p` (#1313) on the wall behind counter `q`: square with it,
 * behind its back, no farther than `CUP_SHELF.reach` and overlapping it along the wall?
 */
export function shelfBehind(p: Placement, q: Placement): boolean {
	if (q.item !== CUP_SHELF.over || Math.abs(q.yaw - p.yaw) > 1e-6) return false;
	const front: XZ = [Math.sin(p.yaw), Math.cos(p.yaw)];
	const along: XZ = [Math.cos(p.yaw), -Math.sin(p.yaw)];
	const d: XZ = [q.x - p.x, q.z - p.z];
	const [cw, , cd] = itemSize(q.item);
	const [sw, , sd] = itemSize(p.item);
	const gap = d[0] * front[0] + d[1] * front[1] - cd / 2 - sd / 2;
	const side = Math.abs(d[0] * along[0] + d[1] * along[1]);
	return gap > -0.01 && gap < CUP_SHELF.reach + 0.2 && side < (cw + sw) / 2;
}

/** The cassette's shops keep their desk clear (#655): no fixture on it. */
export function checkCassetteDesks(
	layout: CityLayout,
	interior: (id: number) => Interior,
	bad: string[]
): void {
	const sites = cassetteSites(layout);
	if (!sites) return;
	for (const shop of [...sites.stores, ...sites.stereos]) {
		const desk = footprintOf(OWN_DESK, shop.at.x, shop.at.z, shop.yaw);
		for (const p of shopFitOf(interior(shop.building), 0))
			if (overlaps(footprintOf(p.item, p.x, p.z, p.yaw), desk, 0.6))
				bad.push(`seed ${layout.seed} building ${shop.building}: ${p.item} on the cassette's desk`);
	}
}

/**
 * Every kind's fit names only the kit's items, each smaller than a 6 m unit,
 * or (#1313) a long venue piece under 12 m with a stand-in that is.
 */
export function checkFits(bad: string[]): void {
	for (const [kind, fit] of Object.entries(SHOP_FITS))
		for (const piece of fit) {
			const [w, , d] = itemSize(fixtureItem(piece.item));
			const long = LONG_FIXTURES.has(piece.item);
			if (!(w > 0 && d > 0 && w < (long ? 12 : 6) && d < 6))
				bad.push(`${kind}: ${piece.item} ${w} x ${d}`);
			if (long) {
				const [ow, , od] = piece.or ? itemSize(fixtureItem(piece.or)) : [0, 0, 0];
				if (!(ow > 0 && ow < 6 && od < 6)) bad.push(`${kind}: ${piece.item} has no stand-in`);
			}
			if (piece.count[0] > piece.count[1]) bad.push(`${kind}: ${piece.item} count`);
		}
}
