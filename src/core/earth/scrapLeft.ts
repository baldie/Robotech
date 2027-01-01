/**
 * What was left in the Earth town for the scrap in it (#3438, #3444):
 * - the wrecked grey Alpha Fighter out in the ruins (`salvage/alpha-wreck`)
 * - the corporate office's rooftop AC cluster (`salvage/ac-group`)
 * - separate petrol pumps (one with front panel off) and an air station at every ruined gas station
 * - a forklift and a military field radio table inside every ruined warehouse
 * - a printer in the back of every ruined shop
 * - overturned rusty dumpsters with spilled rubbish, lawn mowers, scooters, generators and transformers beside the houses.
 *
 * Off everything else that stands there, on a random stream of its own so nothing else in the town moves.
 * Engine-free. Every number is a guess (taste:pacing), not yet seen by David.
 */
import { seeded } from '../breach/random';
import { doorwayAt } from '../city/doorways';
import type { Placement } from '../city/dressing';
import { Panes } from '../city/glass';
import { groundTop } from '../city/ground';
import { isCar, itemSize, type ItemRef } from '../city/kits';
import { SIDEWALK, type Building, type CityLayout } from '../city/layout';
import { placeRect } from '../city/prefabs';
import { isLampItem } from '../city/streetProps';
import { reachOf } from '../collision/reach';
import { atHangar } from './alphaHangar';
import { alphaPlacement, atAlphaWreck } from './alphaWreck';
import { atFlowers } from './flowers';
import { atHive } from './hive';
import { atGarage } from './garage';
import { PUMP_SPOTS } from './gasStation';
import { homeGaps } from './homeInterior';
import { isHomeId } from './homePrefabs';
import { atOfficeStair, officeAcPlacement } from './officeStair';
import { isRuinId, type RuinId } from './ruinPlans';
import { atTruck } from './trucks';

const LEFT = {
	/** How many of each, against the houses' walls. */
	dumpster: 4,
	generator: 3,
	transformer: 3,
	mower: 3,
	scooter: 3,
	/** Nothing stands before a window lower than `low`, nor within `by` of either side of it (m): it is a way in. */
	window: { low: 3, by: 0.4 },
	/** A street light down in the road lies this far from its foot (m). */
	light: 8.5,
	/** Off the wall (m), clear of everything else that stands by this, and room before it for a pilot. */
	off: 0.35,
	clear: 1,
	room: 1.8
} as const;

export type Spot = { readonly x: number; readonly z: number };
export const ahead = (p: Spot, yaw: number, by: number): Spot => ({
	x: p.x + Math.sin(yaw) * by,
	z: p.z + Math.cos(yaw) * by
});

/** A point of ruin `b`'s own plan where it stands in the town. */
export function onRuin(b: Building, x: number, z: number): Spot {
	const { prefab: p } = b;
	const r = placeRect({ x0: x, x1: x, z0: z, z1: z }, p!.x, p!.z, p!.yaw);
	return { x: r.x0, z: r.z0 };
}
/** ...and the way a part there faces: from it toward another point of the plan. */
export const ruinYaw = (
	b: Building,
	[x, z]: readonly [number, number],
	to: readonly [number, number]
) => {
	const [p, q] = [onRuin(b, x, z), onRuin(b, ...to)];
	return Math.atan2(q.x - p.x, q.z - p.z);
};

/** Where the printer stands in a ruined shop: by its back wall, between the two windows, its front to the room. */
const COPIER = { x: -1.9, z: -3.1, floor: 0.1 } as const;

export const ruinsOf = (layout: CityLayout, id: RuinId) =>
	layout.buildings.flatMap((b, building) => (b.prefab?.id === id ? [{ b, building }] : []));

/**
 * What was left for the scrap in it, clear of everything `standing`:
 * the wrecked Alpha, rooftop AC cluster, gas station pumps & air station,
 * warehouse forklift & field radio table, shop printers, overturned rusty
 * dumpsters, mowers, scooters, generators and transformers.
 */
