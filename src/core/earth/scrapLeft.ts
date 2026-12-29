/**
 * What was left in the Earth town for the scrap in it (#3438): dumpsters over on
 * their sides, generators and transformer cabinets against the houses, and a printer in
 * the back of each ruined shop. Off everything else that stands there, on a random
 * stream of its own, so nothing else in the town moves.
 *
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
import { atFlowers } from './flowers';
import { atGarage, toRect } from './garage';
import { homeGaps } from './homeInterior';
import { isHomeId } from './homePrefabs';
import { isRuinId, type RuinId } from './ruinPlans';
import { atTruck } from './trucks';

const LEFT = {
	/** How many of each, against the houses' walls. */
	dumpster: 4,
	generator: 3,
	transformer: 3,
	/** Nothing stands before a window lower than `low`, nor within `by` of either side of it (m): it is a way in. */
	window: { low: 3, by: 0.4 },
	/** A street light down in the road lies this far from its foot (m). */
	light: 8.5,
	/** Off the wall (m), clear of everything else that stands by this, and room before it for a pilot. */
	off: 0.35,
	clear: 1,
	room: 1.6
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
 * What was left for the scrap in it, clear of everything `standing`: dumpsters on
 * their sides, generators and transformer cabinets against the houses, and a printer in
 * the back of each ruined shop.
 */
export function leftScrap(layout: CityLayout, standing: readonly Placement[]): Placement[] {
	const rnd = seeded((layout.seed ^ 0x3438_1e) >>> 0);
	const out: Placement[] = [];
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
	const free = (p: Spot, r: number) =>
		layout.streets.every((s) => {
			const [along, across] = s.axis === 'x' ? [p.x, p.z] : [p.z, p.x];
			const by = Math.abs(across - s.at) - s.width / 2 - SIDEWALK;
			return by > r || along < s.from - r || along > s.to + r;
		}) &&
		!doorwayAt(layout, p.x, p.z, r) &&
		layout.buildings.every((b) => toRect(b.lot, p.x, p.z) >= LEFT.off) &&
		!atGarage(layout.garages, p.x, p.z, r) &&
		!atTruck(layout.trucks, p.x, p.z, r) &&
		!atFlowers(layout.flowers, p.x, p.z, r + 1) &&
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
	const lay = (item: ItemRef, many: number, tipped: boolean) => {
		const [wide, tall, deep] = itemSize(item);
		const long = tipped ? tall : deep;
		const reach = Math.hypot(wide, long) / 2;
		for (let n = 0, tries = 0; n < many && tries < 600; tries++) {
			const { lot, windows } = houses[Math.floor(rnd() * houses.length)]!;
			const side = Math.floor(rnd() * 4);
			const f = 0.12 + 0.76 * rnd();
			const askew = (rnd() - 0.5) * (tipped ? 0.5 : 0.12);
			const by = LEFT.off + long / 2 + 0.1;
			const mid =
				side < 2
					? { x: side ? lot.x1 + by : lot.x0 - by, z: lot.z0 + (lot.z1 - lot.z0) * f }
					: { x: lot.x0 + (lot.x1 - lot.x0) * f, z: side === 3 ? lot.z1 + by : lot.z0 - by };
			const yaw = [-Math.PI / 2, Math.PI / 2, Math.PI, 0][side]! + askew;
			// No window has it before it.
			const [ox, oz] = [Math.round(Math.sin(yaw)), Math.round(Math.cos(yaw))];
			const before = windows.some(
				(w) =>
					w.out[0] * ox + w.out[1] * oz > 0.9 &&
					Math.abs((w.x - mid.x) * oz - (w.z - mid.z) * ox) <
						w.width / 2 + wide / 2 + LEFT.window.by
			);
			if (before) continue;
			// Room for it, and for somebody before it.
			if (!free(mid, reach) || !free(ahead(mid, yaw, long / 2 + LEFT.room / 2), LEFT.room / 2))
				continue;
			// Never two alike side by side.
			if (out.some((o) => o.item === item && Math.hypot(o.x - mid.x, o.z - mid.z) < 30)) continue;
			// On its face, its own middle is half its height on from its feet.
			const at = tipped ? ahead(mid, yaw, -tall / 2) : mid;
			out.push({
				item,
				...at,
				y: groundTop(layout, mid.x, mid.z),
				yaw,
				scale: 1,
				prop: -1,
				// It stands whatever hits it, or its part would be left in the air.
				solid: true,
				...(tipped ? { tip: Math.PI / 2, rise: deep / 2 } : {})
			});
			n++;
		}
	};
	lay('alleyprops/dumpster', LEFT.dumpster, true);
	lay('depotstores/generator', LEFT.generator, false);
	lay('roofplant/transformer', LEFT.transformer, false);
	return out;
}
