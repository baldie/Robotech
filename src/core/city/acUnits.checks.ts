// Air conditioners on the walls (#1060): the checks behind acUnits.test.ts (a
// seeded sample) and acUnits.sweep.test.ts (every seed of the sweep). Every
// unit, on every kind of building it can hang on (each archetype, part shape
// and punched-window facade): under a real pane, flush on its wall, clear of
// every story place and every building, with clear air down to where it lands;
// only on short, squarish buildings (#1083: no high rise, nothing round or cut,
// no slender slab); and when its building is badly hurt, it falls from its wall to the floor
// under it, lies there crushed, and goes with the building when it comes down.
import { expect } from 'vitest';
import { floorIndex, type FloorIndex } from '../collision/floor';
import { pastChamfer } from '../collision/proxy';
import { cityWorld, landBoxes } from '../world/city';
import { partBox } from '../world/structure';
import {
	AC_UNITS,
	AcUnits,
	acUnits,
	fallPose,
	holdsUnits,
	keepOuts,
	writeAcUnit,
	type AcUnit,
	type Extent
} from './acUnits';
import { allShops, cassetteSites } from '../cassette/sites';
import { windowRects } from './facade';
import { itemSize } from './kits';
import type { CityLayout } from './layout';
import { macrossCity } from './levels';
import { facetsOf, wallTopAt } from './stairFrame';

export interface AcCity {
	readonly layout: CityLayout;
	readonly floor: FloorIndex;
	readonly desktop: readonly AcUnit[];
	readonly lowPower: readonly AcUnit[];
}

export function acCity(seed: number): AcCity {
	const layout = macrossCity(seed);
	const floor = floorIndex(landBoxes(cityWorld(layout)));
	return {
		layout,
		floor,
		desktop: acUnits(layout, floor, { lowPower: false }),
		lowPower: acUnits(layout, floor, { lowPower: true })
	};
}

/** A unit's kind of building: its archetype, its part's shape and its facade. */
export const kindOf = (layout: CityLayout, u: Pick<AcUnit, 'building' | 'part'>): string => {
	const b = layout.buildings[u.building]!;
	const p = b.parts[u.part]!;
	return `${b.archetype}/${p.shape}/${p.facade}`;
};

/**
 * Every kind of building in the city that has a part units can hang on. Not
 * Minmei's shops' (#1482): a sloped roof under a shop's billboard is flattened
 * (#893), which makes a kind of its own (a wedge's part a box) found on that
 * one building, so whether it holds units is that building's draw, not a kind's.
 */
export function kindsThatHold(layout: CityLayout): Set<string> {
	const out = new Set<string>();
	const sites = cassetteSites(layout);
	const shops = new Set(sites ? allShops(sites).map((s) => s.building) : []);
	layout.buildings.forEach((b, building) =>
		b.parts.forEach((_, part) => {
			if (shops.has(building)) return;
			if (holdsUnits(layout, building, part)) out.add(kindOf(layout, { building, part }));
		})
	);
	return out;
}

const [W, H, D] = itemSize(AC_UNITS.item);

/** The unit's box: on plan, as it hangs, a hair in from its faces. */
function unitBox(u: AcUnit, shrink = 0.005): Extent {
	const { x, y, z } = u.placement;
	const t: [number, number] = [-u.out[1], u.out[0]];
	const hx = Math.abs(t[0]) * (W / 2) + Math.abs(u.out[0]) * (D / 2) - shrink;
	const hz = Math.abs(t[1]) * (W / 2) + Math.abs(u.out[1]) * (D / 2) - shrink;
	return { x0: x - hx, x1: x + hx, y0: y + shrink, y1: y + H - shrink, z0: z - hz, z1: z + hz };
}

const meets = (a: Extent, b: Extent) =>
	a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0 && a.z0 < b.z1 && a.z1 > b.z0;

