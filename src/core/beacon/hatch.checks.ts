// The hatch site rule (#1030), shared by two test files (#472):
//
//   hatch.test.ts         a sample of seeds, in `npm run ci:fast`;
//   hatch.sweep.test.ts   many seeds, with and without the tunnel, the exhaustive sweep.
//
// And the props cleared off it (#1129, #3077, hatchPropChecks), the same way.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { obbOverlap } from '../city/evacuation';
import { isCar, itemSize } from '../city/kits';
import { endDoors, endDoorSolids } from '../city/endDoors';
import { holdWalls } from '../city/holdDress';
import { CITY, type CityLayout } from '../city/layout';
import { macrossCity } from '../city/levels';
import { mouthRects } from '../city/tunnel';
import { BEACON } from './beacon';
import type { Box } from '../collision/proxy';
import { rotateVector } from '../math';
import { cityWorld } from '../world/city';
import { LAYER } from '../world/layers';
import { placementCity } from '../world/placers';
import { FOE_BODIES } from '../foes/bodies';
import {
	HATCH,
	hatchBlocked,
	hatchObstacles,
	hatchSites,
	pickHatch,
	propsOnHatch,
	type HatchSite
} from './hatch';

/** Beacon spots across the city: where a roof might be. */
const SPOTS = [
	{ x: 0, y: 20, z: 0 },
	{ x: -800, y: 20, z: -400 },
	{ x: 800, y: 20, z: 400 },
	{ x: -900, y: 20, z: 450 },
	{ x: 600, y: 20, z: -500 }
];

/** What the hold's edge is on plan, at street level (#3134): its walls, pilasters, hull and dressing, and its closed doors. */
function holdEdge(city: CityLayout): Parameters<typeof obbOverlap>[0][] {
	const solid = cityWorld(city)
		.boxes.filter(({ box: b, layers }) => {
			const y0 = b.center.y - b.half.y,
				y1 = b.center.y + b.half.y;
			// The walls, the pilasters and the hull alone stand from the street to the ceiling.
			if (layers & (LAYER.HOLD | LAYER.STRUCTURE)) return y0 <= 0 && y1 >= CITY.ceiling;
			return !!(layers & LAYER.HOLD_DRESS) && y0 < HATCH.overhead;
		})
		.map(({ box: b }) => ({
			x: b.center.x,
			z: b.center.z,
			yaw: 2 * Math.atan2(b.orientation.y, b.orientation.w),
			hw: b.half.x,
			hd: b.half.z
		}));
	const walls = holdWalls();
	const doors = endDoorSolids(walls, endDoors(city, walls))
		.filter((e) => e.y0 < HATCH.overhead)
		.map((e) => ({
			x: (e.x0 + e.x1) / 2,
			z: (e.z0 + e.z1) / 2,
			yaw: 0,
			hw: (e.x1 - e.x0) / 2,
			hd: (e.z1 - e.z0) / 2
		}));
	expect(solid.length).toBeGreaterThan(4);
	expect(doors.length).toBeGreaterThan(0);
	return [...solid, ...doors];
}

/**
 * What is built on the street of `city` (#3166), on plan: every box of its world that
 * stands below `overhead`, whatever built it, and the tunnel's open mouths. Not the
 * hold's slabs, the raised ground or the cars, which `propsOnHatch` takes away.
 */
function builtOnStreet(city: CityLayout) {
	const boxes = cityWorld(city)
		.boxes.filter(
			({ box: b, layers }) =>
				!(layers & (LAYER.HOLD | LAYER.GROUND | LAYER.CAR)) &&
				b.center.y - b.half.y < HATCH.overhead &&
				b.center.y + b.half.y > 0
		)
		.map(({ box: b }) => ({
			x: b.center.x,
			z: b.center.z,
			yaw: 2 * Math.atan2(b.orientation.y, b.orientation.w),
			hw: b.half.x,
			hd: b.half.z
		}));
	const mouths = (city.tunnel ? mouthRects(city.tunnel) : []).map((r) => ({
		x: (r.x0 + r.x1) / 2,
		z: (r.z0 + r.z1) / 2,
		yaw: 0,
		hw: (r.x1 - r.x0) / 2,
		hd: (r.z1 - r.z0) / 2
	}));
	// Among them, every gantry's posts: the bug's own.
	for (const g of city.gantries)
		for (const z of g.posts)
			expect(boxes.some((b) => b.x === (g.x0 + g.x1) / 2 && Math.abs(b.z - z) < 1e-6)).toBe(true);
	return [...boxes, ...mouths];
}

