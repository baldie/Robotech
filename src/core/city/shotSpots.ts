/**
 * Where `?shotpilot=` (#1315, capture and test only) stands the pilot:
 *
 * - `x:y:z[:yaw]`: there (soles), looking along yaw degrees (0 = +z);
 * - `room:<kitchen|living|bedroom>`: in the first furnished flat's room of
 *   that use (#1290, core/city/rooms) in the city, by its key piece (`ROOM_KEY`:
 *   the stove, the TV, the bed);
 * - `venue:<lobby|cafe|desk|counter|bar|bakery>`: in the first lobby with a
 *   venue lounge or front desk, or the first shop unit with a venue piece
 *   (#1313, the `venue` kit), facing its key piece (`VENUE_KEY`: the lounge's
 *   coffee table, a bistro set, the curved desk, Cafe Rosa's counter, La
 *   Riva's bar, the bakery's display);
 * - `bunker:stair`: on the first depot bunker's flight (#1074,
 *   core/city/bunker), `STAIR_SHARE` of the way down, facing down it toward
 *   where the street's level meets the bunker's ceiling (#1306);
 * - `console:depot|bunker`: stepped up to the first depot's store console, in
 *   its room or in its bunker (#2176, core/depot/console), facing its screens;
 * - `dragon:<door|room>`: at the White Dragon's widest shop unit (#1318,
 *   core/city/whiteDragon), on the pavement `DRAGON_SPOT.door` out from its
 *   street door or `DRAGON_SPOT.room` in, facing into the room;
 * - `sealed:roof`: on the first sealed building's top roof (#1380, a prefab or
 *   landmark tower, core/city/prefabs), at its middle, facing +z: the spot
 *   where the foot stage once built an inside for a building with no floors.
 * - `walkin:<kind>:<street|door|ground|upper|walk>`: at the first walk-in pre-built
 *   building of that kind (#1381, `?prefabdoors=open`, core/city/prefabs):
 *   on the pavement `WALKIN_SPOT.street` out from its street door or
 *   `WALKIN_SPOT.door` out, facing in; `WALKIN_SPOT.ground` in on its ground
 *   floor, facing in; in the middle of its top floor, facing its front; or
 *   (`walk`) on the floor and line `WALKIN_WALK` gives, facing along it, where
 *   the model once had inside walls of its own; or (`back`) `WALKIN_SPOT.back`
 *   out from its back door (#1706), facing it.
 *
 * Engine-free: the page reads the spot and stages it as plain numbers.
 */
import type { Vec3 } from '../math';
import { bunkersOf } from './bunker';
import { CONSOLE } from './storeConsole';
import { storeConsoles, type StoreConsole } from '../depot/console';
import { isHome } from './homes';
import { createInteriors } from './interior';
import { WHITE_DRAGON, type CityLayout } from './layout';
import { planOfficeFloor, siteOf } from './office';
import { placeRect, prefabOf } from './prefabs';
import { isHomeFloor, type HomeUse } from './rooms';
import { shopFitOf, shopUnits } from './shopFit';

export interface PilotSpot {
	readonly at: Vec3;
	/** Radians, 0 = +z. */
	readonly yaw: number;
}

export type ShotPilot =
	| { readonly kind: 'point'; readonly spot: PilotSpot }
	| { readonly kind: 'room'; readonly use: HomeUse }
	| { readonly kind: 'venue'; readonly use: VenueUse }
	| { readonly kind: 'bunker' }
	| { readonly kind: 'console'; readonly room: StoreConsole['room'] }
	| { readonly kind: 'dragon'; readonly where: 'door' | 'room' }
	| { readonly kind: 'sealed' }
	| { readonly kind: 'walkin'; readonly prefab: string; readonly where: WalkInWhere };

/** Where `walkin:` stands the pilot (#1381). */
export type WalkInWhere = 'street' | 'door' | 'ground' | 'upper' | 'walk' | 'back';

/**
 * Where `walkin:<kind>:walk` stands the pilot (#1381): on its ground floor or its
 * top, at `from` facing `to`, in the model's own frame (the pack's, unscaled),
 * a line across where the model drew inside walls the bake now cuts away
 * (tools/assets/kits.ts OPEN_ROOMS): the shops' first party wall, city hall's
 * stair core, a cross wall behind the flats' corridor, the bank's partition.
 */
export const WALKIN_WALK: Readonly<
	Record<string, { top: boolean; from: readonly [number, number]; to: readonly [number, number] }>