/** Every unit where it should hang: the whole city's list, one tier. */
export function expectHung(city: AcCity, units: readonly AcUnit[], lowPower: boolean): void {
	const { layout, floor } = city;
	const avoid = keepOuts(layout);
	// Every building part as a box, bucketed on plan, so each unit asks only its neighbours.
	const CELL = 32;
	const cellKey = (cx: number, cz: number) => `${cx},${cz}`;
	const grid = new Map<string, { building: number; part: number }[]>();
	layout.buildings.forEach((ob, building) =>
		ob.parts.forEach((q, part) => {
			for (let cx = Math.floor(q.x0 / CELL); cx <= Math.floor(q.x1 / CELL); cx++)
				for (let cz = Math.floor(q.z0 / CELL); cz <= Math.floor(q.z1 / CELL); cz++) {
					const k = cellKey(cx, cz);
					const list = grid.get(k);
					if (list) list.push({ building, part });
					else grid.set(k, [{ building, part }]);
				}
		})
	);
	const most = lowPower ? AC_UNITS.perFace.lowPower : AC_UNITS.perFace.desktop;
	const perWall = new Map<string, number>();
	for (const u of units) {
		const at = `${kindOf(layout, u)} building ${u.building} part ${u.part} wall ${u.face}`;
		const b = layout.buildings[u.building]!;
		const p = b.parts[u.part]!;
		expect(holdsUnits(layout, u.building, u.part), at).toBe(true);
		const wall = `${u.building}.${u.part}.${u.face}`;
		perWall.set(wall, (perWall.get(wall) ?? 0) + 1);
		const f = facetsOf(p, () => false)[u.face]!;
		const length = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
		const along: [number, number] = [(f.b[0] - f.a[0]) / length, (f.b[1] - f.a[1]) / length];
		const { x, y, z, yaw } = u.placement;
		// Flush on its wall, facing out of it.
		const off = (x - f.a[0]) * f.out[0] + (z - f.a[1]) * f.out[1];
		expect(off, at).toBeCloseTo(AC_UNITS.off + D / 2, 6);
		expect(Math.sin(yaw), at).toBeCloseTo(f.out[0], 6);
		expect(Math.cos(yaw), at).toBeCloseTo(f.out[1], 6);
		const s = (x - f.a[0]) * along[0] + (z - f.a[1]) * along[1];
		expect(s - W / 2, at).toBeGreaterThanOrEqual(-1e-6);
		expect(s + W / 2, at).toBeLessThanOrEqual(length + 1e-6);
		// Under a real pane of its facade: the pane spans it, its sill just over its top.
		const ground = Math.min(...b.parts.map((q) => q.y0));
		const top = f.faceTop - ground;
		const panes = windowRects(p.facade, p.shops, f.u0, f.u0 + length, 0, top, top, false, f.uEnd);
		const sill = y + H + AC_UNITS.gap - ground;
		const pane = panes.find(
			(r) =>
				Math.abs(r.y0 - sill) < 1e-6 &&
				(r.u0 - f.u0) / f.uScale <= s - W / 2 + 1e-6 &&
				(r.u1 - f.u0) / f.uScale >= s + W / 2 - 1e-6
		);
		expect(pane, `${at}: no pane over it`).toBeDefined();
		expect(y - ground, at).toBeGreaterThanOrEqual(AC_UNITS.minFoot - 1e-6);
		// Clear of every story place and door up a storey.
		const box = unitBox(u);
		const blocked = avoid.find((e) => meets(box, e));
		expect(blocked, `${at}: in front of a story place`).toBeUndefined();
		// Inside no building, its own or another.
		const near = new Set<{ building: number; part: number }>();
		for (let cx = Math.floor(box.x0 / CELL); cx <= Math.floor(box.x1 / CELL); cx++)
			for (let cz = Math.floor(box.z0 / CELL); cz <= Math.floor(box.z1 / CELL); cz++)
				for (const e of grid.get(cellKey(cx, cz)) ?? []) near.add(e);
		const inside = [...near].find(({ building: oi, part: qi }) => {
			if (oi === u.building && qi === u.part) return false;
			const q = layout.buildings[oi]!.parts[qi]!;
			// A wedge's roof slants (#437): its top over the unit, not its highest edge.
			const top = Math.max(
				...[box.x0, box.x1].flatMap((cx) => [box.z0, box.z1].map((cz) => wallTopAt(q, cx, cz)))
			);
			if (!meets(box, { x0: q.x0, x1: q.x1, y0: q.y0, y1: top, z0: q.z0, z1: q.z1 })) return false;
			// Angled corners (#3353): in it only if some corner of the unit is inside the cut's face.
			const solid = partBox(q);
			return [box.x0, box.x1].some((cx) =>
				[box.z0, box.z1].some((cz) => !pastChamfer(solid, cx - solid.center.x, cz - solid.center.z))
			);
		});
		expect(inside, `${at}: inside a building`).toBeUndefined();
		// Clear air down to the floor it lands on, a real fall below it.
		expect(u.rest.y, at).toBeLessThanOrEqual(y - AC_UNITS.minDrop + 1e-6);
		// The highest floor under its footprint: it rests on that, nothing over it.
		const t: [number, number] = [-u.out[1], u.out[0]];
		const under = [[0, 0], ...[-1, 1].flatMap((a) => [-1, 1].map((b) => [a, b]))].map(([a, b]) =>
			floor.below(
				u.rest.x + t[0] * (W / 2) * a! + u.out[0] * (D / 2) * b!,
				u.rest.y + 0.05,
				u.rest.z + t[1] * (W / 2) * a! + u.out[1] * (D / 2) * b!
			)
		);
		expect(Math.max(...under), at).toBeCloseTo(u.rest.y, 6);
		expect(floor.below(x, y - 1e-3, z), at).toBeLessThanOrEqual(y - AC_UNITS.minDrop + 1e-6);
		// It lands out from its wall, never back toward it, at most its drift away.
		const out = (u.rest.x - x) * f.out[0] + (u.rest.z - z) * f.out[1];
		expect(out, at).toBeGreaterThanOrEqual(-1e-6);
		expect(out, at).toBeLessThanOrEqual(AC_UNITS.drift[1] + 1e-6);
	}
	for (const [wall, n] of perWall) expect(n, wall).toBeLessThanOrEqual(most);
}

