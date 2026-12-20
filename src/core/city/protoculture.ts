// Protoculture pickups inside Macross City's buildings (#361): where they are,
// and nothing else. David (2026-12-09): "1 to 3 per building, on different
// floors", few and far between. There is no meter, count or effect: what
// protoculture is for is his open question.
//
// Which buildings hold any, and how many, is the city's call (#439, rule 1):
// spread across the city by city/placement, so no two neighbours stack up.
// Where inside is the building's own, seeded from its interior seed. Both are
// engine-free and seeded, so a building holds the same pickups every visit. A pickup stands on a floor spot that is
// reachable on foot (a flood fill over the floor from the stair core's door,
// and from the street doors on the ground floor), clear of the walls, columns,
// furniture, doors, stair core and the stair hole.
import { seeded } from '../breach/random';
import type { Box } from '../collision/proxy';
import { furnishInteriorSteps } from './furnish';
import { itemSize } from './kits';
import { furnishOfficeFloor } from './office';
import { shopFitOf } from './shopFit';
import type { Placement } from './dressing';
import {
	interiorFor,
	wellFootprints,
	type Floor,
	type Interior,
	type Rect,
	type XZ
} from './interior';
import type { CityLayout } from './layout';
import { spread } from './placement';
import { deadEndLot, lotOnLegs } from './reach';

/**
 * What a pickup can be. `model` is the baked model it is drawn from, by name;
 * null is the code-made crystal (render/city/pickupView).
 *
 * David's Gemini-generated doll now replaces the crystal visually; the crystal
 * remains its loading fallback. Keep the kind's identity for existing runs.
 */
export const PICKUP_KINDS = {
	crystal: { label: 'Protoculture crystal', height: 0.6, model: 'doll/doll' },
	/**
	 * A rooftop doll (#1822, city/roofDolls): the same doll on a roof. Its
	 * height is the crystal's: a doll's size follows its worth on the run
	 * (core/economy/dolls `dollScale`), not its kind.
	 */
	roof: { label: 'Rooftop doll', height: 0.6, model: 'doll/doll' }
} as const satisfies Readonly<
	Record<string, { label: string; height: number; model: string | null }>
>;

export type PickupKind = keyof typeof PICKUP_KINDS;

/**
 * A doll's foot over its floor spot (m): it hovers about knee high
 * (render/city/pickupView draws it there; a Battloid's hand reaches for it,
 * core/guardian/reachTargets).
 */
export const PICKUP_HOVER = 0.55;

export interface Pickup {
	/** `<building>.<floor>`: one a floor, stable across visits. */
	readonly id: string;
	readonly kind: PickupKind;
	readonly building: number;
	/** Storey index in the building's `floors`. */
	readonly floor: number;
	/** The floor spot: y is the floor's top. */
	readonly x: number;
	readonly y: number;
	readonly z: number;
}

/*
 * Taste call (taste:pacing, #439 rule 1, thinned in #654; a guess, not yet
 * seen by David): a building with protoculture keeps 70 m of clear ground, lot
 * to lot, from every other (it was 40). David, 2026-12-10: "theres too much
 * protoculture spread around the city causing the radar to constantly be going
 * off." At 70 m a holder is never across the street nor the next block over,
 * and the 60 m scope seldom holds two: about 120 buildings a city where there
 * were 170, and from anywhere the nearest is within about 140 m, inside the
 * radar's 150 m rim (#415, onfoot/radar).
 */
export const PROTOCULTURE_SPREAD = {
	/** Clear ground between the lots of two buildings that hold protoculture (m). */
	spacing: 70
} as const;

/*
 * Chance of 1, 2 and 3 pickups in a building that holds any: still David's 1
 * to 3 (#361), but most hold one (#654, pacing guess; it was 0.52, 0.32, 0.16).
 * With the wider spacing, about 165 pickups a city where there were 280.
 */