> = {
	shops_row: { top: false, from: [-20.75, 2], to: [-8, 2] },
	city_hall: { top: false, from: [-3, 2], to: [-14, 2] },
	apartments: { top: true, from: [0, -4], to: [10, -4] },
	bank: { top: false, from: [2, -5], to: [10, -5] }
};

/** How far out from a walk-in prefab's door `walkin:street` and `walkin:door` stand, and in `walkin:ground` (m). */
export const WALKIN_SPOT = { street: 14, door: 2.5, ground: 3, back: 3 } as const;

/** How far out from the White Dragon's street door `dragon:door` stands, and in `dragon:room` (m). */
export const DRAGON_SPOT = { door: 2.5, room: 1.2 } as const;

/**
 * The piece each use is framed by, how far out from its front the pilot
 * stands (m), and whether they face it or, with their back to it, the room.
 */
export const ROOM_KEY: Readonly<
	Record<
		HomeUse,
		{ readonly piece: string; readonly back: number; readonly face: 'piece' | 'room' }
	>
> = {
	kitchen: { piece: 'rooms/stove', back: 2.4, face: 'piece' },
	// From in front of the TV, across the room to the sofa, the table and the rug.
	living: { piece: 'rooms/tv-unit', back: 0.8, face: 'room' },
	bedroom: { piece: 'rooms/bed', back: 2.6, face: 'piece' }
};

/** The venue pieces' spots (#1313): a lobby's lounge and front desk, a shop's tables and long counters. */
export const VENUE_USES = ['lobby', 'cafe', 'desk', 'counter', 'bar', 'bakery'] as const;
export type VenueUse = (typeof VENUE_USES)[number];

/**
 * As ROOM_KEY, for the venue pieces (#1313): the key piece, how far out the
 * pilot stands, from its side (a quarter off its front) or its front, and
 * whether it is a shop unit's (`shop`) or the street floor's office plan's.
 */
export const VENUE_KEY: Readonly<
	Record<
		VenueUse,
		{
			readonly piece: string;
			readonly back: number;
			readonly from: 'side' | 'front';
			readonly shop: boolean;
		}
	>
> = {
	// From beside the lounge, across its table to both sofas.
	lobby: { piece: 'venue/coffee-table', back: 3.4, from: 'side', shop: false },
	cafe: { piece: 'venue/bistro-set', back: 2.6, from: 'side', shop: true },
	// The long pieces from where a visitor or customer stands, the whole length in view.
	desk: { piece: 'venue/desk-curved', back: 3.2, from: 'front', shop: false },
	// City 1's first is building 29's, with Cafe Rosa's cup shelf behind it.
	counter: { piece: 'venue/cafe-counter', back: 4, from: 'front', shop: true },
	bar: { piece: 'venue/bar', back: 3.5, from: 'front', shop: true },
	bakery: { piece: 'venue/bakery-display', back: 4, from: 'front', shop: true }
};

export function pickShotPilot(search: string): ShotPilot | null {
	const raw = new URLSearchParams(search).get('shotpilot')?.trim().toLowerCase();
	if (!raw) return null;
	const [head, arg] = raw.split(':');
	if (head === 'room' && (arg === 'kitchen' || arg === 'living' || arg === 'bedroom'))
		return { kind: 'room', use: arg };
	if (head === 'venue' && (VENUE_USES as readonly string[]).includes(arg ?? ''))
		return { kind: 'venue', use: arg as VenueUse };
	if (head === 'bunker' && (arg === undefined || arg === 'stair')) return { kind: 'bunker' };
	if (head === 'console' && (arg === 'depot' || arg === 'bunker'))
		return { kind: 'console', room: arg };
	if (head === 'dragon' && (arg === undefined || arg === 'door' || arg === 'room'))
		return { kind: 'dragon', where: arg ?? 'door' };
	if (head === 'sealed' && (arg === undefined || arg === 'roof')) return { kind: 'sealed' };
	const where = raw.split(':')[2] ?? 'door';
	if (
		head === 'walkin' &&
		arg &&
		['street', 'door', 'ground', 'upper', 'walk', 'back'].includes(where)
	)
		return { kind: 'walkin', prefab: arg, where: where as WalkInWhere };
	const n = raw.split(':').map(Number);
	if ((n.length === 3 || n.length === 4) && n.every(Number.isFinite)) {
		const [x, y, z, yaw = 0] = n as number[];
		return { kind: 'point', spot: { at: { x: x!, y: y!, z: z! }, yaw: (yaw * Math.PI) / 180 } };
	}
	return null;
}