/** The matrix's lowest and highest corner of the unit's box (row-major, kitView instanceMatrix). */
function heights(m: Float32Array): { low: number; high: number } {
	let low = Infinity,
		high = -Infinity;
	for (const x of [-W / 2, W / 2])
		for (const y of [0, H])
			for (const z of [-D / 2, D / 2]) {
				const wy = x * m[1]! + y * m[5]! + z * m[9]! + m[13]!;
				low = Math.min(low, wy);
				high = Math.max(high, wy);
			}
	return { low, high };
}

/**
 * One building of each kind badly hurt, by a hit on one of its walls: that
 * wall's units let go, nearest the hit first, inside the spread; each falls
 * from its wall to the floor under it and lies crushed there; when the
 * building comes down, its units still up go with it; a new run hangs them all
 * again.
 */
export function expectFalls(city: AcCity): void {
	const { layout } = city;
	const done = new Set<string>();
	for (const first of city.desktop) {
		const kind = kindOf(layout, first);
		if (done.has(kind)) continue;
		done.add(kind);
		const at = `${kind} building ${first.building}`;
		const units = new AcUnits(layout, city.desktop);
		const hit = { x: first.placement.x, y: first.placement.y, z: first.placement.z };
		const now = 10;
		const n = units.wound(first.building, hit, now);
		const wall = units
			.of(first.building)
			.filter((u) => u.part === first.part && u.face === first.face);
		expect(n, at).toBe(wall.length);
		// Only that wall's.
		for (const u of units.of(first.building)) expect(!!units.stateOf(u), at).toBe(wall.includes(u));
		// Nearest the hit first, all inside the spread.
		const starts = wall
			.map((u) => ({ u, s: units.stateOf(u)!.at }))
			.sort((a, b) => a.s - b.s)
			.map((e) => e.u);
		const dist = (u: AcUnit) => Math.hypot(u.placement.x - hit.x, u.placement.z - hit.z);
		for (let i = 1; i < starts.length; i++)
			expect(dist(starts[i]!), at).toBeGreaterThanOrEqual(dist(starts[i - 1]!) - 1e-9);
		for (const u of wall) {
			const s = units.stateOf(u)!;
			expect(s.at, at).toBeGreaterThanOrEqual(now + AC_UNITS.firstS);
			expect(s.at, at).toBeLessThanOrEqual(now + AC_UNITS.spreadS + AC_UNITS.jitterS);
			expect(s.lands, at).toBeGreaterThan(s.at);
		}
		const m = new Float32Array(16);
		for (const u of wall) {
			const s = units.stateOf(u)!;
			// Hung as placed until it lets go.
			expect(writeAcUnit(m, 0, units, u, s.at - 0.01), at).toBe(false);
			// Mid-fall: between its wall and the floor, out no further than it lands.
			const mid = fallPose(u, s, (s.at + s.lands) / 2)!;
			expect(mid.centre.y, at).toBeLessThan(u.placement.y + H / 2);
			expect(mid.centre.y, at).toBeGreaterThan(u.rest.y);
			// At rest: on the floor under it, crushed to its flat share of its depth.
			expect(writeAcUnit(m, 0, units, u, s.lands + 5), at).toBe(true);
			const { low, high } = heights(m);
			expect(low, at).toBeCloseTo(u.rest.y, 2);
			expect(high - low, at).toBeLessThan(D * s.flat + 0.2);
			expect(high - low, at).toBeGreaterThan(D * s.flat * 0.8);
		}
		// Heard landing once each, in the order they land.
		const heard = units.landed(Infinity);
		expect(new Set(heard).size, at).toBe(wall.length);
		expect(units.landed(Infinity), at).toEqual([]);
		// It comes down: its units still on its walls go with it, written at no size.
		units.fell(first.building);
		for (const u of units.of(first.building))
			if (!units.stateOf(u)) {
				expect(units.isGone(u), at).toBe(true);
				expect(writeAcUnit(m, 0, units, u, 100), at).toBe(true);
				expect(Math.hypot(m[0]!, m[5]!, m[10]!), at).toBe(0);
			}
		// A new run: all back on the walls.
		units.reset();
		for (const u of units.of(first.building)) {
			expect(units.stateOf(u), at).toBeUndefined();
			expect(units.isGone(u), at).toBe(false);
		}
	}
	// Every kind that holds units fell somewhere.
	for (const kind of new Set(city.desktop.map((u) => kindOf(layout, u))))
		expect(done.has(kind), kind).toBe(true);
}