const COUNT_ODDS = [0.7, 0.22, 0.08] as const;
/** Metres between candidate spots. */
const CELL = 0.4;
/** The body's radius against walls and furniture, for the walk (m). */
const WALK = 0.35;
/** A pickup keeps this far from walls and furniture, so it can be reached (m). */
const KEEP = 0.8;
/** And this far from doorways, the stair core's door and the stair hole (m, past the opening). */
const AWAY = 2;
/** The body's height band that a wall box must cross to block it (m over the floor). */
const BODY: readonly [number, number] = [0.3, 1.5];

type Wall = { c: XZ; hx: number; hz: number; cos: number; sin: number };
type Disc = { c: XZ; r: number };

/** The yaw of a box turned about +y. */
const yawOf = (q: { y: number; w: number }) => 2 * Math.atan2(q.y, q.w);

function wallsOf(floor: Floor): Wall[] {
	const out: Wall[] = [];
	for (const b of floor.boxes as readonly Box[]) {
		if (b.center.y + b.half.y < floor.y + BODY[0] || b.center.y - b.half.y > floor.y + BODY[1])
			continue;
		const yaw = yawOf(b.orientation);
		out.push({
			c: [b.center.x, b.center.z],
			hx: b.half.x,
			hz: b.half.z,
			cos: Math.cos(-yaw),
			sin: Math.sin(-yaw)
		});
	}
	return out;
}

/** Metres from (x, z) to a wall box's plan footprint: 0 inside. */
function wallDistance(w: Wall, x: number, z: number): number {
	const dx = x - w.c[0],
		dz = z - w.c[1];
	const lx = w.cos * dx + w.sin * dz,
		lz = -w.sin * dx + w.cos * dz;
	return Math.hypot(Math.max(Math.abs(lx) - w.hx, 0), Math.max(Math.abs(lz) - w.hz, 0));
}

function insidePolygon(poly: readonly XZ[], p: XZ): boolean {
	let inside = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [xi, zi] = poly[i]!;
		const [xj, zj] = poly[j]!;
		if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi)
			inside = !inside;
	}
	return inside;
}

const rectDistance = (r: Rect, x: number, z: number) =>
	Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

/** The doorways of a floor, as discs: perimeter doors, partition gaps, the stair core's door, street doors. */
function doorDiscs(inside: Interior, floor: Floor): Disc[] {
	const out: Disc[] = [{ c: inside.stair.door, r: 0.5 }];
	const along = (a: XZ, b: XZ, m: number): XZ => {
		const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
		return [a[0] + ((b[0] - a[0]) * m) / l, a[1] + ((b[1] - a[1]) * m) / l];
	};
	for (const w of floor.perimeter)
		for (const d of w.doors)
			out.push({ c: along(w.a, w.b, (d.u0 + d.u1) / 2), r: (d.u1 - d.u0) / 2 });
	for (const w of floor.walls)
		for (const g of w.gaps)
			out.push({ c: along(w.a, w.b, (g.from + g.to) / 2), r: (g.to - g.from) / 2 });
	for (const d of inside.doors)
		if (d.street && Math.abs(d.y0 - floor.y) < 3)
			out.push({
				c: [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2],
				r: Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) / 2
			});
	return out;
}

/** What a floor's furniture takes: a disc round each piece. */
function pieces(placements: readonly Placement[]): Disc[] {
	const out: Disc[] = [];
	for (const p of placements) {
		const [w, h, d] = itemSize(p.item);
		if (h < 0.15) continue;
		out.push({ c: [p.x, p.z], r: (Math.hypot(w, d) / 2) * p.scale });
	}
	return out;
}

/** Metres a side of nearBuckets' buckets. */
const BUCKET = 2;

/**
 * The walls and pieces that could come within the widest clearance asked
 * (KEEP) of a point in (x0, z0)–(x1, z1), by bucket. `at` gives a point's
 * bucket, or null outside the area (then every one is checked).
 */
