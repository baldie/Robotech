/**
 * The White Dragon's room (#1318, Lark's idea, David's A): walk in under the
 * boulevard's WHITE DRAGON sign and the shop units behind it read as a small
 * Chinese family restaurant left mid-meal in the evacuation. Red paper
 * lanterns hang over the tables, the tables have their chairs pushed back and
 * their cups still on them, there is a counter with a till by the door, and a
 * kitchen line with a pass in front of it at the back. Nothing moves but the
 * lanterns, which swing when a shake reaches them as the shotengai's do
 * (#1056, core/city/lanterns); nothing speaks, no one is there.
 *
 * It replaces N9's plain counter (#1218, core/city/shopFit) in the White
 * Dragon's units only, read off the same unit walls and kept to the same
 * rules: clear of every wall, column and doorway's keep-clear disc, of the
 * office pack's pieces in the unit, and of the lane from the street door to
 * the back door. Seeded on shopFit's stream for the floor, so nothing else
 * moves; the same every visit. Under the furnished-floor line, as any shop's.
 *
 * Only committed kit pieces (no new assets): the flats' kitchen and dining
 * set (`rooms`, #1290), the shop counter (`shopfit`), the office pack's cups
 * and calculator, and the Japanese Street pack's paper lantern (`jsprops`).
 * The pack has no round table, lazy susan, rice bowl, teapot or cash register:
 * the tables are the flats' dining tables, the bowls and teapots are cups and
 * mugs, and the till is the office calculator (listed on #1318).
 *
 * Options > Experimental > White Dragon interior (`?whitedragon=on`, layout
 * `whiteDragonRoom`), off until David turns it on. `sim`: the tables, chairs
 * and counters are solid to the pilot (core/onfoot/furniture).
 * Taste call (pacing, silhouettes): every number is a guess, not yet seen by
 * David (Taste.md).
 */
import { seeded } from '../breach/random';
import type { Placement } from './dressing';
import type { Interior, XZ } from './interior';
import { itemSize, type ItemRef } from './kits';
import { LANTERN_ITEM, lanternHeight } from './lanterns';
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
	footprintOf,
	inUnit,
	laneOf,
	PARTITION_HALF,
	SHOP_FIT,
	shopFitSeed,
	shopUnits,
	type ShopUnit
} from './shopFit';

/** The restaurant's pieces, by the kit's names. */
export const DRAGON_ITEMS = {
	table: 'rooms/dining-table',
	chair: 'rooms/dining-chair',
	counter: 'rooms/counter',
	sink: 'rooms/sink',
	stove: 'rooms/stove',
	fridge: 'rooms/fridge',
	cabinet: 'rooms/wall-cabinet',
	till: 'shopfit/counter',
	register: 'office/calculator',
	cup: 'office/cup',
	mug: 'office/mug',
	lantern: LANTERN_ITEM,
	cord: 'jsprops/cord'
} as const satisfies Record<string, ItemRef>;

const I = DRAGON_ITEMS;