/**
 * No unit on a building that is not short and squarish (#1083), over every
 * building of the city, whatever its kind: none with a cylinder or chamfered
 * part (a round or many-sided plan), none taller than `maxHeight` over its
 * ground, none on a footprint longer than `maxAspect` times its width.
 * Measured from the layout itself, not through `holdsUnits`.
 */
export function expectShortAndSquare(city: AcCity, units: readonly AcUnit[]): void {
	const { layout } = city;
	const held = new Set(units.map((u) => u.building));
	layout.buildings.forEach((b, building) => {
		if (!held.has(building)) return;
		const at = `${b.archetype} building ${building}`;
		for (const p of b.parts) expect(p.shape, `${at}: a round or cut part`).toMatch(/^(box|wedge)$/);
		const ground = Math.min(...b.parts.map((q) => q.y0));
		const top = Math.max(...b.parts.map((q) => q.y1));
		expect(top - ground, `${at}: too tall`).toBeLessThanOrEqual(AC_UNITS.maxHeight + 1e-6);
		const w = Math.max(...b.parts.map((q) => q.x1)) - Math.min(...b.parts.map((q) => q.x0));
		const d = Math.max(...b.parts.map((q) => q.z1)) - Math.min(...b.parts.map((q) => q.z0));
		expect(Math.max(w, d) / Math.min(w, d), `${at}: a slender slab`).toBeLessThanOrEqual(
			AC_UNITS.maxAspect + 1e-6
		);
	});
}