function nearBuckets(
	walls: readonly Wall[],
	stuff: readonly Disc[],
	x0: number,
	z0: number,
	x1: number,
	z1: number
) {
	const nx = Math.floor((x1 - x0) / BUCKET) + 1,
		nz = Math.floor((z1 - z0) / BUCKET) + 1;
	const buckets = Array.from({ length: nx * nz }, () => ({
		walls: [] as Wall[],
		stuff: [] as Disc[]
	}));
	// A little over the widest clearance, so rounding never drops a candidate.
	const pad = Math.max(KEEP, WALK) + 0.05;
	const add = (c: XZ, reach: number, put: (b: (typeof buckets)[number]) => void) => {
		const i0 = Math.max(0, Math.floor((c[0] - reach - x0) / BUCKET)),
			i1 = Math.min(nx - 1, Math.floor((c[0] + reach - x0) / BUCKET)),
			j0 = Math.max(0, Math.floor((c[1] - reach - z0) / BUCKET)),
			j1 = Math.min(nz - 1, Math.floor((c[1] + reach - z0) / BUCKET));
		for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) put(buckets[j * nx + i]!);
	};
	for (const w of walls) add(w.c, Math.hypot(w.hx, w.hz) + pad, (b) => b.walls.push(w));
	for (const s of stuff) add(s.c, s.r + pad, (b) => b.stuff.push(s));
	return {
		at(x: number, z: number) {
			if (x < x0 || z < z0 || x > x1 || z > z1) return null;
			const i = Math.min(nx - 1, Math.floor((x - x0) / BUCKET)),
				j = Math.min(nz - 1, Math.floor((z - z0) / BUCKET));
			return buckets[j * nx + i]!;
		}
	};
}

/**
 * The spots on one floor a pickup could stand on: reachable on foot, clear of
 * everything, away from doors and stairs. Sorted by position, so the same
 * floor gives the same list. `everyOne` checks each cell against every wall
 * and piece, as before #675: the reference the tests hold the quick way to.
 */