export function hatchChecks(seeds: readonly number[], tunnel: readonly boolean[] = [false]) {
	for (const seed of seeds)
		for (const t of tunnel) {
			const city = macrossCity(seed, { tunnel: t });
			const sites = hatchSites(city);
			it(`city ${seed}${t ? ' (tunnel)' : ''}: plenty of sites, each with its lift footprint clear`, () => {
				expect(sites.length).toBeGreaterThan(50);
				const obstacles = hatchObstacles(city);
				// The lift footprint: the Monster's 24 m by 22.1 m, turned any way.
				const reach = Math.hypot(24 / 2, 22.1 / 2);
				expect(HATCH.clear).toBeGreaterThan(reach);
				const bad: string[] = [];
				for (const s of sites) {
					if (s.at.y !== 0) bad.push(`${s.at.x},${s.at.z}: off the street`);
					let gap = Infinity;
					for (const r of obstacles) {
						const dx = Math.max(r.x0 - s.at.x, 0, s.at.x - r.x1);
						const dz = Math.max(r.z0 - s.at.z, 0, s.at.z - r.z1);
						gap = Math.min(gap, Math.hypot(dx, dz));
					}
					if (gap < HATCH.clear) bad.push(`${s.at.x},${s.at.z}: ${gap.toFixed(1)} m clear`);
					// On a grid street.
					const on = city.streets.some(
						(st) => Math.abs((st.axis === 'z' ? s.at.x : s.at.z) - st.at) < 1e-6
					);
					if (!on) bad.push(`${s.at.x},${s.at.z}: on no street`);
				}
				expect(bad).toEqual([]);
			});
			it(`city ${seed}${t ? ' (tunnel)' : ''}: no opening or door in the hold's walls, end doors or hull (#3134)`, () => {
				const edge = holdEdge(city);
				const bad = sites.filter((s) => edge.some((b) => underDoors(s, b)));
				expect(bad.map((s) => spot(s.at))).toEqual([]);
			});
			it(`city ${seed}${t ? ' (tunnel)' : ''}: nothing built on the street in an opening or a door's way (#3166)`, () => {
				const built = builtOnStreet(city);
				const bad = sites.filter((s) => built.some((b) => underDoors(s, b)));
				expect(bad.map((s) => spot(s.at))).toEqual([]);
			});
			it(`city ${seed}${t ? ' (tunnel)' : ''}: the pick is far from the beacon, outside its marks`, () => {
				for (const at of SPOTS) {
					const h = pickHatch(sites, at);
					expect(h).not.toBeNull();
					const d = Math.hypot(h!.at.x - at.x, h!.at.z - at.z);
					expect(d).toBeGreaterThanOrEqual(HATCH.min);
					expect(d).toBeGreaterThan(BEACON.markRadius + 100);
					// The same city, the same pick.
					expect(pickHatch(hatchSites(city), at)).toEqual(h);
				}
			});
			it(`city ${seed}${t ? ' (tunnel)' : ''}: a foe on the pick moves it to a site clear of foes (#1181)`, () => {
				for (const at of SPOTS) {
					const h = pickHatch(sites, at)!;
					// A foe standing on the hatch's rim, then one either side of it as well.
					const foes = [
						{ x: h.at.x + HATCH.clear, y: 9, z: h.at.z },
						{ x: h.at.x - HATCH.clear - HATCH.foeClear / 2, y: 9, z: h.at.z },
						{ x: h.at.x, y: 9, z: h.at.z + HATCH.clear + HATCH.foeClear - 1 }
					];
					for (let n = 1; n <= foes.length; n++) {
						const near = foes.slice(0, n);
						const moved = pickHatch(sites, at, near);
						expect(moved).not.toBeNull();
						expect(moved).not.toEqual(h);
						expect(hatchBlocked(moved!, near)).toBe(false);
						for (const f of near)
							expect(Math.hypot(f.x - moved!.at.x, f.z - moved!.at.z)).toBeGreaterThanOrEqual(
								HATCH.clear + HATCH.foeClear
							);
						const d = Math.hypot(moved!.at.x - at.x, moved!.at.z - at.z);
						expect(d).toBeGreaterThanOrEqual(HATCH.min);
						expect(d).toBeLessThanOrEqual(HATCH.max);
					}
					// Foes far off from every site change nothing.
					expect(pickHatch(sites, at, [{ x: 1e5, y: 0, z: 1e5 }])).toEqual(h);
				}
			});
		}
}

/**
 * The foe clear radius (#1181) keeps every kind of foe off the lift's rim:
 * each model's body (the Regult, the Glaug, the power armour), turned any
 * way, with a few metres to spare.
 */