export const DRAGON = {
	/** The kitchen line along the back wall, from each side wall in: what stands where. */
	line: {
		left: [I.fridge, I.counter, I.stove, I.counter, I.sink, I.counter],
		right: [I.counter, I.sink, I.counter, I.stove, I.counter]
	} as const satisfies Record<'left' | 'right', readonly ItemRef[]>,
	/** The wall cabinets' foot over the floor (m): the flats' (core/city/rooms ROOMS.cabinet). */
	cabinet: 1.45,
	/** How far the kitchen line may stand off the back wall (m), nearest first. */
	pulls: [0, 0.1, 0.2, 0.35, 0.5],
	/** The cook's aisle between the kitchen line and the pass in front of it (m). */
	cookAisle: 1.0,
	/** Counters in the pass, each side of the lane, at most. */
	passPieces: 2,
	/** Kept round a table, besides the aisle, for the chairs (m). */
	margin: 0.3,
	/** The diners' aisle kept round the pass and between tables' chairs (m). */
	aisle: 0.7,
	/** How far a chair is pushed back from the table's edge (m): fewest, most. */
	pushed: [0.08, 0.5] as const,
	/** How far a chair is turned off square (radians, either way) at most. */
	turned: 0.6,
	/** The chance a chair is left out (taken, knocked aside: a meal of three). */
	missing: 0.15,
	/** Cups and mugs on a table: fewest, most. */
	cups: [2, 5] as const,
	/** The dining table's and the kitchen counter's tops over the floor (m): their baked heights. */
	tableTop: itemSize(I.table)[1],
	counterTop: itemSize(I.counter)[1],
	/** The till counter's top, where the register stands (m): its front ledge. */
	tillTop: 0.95,
	/** A lantern's foot over the floor (m) at most: well over a pilot's head. Higher only to meet a low ceiling. */
	foot: 2.3,
	/** And at least (m): a ceiling lower than this and a lantern would brush the pilot's head. */
	lowestFoot: 1.95,
	/** Shorter than this (m), a lantern hangs from the ceiling without a cord. */
	shortestCord: 0.05,
	/** The candidates' grid (m). */
	step: 0.25,
	/** Between two pieces side by side in the kitchen line or the pass (m). */
	joint: 0.02,
	/**
	 * Metres kept clear past a street door's half-width: an office's 3.5 m
	 * (core/city/office) would leave a 6 m unit nearly bare, and a restaurant
	 * seats its window. The lane from the door to the back stays clear.
	 */
	streetClear: 1.0
} as const;

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const dot = (p: XZ, q: XZ) => p[0] * q[0] + p[1] * q[1];

/** What one unit's planners share. */
interface Ctx {
	readonly unit: ShopUnit;
	/** A point `s` along the shopfront and `v` in from the door. */
	readonly at: (s: number, v: number) => XZ;
	/** The yaw that faces the street. */
	readonly facing: number;
	/** Fits in the unit, clear of the walls, the lane, the office pieces and what is placed, `gap` off it. */
	readonly ok: (f: Footprint, own: 'back' | 'left' | 'right' | null, gap: number) => boolean;
	/** The placed pieces that stand on the floor: what a later one keeps off. */
	readonly solid: Footprint[];
	/** Places an item `over` metres above the floor, if the floor's triangles allow. */
	readonly put: (item: ItemRef, c: XZ, yaw: number, over?: number, scale?: number) => boolean;
	readonly rnd: () => number;
	/** The ceiling over the floor (m): where the lanterns hang from. */
	readonly height: number;
}