export function spotsOn(
	inside: Interior,
	k: number,
	furniture: readonly Placement[],
	everyOne = false
): XZ[] {
	const floor = inside.floors[k]!;
	const walls = wallsOf(floor);
	const stuff = pieces(furniture.filter((p) => p.y >= floor.y - 0.01 && p.y < floor.ceiling));
	const doors = doorDiscs(inside, floor);
	const core = inside.stair.core;
	const hole = floor.floorHole;
	// Open wells (#409): their flights, the holes and the rails round them.
	const wells = wellFootprints(inside, k);

	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	for (const [x, z] of floor.outline) {
		x0 = Math.min(x0, x);
		x1 = Math.max(x1, x);
		z0 = Math.min(z0, z);
		z1 = Math.max(z1, z);
	}
	const nx = Math.ceil((x1 - x0) / CELL) + 1,
		nz = Math.ceil((z1 - z0) / CELL) + 1;

	// What can block a cell, by bucket (#675): each wall and piece is listed in
	// every bucket its reach (its own size and the widest clearance asked)
	// overlaps, so a cell checks only those near it, not the floor's every one.
	// The same test on fewer candidates: the same spots, many times quicker.
	const near = nearBuckets(walls, stuff, x0, z0, x0 + (nx - 1) * CELL, z0 + (nz - 1) * CELL);
	const clear = (x: number, z: number, r: number) => {
		const b = everyOne ? null : near.at(x, z);
		for (const w of b ? b.walls : walls) if (wallDistance(w, x, z) < r) return false;
		for (const s of b ? b.stuff : stuff)
			if (Math.hypot(x - s.c[0], z - s.c[1]) < s.r + r) return false;
		return true;
	};
	const walkable = (x: number, z: number) =>
		insidePolygon(floor.outline, [x, z]) &&
		rectDistance(core, x, z) > WALK &&
		(!hole || rectDistance(hole, x, z) > WALK) &&
		wells.every((r) => rectDistance(r, x, z) > WALK) &&
		clear(x, z, WALK);
	const at = (i: number, j: number): XZ => [x0 + i * CELL, z0 + j * CELL];
	const open = new Uint8Array(nx * nz);
	for (let j = 0; j < nz; j++)
		for (let i = 0; i < nx; i++) {
			const [x, z] = at(i, j);
			open[j * nx + i] = walkable(x, z) ? 1 : 0;
		}

	// Where you come onto the floor: the stair core's door, and the street doors on the ground.
	const starts: XZ[] = [inside.stair.door];
	for (const d of inside.doors)
		if (d.street && Math.abs(d.y0 - floor.y) < 3)
			starts.push([(d.a[0] + d.b[0]) / 2 - d.out[0] * 1, (d.a[1] + d.b[1]) / 2 - d.out[1] * 1]);
	const reached = new Uint8Array(nx * nz);
	const queue: number[] = [];
	for (const s of starts) {
		const ci = Math.round((s[0] - x0) / CELL),
			cj = Math.round((s[1] - z0) / CELL);
		let best = -1,
			bestD = Infinity;
		for (let j = Math.max(0, cj - 6); j <= Math.min(nz - 1, cj + 6); j++)
			for (let i = Math.max(0, ci - 6); i <= Math.min(nx - 1, ci + 6); i++) {
				if (!open[j * nx + i]) continue;
				const d = (i - ci) ** 2 + (j - cj) ** 2;
				if (d < bestD) {
					bestD = d;
					best = j * nx + i;
				}
			}
		if (best >= 0 && !reached[best]) {
			reached[best] = 1;
			queue.push(best);
		}
	}
	for (let head = 0; head < queue.length; head++) {
		const n = queue[head]!;
		const i = n % nx,
			j = (n - i) / nx;
		for (const [di, dj] of [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1]
		] as const) {
			const a = i + di,
				b = j + dj;
			if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
			const m = b * nx + a;
			if (open[m] && !reached[m]) {
				reached[m] = 1;
				queue.push(m);
			}
		}
	}

	const out: XZ[] = [];
	for (let j = 0; j < nz; j++)
		for (let i = 0; i < nx; i++) {
			if (!reached[j * nx + i]) continue;
			const [x, z] = at(i, j);
			if (!clear(x, z, KEEP)) continue;
			if (rectDistance(core, x, z) < AWAY) continue;
			if (hole && rectDistance(hole, x, z) < AWAY) continue;
			if (doors.some((d) => Math.hypot(x - d.c[0], z - d.c[1]) < d.r + AWAY)) continue;
			out.push([x, z]);
		}
	return out;
}

export interface PickupOptions {
	/** Office interiors (#317) is on: avoid the office pack's furniture too. */
	readonly offices?: boolean;
}

/** How many pickups a building that holds any holds, from one roll: 1 to 3. */
function countFor(roll: number): number {
	let n = 0;
	for (let acc = 0; n < COUNT_ODDS.length - 1; n++) {
		acc += COUNT_ODDS[n]!;
		if (roll < acc) break;
	}
	return n + 1;
}

const counts = new WeakMap<CityLayout, ReadonlyMap<number, number>>();

/**
 * The city's protoculture (#439, rule 1): how many pickups each building
 * holds, by building id; a building left out holds none. The buildings are
 * spread so their lots keep `PROTOCULTURE_SPREAD.spacing` apart, so no two
 * pickups in different buildings are nearer than that; none up a dead end
 * (rule 6), and every one reached on legs (rule 7, city/reach). The same for the same
 * city seed; worked out once a layout.
 */