export function hatchFoeClearChecks() {
	for (const [model, parts] of Object.entries(FOE_BODIES))
		it(`a ${model} at the clear radius stands well off the footprint`, () => {
			const reach = Math.max(
				...parts.map((p) => Math.hypot(p.center.x, p.center.z) + Math.hypot(p.half.x, p.half.z))
			);
			expect(HATCH.foeClear - reach).toBeGreaterThanOrEqual(8);
		});
}

/** How far (x, z) is from a box on plan: 0 over it. The box turns about +y only. */
function planGap(b: Box, x: number, z: number): number {
	const q = b.orientation;
	const local = rotateVector(
		{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
		{
			x: x - b.center.x,
			y: 0,
			z: z - b.center.z
		}
	);
	return Math.hypot(
		Math.max(Math.abs(local.x) - b.half.x, 0),
		Math.max(Math.abs(local.z) - b.half.z, 0)
	);
}

const spot = (p: { x: number; z: number }) => `${p.x.toFixed(3)},${p.z.toFixed(3)}`;

/** Whether a box on plan reaches over `site`'s opening or its doors slid open, past `clear`. */
const underDoors = (site: HatchSite, b: Parameters<typeof obbOverlap>[0]) =>
	obbOverlap({ ...site.at, yaw: site.yaw, hw: HATCH.wide / 2, hd: HATCH.long }, b);

/**
 * The props on the hatch (#1129, #3077), city by city. What `propsOnHatch`
 * takes of the cars the city draws (the parked ones and the evacuation's
 * jams) is exactly those whose collision box (core/world/city) reaches onto
 * the lift's footprint or under the doors; and once it has taken its props,
 * of every kind, no part of one stands over the opening or its doors. For each
 * beacon spot's picked hatch (with `picksHaveCars`, some of them with cars on
 * it), and with `everySite`, at every site, where both kinds must turn up.
 */
export function hatchPropChecks(
	seeds: readonly number[],
	{ everySite = false, picksHaveCars = false } = {}
) {
	for (const seed of seeds) {
		const c = placementCity(seed);
		const sites = hatchSites(c.layout);
		const drawn = [...c.dressing, ...c.evacuationCars];
		const boxes = c.world.boxes.filter((e) => e.layers & LAYER.CAR);
		/** Every car the world collides with on `site`'s footprint, parked and jammed apart. */
		const onIt = (site: HatchSite) => {
			const near = boxes.filter(({ box: b, placement }) => {
				// On a deck overhead, not on the street.
				if (placement!.y > site.at.y + HATCH.overhead) return false;
				const yaw = 2 * Math.atan2(b.orientation.y, b.orientation.w);
				const { x, z } = b.center;
				return (
					planGap(b, site.at.x, site.at.z) < HATCH.clear ||
					underDoors(site, { x, z, yaw, hw: b.half.x, hd: b.half.z })
				);
			});
			return {
				all: near.map((e) => spot(e.placement!)).sort(),
				jams: near.filter((e) => e.jam).length
			};
		};
		const check = (list: readonly HatchSite[]) => {
			let parked = 0,
				jams = 0;
			const bad: string[] = [];
			for (const site of list) {
				const want = onIt(site);
				const taken = new Set(propsOnHatch(drawn, site));
				const got = [...taken]
					.filter((p) => isCar(p.item))
					.map(spot)
					.sort();
				if (got.join(' ') !== want.all.join(' '))
					bad.push(`${spot(site.at)}: took ${got.join(' ')}, on it ${want.all.join(' ')}`);
				// Cleared: nothing left on it.
				for (const p of drawn) {
					if (taken.has(p) || p.y > site.at.y + HATCH.overhead) continue;
					const [w, , d] = itemSize(p.item);
					const hw = (w * p.scale) / 2,
						hd = (d * p.scale) / 2;
					if (underDoors(site, { x: p.x, z: p.z, yaw: p.yaw, hw, hd }))
						bad.push(`${spot(site.at)}: ${p.item} left on it`);
				}
				parked += want.all.length - want.jams;
				jams += want.jams;
			}
			expect(bad).toEqual([]);
			return { parked, jams };
		};
		it(`city ${seed}: every car on a picked hatch is taken, and no prop is left`, () => {
			const picks = SPOTS.map((at) => pickHatch(sites, at)).filter((h) => h !== null);
			expect(picks.length).toBe(SPOTS.length);
			const { parked, jams } = check(picks);
			if (picksHaveCars) expect(parked + jams).toBeGreaterThan(0);
		});
		if (everySite)
			it(`city ${seed}: at every site, parked and jammed cars alike`, () => {
				const { parked, jams } = check(sites);
				expect(parked).toBeGreaterThan(0);
				expect(jams).toBeGreaterThan(0);
			});
	}
}