/** The room of one floor of the White Dragon: none off its street floor. */
export function whiteDragonFit(inside: Interior, k: number): Placement[] {
	const floor = inside.floors[k];
	if (!floor || floor.plan !== 'shops' || floor.level !== 0) return [];
	const units = shopUnits(inside, k);
	if (!units.length) return [];
	const site = siteOf(inside, floor, DRAGON.streetClear);
	const rnd = seeded(shopFitSeed(inside.seed, k));
	const office = furnishOfficeFloor(inside, k);
	const area = floorArea(floor.outline);
	let budget = FLOOR_TRIANGLES - office.reduce((t, p) => t + drawnTriangles(p.item, area), 0);
	const taken: Footprint[] = office
		.filter((p) => p.y - floor.y < 0.3 && itemSize(p.item)[1] > 0.1)
		.map((p) => footprintOf(p.item, p.x, p.z, p.yaw));
	const out: Placement[] = [];
	const solid: Footprint[] = [];
	const put = (item: ItemRef, c: XZ, yaw: number, over = 0, scale = 1): boolean => {
		const t = drawnTriangles(item, area);
		if (t > budget) return false;
		budget -= t;
		out.push({ item, x: c[0], y: floor.y + over, z: c[1], yaw, scale, prop: -1 });
		return true;
	};
	// The widest unit has the till by its door: the first of them.
	let tillUnit = 0;
	units.forEach((u, i) => {
		const best = units[tillUnit]!;
		if (u.right - u.left > best.right - best.left + 0.01) tillUnit = i;
	});
	units.forEach((unit, i) => {
		const lane = laneOf(unit);
		const wallAt = (gaps: boolean, along: XZ, at: number) =>
			site.walls.find((w) => {
				if (w.kind !== 'unit' || !!w.gaps.length !== gaps) return false;
				const a = sub(w.a, unit.door),
					b = sub(w.b, unit.door);
				return Math.abs(dot(a, along) - at) < 0.05 && Math.abs(dot(b, along) - at) < 0.05;
			}) ?? null;
		const walls = {
			back: wallAt(true, unit.n, unit.depth),
			left: wallAt(false, unit.u, unit.left),
			right: wallAt(false, unit.u, unit.right)
		};
		const ctx: Ctx = {
			unit,
			at: (s, v) => [
				unit.door[0] + unit.u[0] * s + unit.n[0] * v,
				unit.door[1] + unit.u[1] * s + unit.n[1] * v
			],
			facing: Math.atan2(-unit.n[0], -unit.n[1]),
			ok: (f, own, gap) => {
				return (
					site.fits(f, own ? walls[own] : null) &&
					!overlaps(lane, f) &&
					inUnit(unit, f) &&
					!taken.some((t) => overlaps(t, f, SHOP_FIT.officeGap)) &&
					!solid.some((t) => overlaps(t, f, gap))
				);
			},
			solid,
			put,
			rnd,
			height: floor.ceiling - floor.y
		};
		const kitchenFront = kitchen(ctx);
		const passFront = pass(ctx, kitchenFront);
		if (i === tillUnit) till(ctx);
		tables(ctx, passFront);
	});
	return out;
}

/** Off a wall's line to a piece's middle, its back against it. */
const offWall = (d: number) => PARTITION_HALF + SHOP_FIT.backGap + d / 2;

/** From each side wall in toward the lane: `-1` from the left wall, `+1` from the right one's side. */
const SIDES = [
	{ side: 'left', sign: 1 },
	{ side: 'right', sign: -1 }
] as const;

/**
 * The kitchen line along the back wall, from each side wall in toward the
 * lane, a wall cabinet over each piece but the fridge. Returns how far in
 * from the door its front stands.
 */
function kitchen(ctx: Ctx): number {
	const { unit, at, facing, ok, solid, put } = ctx;
	let front = unit.depth;
	for (const { side, sign } of SIDES) {
		let s = (side === 'left' ? unit.left : unit.right) + sign * (PARTITION_HALF + 0.05);
		// Drawn off the wall as far as the first piece needs (the floor's spine can run just behind it), the rest in line.
		let pull: number | null = null;
		for (const item of DRAGON.line[side]) {
			const [w, , d] = itemSize(item);
			const spot = (by: number) => {
				const c = at(s + (sign * w) / 2, unit.depth - offWall(d) - by);
				return { c, v: unit.depth - offWall(d) - by, f: footprintOf(item, c[0], c[1], facing) };
			};
			const pulls: readonly number[] = pull === null ? DRAGON.pulls : [pull];
			const by: number | undefined = pulls.find((b) => ok(spot(b).f, 'back', 0));
			if (by === undefined) break;
			pull = by;
			const { c, v, f } = spot(by);
			if (!put(item, c, facing)) break;
			solid.push(f);
			front = Math.min(front, v - d / 2);
			if (item !== I.fridge) {
				const [cw, , cd] = itemSize(I.cabinet);
				if (cw <= w + 0.02)
					put(
						I.cabinet,
						at(s + (sign * w) / 2, unit.depth - offWall(cd) - by),
						facing,
						DRAGON.cabinet
					);
			}
			s += sign * (w + DRAGON.joint);
		}
	}
	return front;
}

/**
 * The pass: kitchen counters in a row in front of the line, a cook's aisle
 * behind them, facing the room, each side of the lane; a cup or two left on
 * it. Returns how far in from the door its front stands (the line's, with none).
 */