export function leftScrap(layout: CityLayout, standing: readonly Placement[]): Placement[] {
	const rnd = seeded((layout.seed ^ 0x3438_1e) >>> 0);
	const out: Placement[] = [];

	// 1. Wrecked grey Alpha Fighter out in the ruins (#3444).
	const alpha = alphaPlacement(layout.alpha);
	if (alpha) out.push(alpha);

	// 2. Rooftop AC cluster on the corporate office's flat roof (#3444).
	const ac = officeAcPlacement(layout);
	if (ac) out.push(ac);

	// 3. Printer in the back of each ruined shop (#3438).
	for (const { b } of ruinsOf(layout, 'ruin-shop')) {
		const { x, z } = onRuin(b, COPIER.x, COPIER.z);
		out.push({
			item: 'office/copier',
			x,
			y: groundTop(layout, x, z) + COPIER.floor,
			z,
			yaw: ruinYaw(b, [COPIER.x, COPIER.z], [COPIER.x, 0]),
			scale: 1,
			prop: -1,
			solid: true
		});
	}

	// 4. Separate petrol pumps (one with front panel off) and an air station at every ruined gas station (#3444).
	for (const { b } of ruinsOf(layout, 'ruin-gas')) {
		const putRuin = (
			item: ItemRef,
			[rx, rz]: readonly [number, number],
			to: readonly [number, number],
			up = 0
		) => {
			const { x, z } = onRuin(b, rx, rz);
			out.push({
				item,
				x,
				y: groundTop(layout, x, z) + up,
				z,
				yaw: ruinYaw(b, [rx, rz], to),
				scale: 1,
				prop: -1,
				solid: true
			});
		};
		// A station that still stands whole (#4019) has them in the middle of its islands.
		const [one, two] = b.prefab!.whole ? [PUMP_SPOTS.z, PUMP_SPOTS.z] : [-1.92, -1.95];
		// Open-panel single pump on the right island kerb facing the central forecourt aisle.
		putRuin('salvage/fuel-pump-open', [PUMP_SPOTS.x, one], [0, one], 0.18);
		// Intact dual pump on the left island kerb facing the central forecourt aisle.
		putRuin('salvage/fuel-pump', [-PUMP_SPOTS.x, two], [0, two], 0.18);
		// Air/water station on the open apron beside the shop's left front corner.
		putRuin('salvage/air-station', [-4.8, -5.0], [-4.8, -1.0], 0);
	}

	// 5. Industrial forklift and field radio table inside every ruined warehouse (#3444).
	for (const { b } of ruinsOf(layout, 'ruin-warehouse')) {
		const putRuin = (
			item: ItemRef,
			[rx, rz]: readonly [number, number],
			to: readonly [number, number],
			up = 0.06
		) => {
			const { x, z } = onRuin(b, rx, rz);
			out.push({
				item,
				x,
				y: groundTop(layout, x, z) + up,
				z,
				yaw: ruinYaw(b, [rx, rz], to),
				scale: 1,
				prop: -1,
				solid: true
			});
		};
		// Forklift in the wide middle-right bay, rear battery compartment facing toward the open central aisle.
		putRuin('salvage/forklift', [2.4, 0.4], [5.4, 0.4]);
		// Field radio table along the clear back-left wall, facing into the room.
		putRuin('salvage/radio-table', [-4.6, -4.6], [-4.6, 0]);
	}

	const free = (p: Spot, r: number) =>
		layout.streets.every((s) => {
			const [along, across] = s.axis === 'x' ? [p.x, p.z] : [p.z, p.x];
			const by = Math.abs(across - s.at) - s.width / 2 - SIDEWALK;
			return by > r || along < s.from - r || along > s.to + r;
		}) &&
		!doorwayAt(layout, p.x, p.z, r + 6) &&
		layout.buildings.every((b) => {
			const dx = Math.max(b.lot.x0 - p.x, 0, p.x - b.lot.x1);
			const dz = Math.max(b.lot.z0 - p.z, 0, p.z - b.lot.z1);
			return Math.hypot(dx, dz) >= LEFT.off;
		}) &&
		!atGarage(layout.garages, p.x, p.z, r) &&
		!atTruck(layout.trucks, p.x, p.z, r) &&
		!atHangar(layout.hangar, p.x, p.z, r) &&
		!atFlowers(layout.flowers, p.x, p.z, r + 1) &&
		!atHive(layout.hive, p.x, p.z, r) &&
		!atOfficeStair(layout.officeStair, p.x, p.z, r + 0.8) &&
		!atAlphaWreck(layout.alpha, p.x, p.z, r + 0.8) &&
		(layout.land ?? []).every(({ box: b }) => {
			const e = reachOf(b);
			return (
				b.center.y + e.y < 0.3 ||
				Math.abs(b.center.x - p.x) > e.x + r ||
				Math.abs(b.center.z - p.z) > e.z + r
			);
		}) &&
		[...standing, ...out].every(
			(o) =>
				Math.hypot(o.x - p.x, o.z - p.z) >
				r + LEFT.clear + (isCar(o.item) ? 1.5 : isLampItem(o.item) && o.roll ? LEFT.light : 0)
		);
	const panes = new Panes(layout);
	const houses = layout.buildings.flatMap((b, id) =>
		b.prefab && isRuinId(b.prefab.id)
			? []
			: [
					{
						lot: b.lot,
						windows: (b.prefab && isHomeId(b.prefab.id)
							? homeGaps(b, b.prefab.id, id)
							: panes.ofBuilding(id)
						).filter((w) => w.y < LEFT.window.low)
					}
				]
	);
	const lay = (item: ItemRef, many: number, sideAccess = false) => {
		const [wide, , deep] = itemSize(item);
		const reach = Math.hypot(wide, deep) / 2;
		for (let n = 0, tries = 0; n < many && tries < 600; tries++) {
			const { lot, windows } = houses[Math.floor(rnd() * houses.length)]!;
			const side = Math.floor(rnd() * 4);
			const f = 0.14 + 0.72 * rnd();
			const askew = (rnd() - 0.5) * 0.25;
			const by = LEFT.off + deep / 2 + 0.15;
			const mid =
				side < 2
					? { x: side ? lot.x1 + by : lot.x0 - by, z: lot.z0 + (lot.z1 - lot.z0) * f }
					: { x: lot.x0 + (lot.x1 - lot.x0) * f, z: side === 3 ? lot.z1 + by : lot.z0 - by };
			// Scooter's open motor bay faces -x in its own frame, so turn it +90° to face outward from the wall.
			const baseYaw = [-Math.PI / 2, Math.PI / 2, Math.PI, 0][side]! + askew;
			const yaw = sideAccess ? baseYaw + Math.PI / 2 : baseYaw;
			const outYaw = baseYaw;
			// No window has it before it.
			const [ox, oz] = [Math.round(Math.sin(outYaw)), Math.round(Math.cos(outYaw))];
			const before = windows.some(
				(w) =>
					w.out[0] * ox + w.out[1] * oz > 0.9 &&
					Math.abs((w.x - mid.x) * oz - (w.z - mid.z) * ox) <
						w.width / 2 + wide / 2 + LEFT.window.by
			);
			if (before) continue;
			// Room for it, and for somebody to stand before its open side.
			if (!free(mid, reach) || !free(ahead(mid, outYaw, deep / 2 + LEFT.room / 2), LEFT.room / 2))
				continue;
			// Never two alike side by side.
			if (out.some((o) => o.item === item && Math.hypot(o.x - mid.x, o.z - mid.z) < 28)) continue;
			out.push({
				item,
				...mid,
				y: groundTop(layout, mid.x, mid.z),
				yaw,
				scale: 1,
				prop: -1,
				solid: true
			});
			n++;
		}
	};
	lay('salvage/dumpster-rusty', LEFT.dumpster);
	lay('depotstores/generator', LEFT.generator);
	lay('roofplant/transformer', LEFT.transformer);
	lay('salvage/lawn-mower', LEFT.mower);
	lay('salvage/scooter', LEFT.scooter, true);
	return out;
}