/** The spot `asked` names in `layout`, or null where the city has none. */
export function shotPilotSpot(layout: CityLayout, asked: ShotPilot): PilotSpot | null {
	if (asked.kind === 'point') return asked.spot;
	if (asked.kind === 'bunker') return bunkerStairSpot(layout);
	if (asked.kind === 'console') return consoleSpot(layout, asked.room);
	if (asked.kind === 'venue') return venueSpot(layout, asked.use);
	if (asked.kind === 'dragon') return dragonSpot(layout, asked.where);
	if (asked.kind === 'sealed') return sealedRoofSpot(layout);
	if (asked.kind === 'walkin') return walkInSpot(layout, asked.prefab, asked.where);
	return roomSpot(layout, asked.use);
}

/**
 * Before the first venue key piece of `use` (#1313): a lobby's (the office
 * plan of a street floor) or a shop unit's (its fixtures), buildings in id
 * order. From its side, a quarter off its front, so a lounge shows both its
 * sofas side on; or square in front of it.
 */
export function venueSpot(layout: CityLayout, use: VenueUse): PilotSpot | null {
	const key = VENUE_KEY[use];
	const interiors = createInteriors(layout, 4);
	for (let id = 0; id < layout.buildings.length; id++) {
		if (layout.buildings[id]!.depot) continue;
		const inside = interiors.interiorFor(id);
		if (!inside.floors[0]) continue;
		const list = key.shop ? shopFitOf(inside, 0) : planOfficeFloor(inside, 0).placements;
		const piece = list.find((p) => p.item === key.piece);
		if (!piece) continue;
		const side = piece.yaw + (key.from === 'side' ? Math.PI / 2 : 0);
		return {
			at: {
				x: piece.x + Math.sin(side) * key.back,
				y: piece.y,
				z: piece.z + Math.cos(side) * key.back
			},
			yaw: side + Math.PI
		};
	}
	return null;
}

/** In front of the first room of `use`'s key piece, facing it: buildings in id order, floors bottom up. */
export function roomSpot(layout: CityLayout, use: HomeUse): PilotSpot | null {
	const key = ROOM_KEY[use];
	const interiors = createInteriors(layout, 4);
	for (let id = 0; id < layout.buildings.length; id++) {
		if (!isHome(layout, id)) continue;
		const inside = interiors.interiorFor(id);
		// The stove is the first thing to go from a house left for years (./looted): its sink stays.
		const wanted = inside.abandoned && use === 'kitchen' ? 'rooms/sink' : key.piece;
		for (let k = 0; k < inside.floors.length; k++) {
			if (!isHomeFloor(inside, inside.floors[k]!)) continue;
			const site = inside.abandoned ? siteOf(inside, inside.floors[k]!) : null;
			const room = (p: { x: number; z: number }) => site?.roomOf([p.x, p.z]);
			// A house left for years (#2892) has small rooms and pieces lying about: one still
			// standing, with floor to stand on before it in its own room.
			const piece = planOfficeFloor(inside, k).placements.find(
				(p) =>
					p.item === wanted &&
					(!site ||
						(!p.tip &&
							site.fits({
								c: [p.x + Math.sin(p.yaw) * key.back, p.z + Math.cos(p.yaw) * key.back],
								u: [1, 0],
								hw: 0.3,
								hd: 0.3
							}) &&
							room(p) ===
								room({ x: p.x + Math.sin(p.yaw) * key.back, z: p.z + Math.cos(p.yaw) * key.back })))
			);
			if (!piece) continue;
			// Its front is +z turned by its yaw: out from it along that, turned to face it or the room.
			return {
				at: {
					x: piece.x + Math.sin(piece.yaw) * key.back,
					y: piece.y,
					z: piece.z + Math.cos(piece.yaw) * key.back
				},
				yaw: key.face === 'piece' ? piece.yaw + Math.PI : piece.yaw
			};
		}
	}
	return null;
}

/** How far down the bunker's flight `bunker:stair` stands: the ceiling's edge just ahead, overhead. */
export const STAIR_SHARE = 0.35;

/** On the first bunker's flight, `share` of the way down from its head, facing down it. */
export function bunkerStairSpot(layout: CityLayout, share = STAIR_SHARE): PilotSpot | null {
	const first = bunkersOf(layout)[0];
	if (!first) return null;
	const f = first.bunker.flight;
	const [hx, hz] = f.to;
	const [fx, fz] = f.from;
	const k = Math.min(1, Math.max(0, share));
	return {
		at: { x: hx + (fx - hx) * k, y: f.y1 + (f.y0 - f.y1) * k, z: hz + (fz - hz) * k },
		yaw: Math.atan2(fx - hx, fz - hz)
	};
}