function pass(ctx: Ctx, kitchenFront: number): number {
	const { unit, at, facing, ok, solid, put, rnd } = ctx;
	const [w, h, d] = itemSize(I.counter);
	const v = kitchenFront - DRAGON.cookAisle - d / 2;
	let front = kitchenFront;
	for (const { side, sign } of SIDES) {
		let s = (side === 'left' ? unit.left : unit.right) + sign * (PARTITION_HALF + 0.05);
		for (let n = 0; n < DRAGON.passPieces; n++) {
			const c = at(s + (sign * w) / 2, v);
			const f = footprintOf(I.counter, c[0], c[1], facing);
			if (!ok(f, null, 0) || !put(I.counter, c, facing)) break;
			solid.push(f);
			front = Math.min(front, v - d / 2);
			// A cup or a mug on it, waiting to go out.
			if (rnd() < 0.7) {
				const along = (rnd() - 0.5) * (w - 0.3);
				const across = (rnd() - 0.5) * (d - 0.25);
				put(
					rnd() < 0.5 ? I.cup : I.mug,
					at(s + (sign * w) / 2 + along, v + across),
					rnd() * Math.PI * 2,
					h
				);
			}
			s += sign * (w + DRAGON.joint);
		}
	}
	return front;
}

/** The counter with the till: against a side wall near the street door, facing across the room. */
function till(ctx: Ctx): void {
	const { unit, at, facing, ok, solid, put } = ctx;
	const [w, , d] = itemSize(I.till);
	for (const { side, sign } of SIDES) {
		const s = (side === 'left' ? unit.left : unit.right) + sign * offWall(d);
		// Its back to the side wall: its front across the unit, toward the lane.
		const yaw = facing + (side === 'left' ? -Math.PI / 2 : Math.PI / 2);
		for (let v = 0.6 + w / 2; v < unit.depth / 2; v += DRAGON.step) {
			const c = at(s, v);
			const f = footprintOf(I.till, c[0], c[1], yaw);
			if (!ok(f, side, 0.3) || !put(I.till, c, yaw)) continue;
			solid.push(f);
			// The register on its ledge, toward the street end, facing whoever pays.
			put(I.register, at(s - sign * 0.05, v - w / 4), yaw, DRAGON.tillTop);
			return;
		}
	}
}

/**
 * The tables: each side of the lane, from the pass toward the street, with
 * their chairs pushed back and turned as the diners left them, a few cups on
 * each and a lantern over it.
 */
function tables(ctx: Ctx, passFront: number): void {
	const { unit, at, facing, ok, solid, put, rnd } = ctx;
	const [tw, th, td] = itemSize(I.table);
	const [cw, , cd] = itemSize(I.chair);
	const hang = hangOf(ctx.height);
	// The table's long side along n (into the room) or along u (across it).
	const yaws = [facing + Math.PI / 2, facing];
	const ss: number[] = [];
	for (let s = unit.left; s <= unit.right; s += DRAGON.step) ss.push(s);
	if (rnd() < 0.5) ss.reverse();
	for (let v = passFront - DRAGON.aisle - td / 2; v >= 0.9; v -= DRAGON.step)
		for (const s of ss)
			for (const yaw of yaws) {
				const c = at(s, v);
				// The table and a margin round it, clear of the rest by the aisle: its chairs where they fit.
				const set: Footprint = {
					c,
					u: [Math.cos(yaw), -Math.sin(yaw)],
					hw: tw / 2 + DRAGON.margin,
					hd: td / 2 + DRAGON.margin
				};
				if (!ok(set, null, DRAGON.aisle)) continue;
				const f = footprintOf(I.table, c[0], c[1], yaw);
				if (!put(I.table, c, yaw)) return;
				solid.push(f);
				chairs(ctx, c, yaw, tw, td, cw, cd);
				cups(ctx, c, yaw, tw, td, th);
				if (hang && put(I.lantern, c, rnd() * Math.PI * 2, hang.foot) && hang.cord > 0)
					put(I.cord, c, 0, hang.foot + lanternHeight(), hang.cord);
				solid.push(set);
			}
}