export function protocultureCounts(layout: CityLayout): ReadonlyMap<number, number> {
	let out = counts.get(layout);
	if (out) return out;
	const rnd = seeded(((layout.seed * 31 + 439) ^ 0x5bd1e995) >>> 0);
	const ids = layout.buildings.map((_, i) => i);
	const lot = (i: number) => layout.buildings[i]!.lot;
	const holders = spread(ids, lot, rnd, {
		...PROTOCULTURE_SPREAD,
		// Rules 6 and 7: the city's best pickups, never up a dead end, and reached on legs.
		where: (i) => lotOnLegs(layout, lot(i)) && !deadEndLot(layout, lot(i))
	});
	out = new Map(holders.map((i) => [i, countFor(rnd())]));
	counts.set(layout, out);
	return out;
}

/** How many pickups building `id` holds: 0 to 3. */
export const protocultureCount = (layout: CityLayout, id: number): number =>
	protocultureCounts(layout).get(id) ?? 0;

/** The order a building's floors are tried in, and how many it holds. */
function plan(layout: CityLayout, inside: Interior) {
	const rnd = seeded(((inside.seed * 31 + 361) ^ 0x7f4a7c15) >>> 0);
	const want = Math.min(protocultureCount(layout, inside.id), inside.floors.length);
	const order = inside.floors.map((_, k) => k);
	if (want === 0) return { rnd, want, order };
	for (let i = order.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[order[i], order[j]] = [order[j]!, order[i]!];
	}
	return { rnd, want, order };
}

/**
 * The floors a building's protoculture is on, from the roll alone: a few
 * milliseconds where `pickupsFor` takes hundreds, so the radar (#415) can ask
 * of every building near. It agrees with `pickupsFor` unless a floor has no
 * clear spot, when that one tries the next floor: a guess, until the
 * building's own pickups are placed.
 */
export function pickupFloors(layout: CityLayout, inside: Interior): number[] {
	const { want, order } = plan(layout, inside);
	return order.slice(0, want).sort((a, b) => a - b);
}

/**
 * The radar's guess (#415): the floors a building's protoculture is on, and
 * their heights. Builds its own interior (a few ms), not the on-foot world's
 * few kept ones: asking that of every building near would push out the one
 * the pilot is in.
 */
export function pickupGuess(layout: CityLayout, id: number): { floor: number; y: number }[] {
	// Most buildings hold none (#439): no need to build their interiors to say so.
	if (!protocultureCount(layout, id)) return [];
	const inside = interiorFor(layout, id);
	return pickupFloors(layout, inside).map((floor) => ({ floor, y: inside.floors[floor]!.y }));
}

/**
 * A building's protoculture: none to three (the city's call, `protocultureCounts`),
 * one to a floor, each a reachable, clear spot. The same for the same city,
 * building and options.
 */
export function pickupsFor(
	layout: CityLayout,
	inside: Interior,
	options: PickupOptions = {}
): Pickup[] {
	const steps = pickupsSteps(layout, inside, options);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
	}
}

/**
 * `pickupsFor` a slice at a time (#675): a floor's furniture, a floor's
 * offices, a floor's spots, each a `next()`, so the work can be done a little
 * a frame ahead of the pilot instead of all at once as they walk in. The same
 * pickups.
 */
export function* pickupsSteps(
	layout: CityLayout,
	inside: Interior,
	options: PickupOptions = {}
): Generator<void, Pickup[], void> {
	const { rnd, want, order } = plan(layout, inside);
	if (want === 0) return [];
	const plain = yield* furnishInteriorSteps(inside);
	const out: Pickup[] = [];
	for (const k of order) {
		if (out.length >= want) break;
		const floor = inside.floors[k]!;
		let furniture = plain;
		if (options.offices) {
			furniture = [...plain, ...furnishOfficeFloor(inside, k), ...shopFitOf(inside, k)];
			yield;
		}
		const spots = spotsOn(inside, k, furniture);
		const spot = spots[Math.floor(rnd() * spots.length)];
		if (spot)
			out.push({
				id: `${inside.id}.${k}`,
				kind: 'crystal',
				building: inside.id,
				floor: k,
				x: spot[0],
				y: floor.y,
				z: spot[1]
			});
		yield;
	}
	return out.sort((a, b) => a.floor - b.floor);
}