/** How far out from a console's front `console:` stands (m): inside the store's reach (core/economy). */
export const CONSOLE_STEP = 0.9;

/** Before the first store console in a depot's room or a bunker (#2176), facing its screens. */
export function consoleSpot(layout: CityLayout, room: StoreConsole['room']): PilotSpot | null {
	const at = storeConsoles(layout).find((c) => c.room === room)?.at;
	if (!at) return null;
	const out = CONSOLE.front + CONSOLE_STEP;
	return {
		at: { x: at.x + Math.sin(at.yaw) * out, y: at.y, z: at.z + Math.cos(at.yaw) * out },
		yaw: at.yaw + Math.PI
	};
}

/** At the White Dragon's widest unit's street door, out on the pavement or just in, facing in. */
export function dragonSpot(layout: CityLayout, where: 'door' | 'room'): PilotSpot | null {
	const id = layout.signs.find((s) => !s.roof && s.label === WHITE_DRAGON)?.building;
	if (id === undefined || id < 0) return null;
	const inside = createInteriors(layout, 1).interiorFor(id);
	const units = shopUnits(inside, 0);
	const unit = units.reduce<(typeof units)[number] | null>(
		(best, u) => (!best || u.right - u.left > best.right - best.left + 0.01 ? u : best),
		null
	);
	if (!unit) return null;
	const v = where === 'door' ? -DRAGON_SPOT.door : DRAGON_SPOT.room;
	return {
		at: {
			x: unit.door[0] + unit.n[0] * v,
			// The pavement is the street floor's level at a shop door.
			y: inside.floors[0]!.y,
			z: unit.door[1] + unit.n[1] * v
		},
		yaw: Math.atan2(unit.n[0], unit.n[1])
	};
}

/** On the first sealed building's top roof (#1380): the middle of its top part, facing +z. */
export function sealedRoofSpot(layout: CityLayout): PilotSpot | null {
	const b = layout.buildings.find((q) => q.prefab && !q.prefab.open);
	const top = b?.parts.at(-1);
	if (!top) return null;
	return { at: { x: (top.x0 + top.x1) / 2, y: top.y1, z: (top.z0 + top.z1) / 2 }, yaw: 0 };
}

/** At the first walk-in pre-built building of `kind` (#1381): see `walkin:` above. */
export function walkInSpot(layout: CityLayout, kind: string, where: WalkInWhere): PilotSpot | null {
	const id = layout.buildings.findIndex((q) => q.prefab?.open && q.prefab.id === kind);
	if (id < 0) return null;
	const inside = createInteriors(layout, 1).interiorFor(id);
	// `back`: its back door (#1706), the one the city opened of its model's own doorways.
	const d = where === 'back' ? inside.doors.find((q) => q.back) : inside.doors[0];
	if (!d) return null;
	const mid = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2] as const;
	// Facing in: against the door's outward normal.
	const yaw = Math.atan2(-d.out[0], -d.out[1]);
	if (where === 'walk') {
		const line = WALKIN_WALK[kind];
		const p = layout.buildings[id]!.prefab!;
		if (!line) return null;
		const s = prefabOf(p).enter?.scale ?? 1;
		const on = ([x, z]: readonly [number, number]) => {
			const r = placeRect({ x0: x * s, x1: x * s, z0: z * s, z1: z * s }, p.x, p.z, p.yaw);
			return [r.x0, r.z0] as const;
		};
		const [a, b] = [on(line.from), on(line.to)];
		const f = line.top ? inside.floors.at(-1)! : inside.floors[0]!;
		return { at: { x: a[0], y: f.y, z: a[1] }, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) };
	}
	if (where === 'upper') {
		const f = inside.floors.at(-1)!;
		const n = f.outline.length;
		const cx = f.outline.reduce((a, q) => a + q[0], 0) / n,
			cz = f.outline.reduce((a, q) => a + q[1], 0) / n;
		// Off to one side of the stair, which stands in the middle, facing the front's windows.
		const side = 5;
		return {
			at: { x: cx - d.out[1] * side, y: f.y, z: cz + d.out[0] * side },
			yaw: yaw + Math.PI
		};
	}
	const v = where === 'ground' ? -WALKIN_SPOT.ground : WALKIN_SPOT[where];
	const y = where === 'ground' ? inside.floors[0]!.y : 0;
	return { at: { x: mid[0] + d.out[0] * v, y, z: mid[1] + d.out[1] * v }, yaw };
}