/** Two chairs a long side, pushed back from the table and turned, one in a few gone. */
function chairs(ctx: Ctx, c: XZ, yaw: number, tw: number, td: number, cw: number, cd: number) {
	const { ok, solid, put, rnd } = ctx;
	const ux = Math.cos(yaw),
		uz = -Math.sin(yaw);
	const fx = Math.sin(yaw),
		fz = Math.cos(yaw);
	for (const out of [-1, 1])
		for (const along of [-tw / 4, tw / 4]) {
			if (rnd() < DRAGON.missing) continue;
			const [p0, p1] = DRAGON.pushed;
			const back = td / 2 + cd / 2 + p0 + (p1 - p0) * rnd();
			const slide = (rnd() - 0.5) * 0.2;
			const at: XZ = [
				c[0] + ux * (along + slide) + fx * out * back,
				c[1] + uz * (along + slide) + fz * out * back
			];
			// Facing the table: its front toward it, turned off square.
			const chairYaw = Math.atan2(-fx * out, -fz * out) + (rnd() * 2 - 1) * DRAGON.turned;
			const f = footprintOf(I.chair, at[0], at[1], chairYaw);
			if (!ok(f, null, 0.02) || !put(I.chair, at, chairYaw)) continue;
			void cw;
			solid.push(f);
		}
}

/** The cups and mugs left on a table, a seeded few, set in from its edge. */
function cups(ctx: Ctx, c: XZ, yaw: number, tw: number, td: number, th: number) {
	const { put, rnd } = ctx;
	const [c0, c1] = DRAGON.cups;
	const n = c0 + Math.floor(rnd() * (c1 - c0 + 1));
	const ux = Math.cos(yaw),
		uz = -Math.sin(yaw);
	const fx = Math.sin(yaw),
		fz = Math.cos(yaw);
	for (let i = 0; i < n; i++) {
		const a = (rnd() - 0.5) * (tw - 0.3);
		const b = (rnd() - 0.5) * (td - 0.3);
		put(
			i === 0 ? I.mug : I.cup,
			[c[0] + ux * a + fx * b, c[1] + uz * a + fz * b],
			rnd() * Math.PI * 2,
			th
		);
	}
}

/** The cord's item: a strand scaled to its length (render/city/build cordGeometry). */
export const CORD_ITEM = I.cord;

/**
 * How a lantern hangs under a ceiling `height` over the floor: its foot over
 * the floor and the cord from its top to the ceiling (0 for none); null where
 * the ceiling is too low to hang one.
 */
export function hangOf(height: number): { foot: number; cord: number } | null {
	const h = lanternHeight();
	const foot = Math.min(DRAGON.foot, height - h);
	if (foot < DRAGON.lowestFoot) return null;
	const cord = height - foot - h;
	return { foot, cord: cord < DRAGON.shortestCord ? 0 : cord };
}

/** One lantern of the room and how it hangs: the pivot it swings from, and its cord. */
export interface Hung {
	readonly lantern: Placement;
	readonly cord: Placement | null;
	/** Where it swings from: the ceiling over it (the top of its own hook without a cord). */
	readonly hook: { x: number; y: number; z: number };
	/** From the hook down to the lantern's foot (m). */
	readonly drop: number;
}

/** A floor's lanterns, each with its cord and pivot: what the drawing swings (render/city/officeView). */
export function hungOf(placements: readonly Placement[]): Hung[] {
	const cords = placements.filter((p) => p.item === I.cord);
	return placements
		.filter((p) => p.item === I.lantern)
		.map((lantern) => {
			const top = lantern.y + lanternHeight();
			const cord =
				cords.find(
					(c) =>
						Math.abs(c.x - lantern.x) < 1e-6 &&
						Math.abs(c.z - lantern.z) < 1e-6 &&
						Math.abs(c.y - top) < 1e-6
				) ?? null;
			const hookY = top + (cord ? cord.scale : 0);
			return {
				lantern,
				cord,
				hook: { x: lantern.x, y: hookY, z: lantern.z },
				drop: hookY - lantern.y
			};
		});
}
