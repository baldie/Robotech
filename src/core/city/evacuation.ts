// Signs of the evacuation in Macross City (#336). Engine-free: where the smoke
// columns rise and what burns at their feet, the cars bunched where traffic
// tried to get out, the few things dropped by people who ran, and the rubble
// and glass round the fires. render/city/evacuationView.ts draws it.
//
// Options > Experimental > Evacuation signs. Off, nothing here runs.
//
// Few and telling, never a carpet: a handful of columns, a handful of queues,
// and at most MAX_THINGS_PER_BLOCK things in a block. Nothing moves but the
// smoke, which climbs each column's path as soft puffs (#402, core/smoke/column),
// and the fires' flicker, and the fires are small.
//
// Everything is laid out on a random stream of its own (`seed * 31 + 336`), so
// the layout's shared stream is never shifted (#337, layout.ts spendRoofDraws),
// and the same seed always gives the same city, whatever the power.
import { inMouth } from './tunnel';
import { footGround, offRoad } from './ground';
import { topOver } from '../world/placement';
import { seeded } from '../breach/random';
import {
	carOverlaps,
	ENTRY_APRON,
	entryAprons,
	facing,
	footprint,
	leftOpen,
	OPEN_DOORS,
	towardStreet,
	WALL_BANDS,
	type Placement
} from './dressing';
import {
	FRONT_KINDS,
	FRONT_THINGS,
	MARKET_THINGS,
	shopFronts,
	shopThing,
	TIPPED
} from './evacuationGoods';
import { isCar, itemSize, type ItemRef } from './kits';
import { CITY, SIDEWALK, type CityLayout, type Rect, type Street } from './layout';
import { groundAt, levelsOf, tramPylons } from './levels';
import { openRoad, pointAt, wayLength } from './ways';

/** The pavement's top (the kerb, render/city/build.ts ground). */
export const PAVEMENT = 0.25;
/** A block's things: never more than this, and fewer on a phone. */
export const MAX_THINGS_PER_BLOCK = 3;
export const MAX_THINGS_PER_BLOCK_LOW = 2;
/** Smoke columns: two to four. */
export const SMOKE_RANGE = { desktop: [3, 4], lowPower: [2, 2] } as const;
/** The least distance (m) between two columns' feet, for the spread. */
const SMOKE_APART = 420;
/** Where a column's top ends: under the ceiling's girders, with room for the puffs' own height. */
export const SMOKE_TOP = CITY.ceiling - CITY.girderDepth - 6;

/**
 * Things people left on the pavement, on the ground and clear of every wall.
 * No roller shutter (#950): a shopfront is glass bays, sliding doors and
 * narrow piers now (#420, #923), with no opening one could close, so one
 * hung there floated over the glass beside the door. CutList.md.
 */
export type ThingKind =
	| 'suitcase'
	| 'bag'
	| 'bike'
	| 'papers'
	| 'sign'
	// What a shopping street left (#1212): kit items from the Supermarket pack
	// (the `marketprops` kit), drawn as instances, not shapes (evacuationGoods.ts).
	| 'cart'
	| 'basket'
	| 'handtruck'
	| 'box'
	// A bakery's and a cafe's (#1280): kit items from kits the street already draws.
	| 'tray'
	| 'menu'
	| 'stool';

/** The five kinds of before #1212: drawn as shapes (render/city/evacuationGeometry). */
export const OLD_THING_KINDS: readonly ThingKind[] = ['suitcase', 'bag', 'bike', 'papers', 'sign'];

/** Metres on plan each kind keeps clear around it. */
export const THING_REACH: Readonly<Record<ThingKind, number>> = {
	suitcase: 0.8,
	bag: 0.8,
	bike: 1.3,
	papers: 0.8,
	sign: 1.0,
	// The kit's own sizes at GOODS_SCALE (evacuationGoods.ts), half the diagonal and a hand more:
	// a cart 0.58 x 1.06 m (on its side, 0.58 x 1.02), a basket 0.49 x 0.36, a
	// hand truck 0.56 x 0.45, the open box 0.61 x 0.72.
	cart: 1.0,
	basket: 0.7,
	handtruck: 0.8,
	box: 0.8,
	// #1280: a tray (the tote) 0.79 x 0.42, a menu board 0.63 x 0.52 (flat, 0.63 x 1.03),
	// a stool 0.44 x 0.44 (on its side, 0.44 x 0.55).
	tray: 0.7,
	menu: 0.8,
	stool: 0.6
};

export interface Thing {
	readonly kind: ThingKind;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Radians about +y. */
	readonly yaw: number;
	/** Picks a colour, a size, a shape within the kind: 0-1. */
	readonly variant: number;
	/** The block (grid cell) it lies in: i * 100 + j. */
	readonly block: number;
	/** Lying on its side (#1212: some carts went over as people ran). Absent: upright. */
	readonly tipped?: true;
}

export interface Puff {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Half-widths across and up, metres. */
	readonly rx: number;
	readonly ry: number;
	/** Which of the three greys: 0 light, 2 dark. */
	readonly grey: 0 | 1 | 2;
	/** Which drift group it moves with: 0 the foot of the column, 2 the sheet under the ceiling. */
	readonly tier: 0 | 1 | 2;
	/** Turns the puff about +y, so no two read alike. */
	readonly yaw: number;
}

export interface Smoke {
	readonly kind: 'car' | 'crater';
	readonly x: number;
	readonly z: number;
	/** The burning thing's top: the fire stands here. */
	readonly fire: { readonly x: number; readonly y: number; readonly z: number };
	readonly puffs: readonly Puff[];
}

export interface Debris {
	readonly kind: 'rubble' | 'glass';
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
	/** Metres across. */
	readonly size: number;
	/** The smoke source it lies round. */
	readonly smoke: number;
}

export interface Evacuation {
	readonly smokes: readonly Smoke[];
	/** Cars to stand beside the layout's (props.ts draws them, biome.ts collides with them). */
	readonly cars: readonly Placement[];
	readonly things: readonly Thing[];
	readonly debris: readonly Debris[];
}

export interface EvacuationOptions {
	readonly lowPower: boolean;
	/**
	 * What was left on the pavements (#1212, standard since #1252):
	 * `shops` (the default) adds carts, baskets, hand trucks and boxes outside
	 * the shops; `old` the five kinds of before, every thing where it stood.
	 */
	readonly things?: 'shops' | 'old';
}

interface Obb {
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
	/** Half width (local x) and half depth (local z). */
	readonly hw: number;
	readonly hd: number;
}

const obbOf = (c: Pick<Placement, 'item' | 'x' | 'z' | 'yaw' | 'scale'>): Obb => {
	const [w, , d] = itemSize(c.item);
	return { x: c.x, z: c.z, yaw: c.yaw, hw: (w * c.scale) / 2, hd: (d * c.scale) / 2 };
};

/** Babylon's yaw: local x -> (cos, -sin), local z -> (sin, cos). */
const axes = (yaw: number) => {
	const c = Math.cos(yaw),
		s = Math.sin(yaw);
	return [
		[c, -s],
		[s, c]
	] as const;
};

/** How far a turned rectangle's corners reach from its centre, a hair over, so rounding never leaves one out. */
const corner = (o: Obb) => Math.sqrt(o.hw * o.hw + o.hd * o.hd) + 1e-6;

/** Is (x, z) farther than `r` from a turned rectangle for certain, by its centre alone (#3113)? False says nothing. */
function wellOff(o: Obb, x: number, z: number, r: number): boolean {
	const dx = x - o.x,
		dz = z - o.z,
		far = corner(o) + r;
	return dx * dx + dz * dz > far * far;
}

/** Whether two turned rectangles, each grown by `margin`, overlap (separating axes). */
export function obbOverlap(a: Obb, b: Obb, margin = 0): boolean {
	const dx = b.x - a.x,
		dz = b.z - a.z;
	// Centres this far apart are at least 1/√2 of it apart along one of a's own two axes (#3113).
	const far = corner(a) + corner(b) + margin;
	if (dx * dx + dz * dz > 2 * far * far) return false;
	for (const [ux, uz] of [...axes(a.yaw), ...axes(b.yaw)]) {
		const ra =
			a.hw * Math.abs(ux * axes(a.yaw)[0][0] + uz * axes(a.yaw)[0][1]) +
			a.hd * Math.abs(ux * axes(a.yaw)[1][0] + uz * axes(a.yaw)[1][1]);
		const rb =
			b.hw * Math.abs(ux * axes(b.yaw)[0][0] + uz * axes(b.yaw)[0][1]) +
			b.hd * Math.abs(ux * axes(b.yaw)[1][0] + uz * axes(b.yaw)[1][1]);
		if (Math.abs(dx * ux + dz * uz) >= ra + rb + margin) return false;
	}
	return true;
}

/** How far a point is from a turned rectangle (0 inside it). */
export function obbDistance(o: Obb, x: number, z: number): number {
	const [[cx, cz], [sx, sz]] = axes(o.yaw);
	const u = (x - o.x) * cx + (z - o.z) * cz;
	const v = (x - o.x) * sx + (z - o.z) * sz;
	return Math.hypot(Math.max(Math.abs(u) - o.hw, 0), Math.max(Math.abs(v) - o.hd, 0));
}

/** Radius a layout prop keeps clear, by kind: 0 for the ones that are not on the ground or are drawn elsewhere. */
const PROP_RADIUS: Partial<Record<string, number>> = {
	lamp: 0.7,
	tree: 1.6,
	planter: 3.4,
	bench: 1.8,
	signal: 1.0,
	shrub: 1.2
};

/** River City's (#1044): the same mix of small cars, sedans and vans, one draw each. */
const RIVER_JAMS: readonly [ItemRef, number][] = [
	['rivercars/hatch', 0.2],
	['rivercars/ev', 0.15],
	['rivercars/classic', 0.1],
	['rivercars/sedan', 0.25],
	['rivercars/taxi', 0.1],
	['rivercars/van', 0.2]
];

function jamCar(rnd: () => number, jams: readonly [ItemRef, number][]): ItemRef {
	let r = rnd();
	for (const [item, w] of jams) {
		if ((r -= w) < 0) return item;
	}
	return jams[0]![0];
}

/** What stands on the ground and must not be stood on or in: the one test every placement asks. */
class Obstacles {
	private readonly circles: { x: number; z: number; r: number }[] = [];
	private readonly cars: Obb[] = [];
	private readonly rects: Rect[] = [];
	private readonly aprons: Rect[];
	private readonly layout: CityLayout;
	/** The jam cars and their shares: River City's (#1044). */
	readonly jams: readonly [ItemRef, number][] = RIVER_JAMS;
	constructor(layout: CityLayout, placed: readonly Placement[]) {
		this.layout = layout;
		this.aprons = [...entryAprons(layout), ...levelsOf(layout).ramps];
		for (const b of layout.buildings) for (const p of b.parts) this.rects.push(p);
		for (const b of layout.bridges) this.rects.push(b);
		for (const g of layout.gantries) this.rects.push(g);
		for (const o of levelsOf(layout).overpasses) this.rects.push(o);
		for (const p of layout.props) {
			const r = PROP_RADIUS[p.kind];
			if (r && p.y <= groundAt(layout, p.x, p.z) + 0.01)
				this.circles.push({ x: p.x, z: p.z, r: r * (p.kind === 'tree' ? p.size : 1) });
		}
		for (const p of layout.highway?.pylons ?? []) this.circles.push({ x: p.x, z: p.z, r: 3.5 });
		for (const g of layout.gantries)
			for (const z of g.posts) this.circles.push({ x: (g.x0 + g.x1) / 2, z, r: 1.4 });
		const tram = levelsOf(layout).tram;
		if (tram) for (const p of tramPylons(tram)) this.circles.push({ x: p.x, z: p.z, r: 2.2 });
		for (const p of placed) this.add(p);
	}
	/** A placement now stands here. */
	add(p: Placement) {
		if (p.y > 1 + groundAt(this.layout, p.x, p.z)) return;
		if (isCar(p.item)) this.cars.push(obbOf(p));
		else this.circles.push({ x: p.x, z: p.z, r: footprint(p.clearAs ?? p.item, p.scale) * 0.9 });
	}
	addThing(x: number, z: number, r: number) {
		this.circles.push({ x, z, r });
	}
	/** Whether a disc of radius r at (x, z) is on open street-level ground. */
	free(x: number, z: number, r: number): boolean {
		if (x < CITY.x0 + 12 || x > CITY.x1 - 140 || z < CITY.z0 + 12 || z > CITY.z1 - 12) return false;
		if (groundAt(this.layout, x, z) !== 0) return false;
		for (const c of this.circles) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
		for (const c of this.cars) if (!wellOff(c, x, z, r) && obbDistance(c, x, z) < r) return false;
		for (const q of this.rects)
			if (x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r) return false;
		for (const q of this.aprons)
			if (x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r) return false;
		// The avenue's median and a superblock's closed street are no road (#664).
		return openRoad(this.layout, x, z, r);
	}
	/** Whether a car's turned footprint is on open ground, clear of every other car by `gap`. */
	carFree(c: Obb, gap = 0.4): boolean {
		for (const o of this.cars) if (obbOverlap(c, o, gap)) return false;
		const corners = [
			[c.hw, c.hd],
			[-c.hw, c.hd],
			[c.hw, -c.hd],
			[-c.hw, -c.hd],
			[0, c.hd],
			[0, -c.hd]
		] as const;
		const [[cx, cz], [sx, sz]] = axes(c.yaw);
		// The few circles any of it could meet, not all the city's at every corner (#3113).
		const near = this.circles.filter((q) => !wellOff(c, q.x, q.z, q.r + 0.2));
		for (const [u, v] of corners) {
			const x = c.x + u * cx + v * sx,
				z = c.z + u * cz + v * sz;
			// Open ground at the corner (a lamp post, a tree, a building, a ramp's foot).
			for (const q of near) if (Math.hypot(q.x - x, q.z - z) < q.r + 0.2) return false;
			for (const q of this.rects)
				if (x > q.x0 - 0.3 && x < q.x1 + 0.3 && z > q.z0 - 0.3 && z < q.z1 + 0.3) return false;
			for (const q of this.aprons) if (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1) return false;
			if (!openRoad(this.layout, x, z, 0.3)) return false;
		}
		for (const q of near) if (obbDistance(c, q.x, q.z) < q.r) return false;
		return true;
	}
	addCar(p: Placement) {
		this.cars.push(obbOf(p));
	}
}

const carPlacement = (item: ItemRef, x: number, y: number, z: number, yaw: number): Placement => ({
	item,
	x,
	y,
	z,
	yaw,
	scale: 1,
	prop: -1
});

/** How far a point is from the nearest hold wall. */
const awayFromWalls = (x: number, z: number) =>
	Math.min(x - CITY.x0, CITY.x1 - x, z - CITY.z0, CITY.z1 - z);

/** Whether (x, z) is under or beside the elevated highway's road, with `slack` to spare. */
function nearHighway(layout: CityLayout, x: number, z: number, slack: number): boolean {
	const hw = layout.highway;
	if (!hw) return false;
	for (const s of hw.spans) {
		const dx = x - s.x,
			dz = z - s.z;
		const along = dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw);
		const across = dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw);
		if (Math.abs(along) < s.length / 2 + slack && Math.abs(across) < hw.width / 2 + slack)
			return true;
	}
	return false;
}

interface Block extends Rect {
	readonly i: number;
	readonly j: number;
}

/** The grid's blocks, kerb to kerb: the pavement's rectangle. */
function blocksOf(layout: CityLayout): Block[] {
	const across = layout.streets.filter((s) => s.axis === 'z').sort((a, b) => a.at - b.at);
	const along = layout.streets.filter((s) => s.axis === 'x').sort((a, b) => a.at - b.at);
	const out: Block[] = [];
	for (let i = 0; i + 1 < across.length; i++)
		for (let j = 0; j + 1 < along.length; j++)
			out.push({
				i,
				j,
				x0: across[i]!.at + across[i]!.width / 2,
				x1: across[i + 1]!.at - across[i + 1]!.width / 2,
				z0: along[j]!.at + along[j]!.width / 2,
				z1: along[j + 1]!.at - along[j + 1]!.width / 2
			});
	return out;
}

const range = (rnd: () => number, a: number, b: number) => a + rnd() * (b - a);

/** The yaw of a car travelling along `axis` in direction `dir`. */
const laneYaw = (axis: 'x' | 'z', dir: 1 | -1) =>
	(axis === 'x' ? Math.PI / 2 : 0) + (dir > 0 ? 0 : Math.PI);

/** The lane's centre line across the street, for a car going `dir`: one lane each way. */
function laneAt(s: Street, dir: 1 | -1): number {
	const carriage = (s.width - s.median) / 2;
	return s.at + dir * (s.median / 2 + carriage / 2);
}

/**
 * The cars stopped nose to tail in one lane, the head `from` metres along the
 * street's axis and the rest behind it: each a little askew and off the lane's
 * line. Cars that would stand on something are left out.
 */
function queue(
	rnd: () => number,
	obstacles: Obstacles,
	s: Street,
	dir: 1 | -1,
	from: number,
	n: number,
	out: Placement[]
): void {
	// `nose` is where the next car's front bumper stands along the street's axis.
	let nose = from;
	for (let k = 0; k < n; k++) {
		const item = jamCar(rnd, obstacles.jams);
		const [w, , d] = itemSize(item);
		const centre = nose - dir * (d / 2);
		nose = centre - dir * (d / 2 + range(rnd, 0.5, 1.5));
		const across = laneAt(s, dir) + (rnd() - 0.5) * Math.min(1.2, (s.width - s.median) / 2 - w - 1);
		const heading = laneYaw(s.axis, dir) + (rnd() - 0.5) * 0.3;
		const [x, z] = s.axis === 'x' ? [centre, across] : [across, centre];
		const car = carPlacement(item, x, 0, z, heading);
		if (!obstacles.carFree(obbOf(car))) continue;
		obstacles.addCar(car);
		out.push(car);
	}
}

export function evacuate(
	layout: CityLayout,
	{ lowPower, things: leftBehind = 'shops' }: EvacuationOptions,
	placed: readonly Placement[]
): Evacuation {
	const rnd = seeded(layout.seed * 31 + 336);
	// The shops' things (#1212) on a stream of their own, so the old kinds' draws never shift.
	const shopRnd = leftBehind === 'shops' ? seeded(layout.seed * 43 + 1212) : null;
	const fronts = leftBehind === 'shops' ? shopFronts(layout) : [];
	const obstacles = new Obstacles(layout, placed);
	const cars: Placement[] = [];
	const smokes: Smoke[] = [];
	const debris: Debris[] = [];
	const things: Thing[] = [];
	const streets = layout.streets;

	// Smoke: a car or a crater burning in a street, spread across the hold.
	const wanted = (lowPower ? SMOKE_RANGE.lowPower : SMOKE_RANGE.desktop) as readonly [
		number,
		number
	];
	const nSmoke = wanted[0] + Math.floor(rnd() * (wanted[1] - wanted[0] + 1));
	const feet: [number, number][] = [];
	for (let tries = 0; smokes.length < nSmoke && tries < 600; tries++) {
		const apart = tries < 300 ? SMOKE_APART : SMOKE_APART / 2;
		const s = streets[Math.floor(rnd() * streets.length)]!;
		const along = range(rnd, s.from + 60, s.to - 60);
		const lane = s.at + (rnd() < 0.5 ? -1 : 1) * range(rnd, 3, Math.max(4, s.width / 2 - 4));
		const [x, z] = s.axis === 'x' ? [along, lane] : [lane, along];
		if (feet.some(([fx, fz]) => Math.hypot(fx - x, fz - z) < apart)) continue;
		if (nearHighway(layout, x, z, 14) || !obstacles.free(x, z, 9) || awayFromWalls(x, z) < 90)
			continue;
		const kind: Smoke['kind'] = rnd() < 0.5 ? 'car' : 'crater';
		let top = 0.2;
		if (kind === 'car') {
			const item = jamCar(rnd, obstacles.jams);
			const car = carPlacement(item, x, 0, z, rnd() * Math.PI * 2);
			if (!obstacles.carFree(obbOf(car), 2)) continue;
			obstacles.addCar(car);
			cars.push(car);
			top = itemSize(item)[1] * 0.9;
		}
		feet.push([x, z]);
		smokes.push({
			kind,
			x,
			z,
			fire: { x, y: top, z },
			puffs: columnPuffs(rnd, x, z, top, lowPower)
		});
	}
	// Rubble and glass round each fire, nowhere else.
	smokes.forEach((smoke, index) => {
		const n = lowPower ? 3 : 6;
		for (let k = 0; k < n * 2; k++) {
			if (debris.filter((d) => d.smoke === index).length >= (lowPower ? 6 : 12)) break;
			const a = rnd() * Math.PI * 2;
			const r = range(rnd, smoke.kind === 'car' ? 3.2 : 1.6, 8);
			const x = smoke.x + Math.cos(a) * r,
				z = smoke.z + Math.sin(a) * r;
			const glass = k % 2 === 1;
			if (!obstacles.free(x, z, 0.4)) continue;
			debris.push({
				kind: glass ? 'glass' : 'rubble',
				x,
				y: 0,
				z,
				yaw: rnd() * Math.PI * 2,
				size: glass ? range(rnd, 0.3, 0.6) : range(rnd, 0.5, 1.3),
				smoke: index
			});
		}
	});

	// Jams: bunched at crossings, where traffic was trying to get out.
	const crossings: { x: number; z: number; across: Street; along: Street }[] = [];
	for (const along of streets.filter((s) => s.axis === 'x'))
		for (const across of streets.filter((s) => s.axis === 'z'))
			if (across.at > along.from + 120 && across.at < along.to - 120)
				crossings.push({ x: across.at, z: along.at, across, along });
	const nJams = lowPower ? 2 : 3;
	const jammed: [number, number][] = [];
	for (let tries = 0, made = 0; made < nJams && tries < 200 && crossings.length; tries++) {
		const c = crossings[Math.floor(rnd() * crossings.length)]!;
		if (jammed.some(([x, z]) => Math.hypot(x - c.x, z - c.z) < 260)) continue;
		if (nearHighway(layout, c.x, c.z, 20) || !obstacles.free(c.x, c.z, 10)) continue;
		// Along either street; toward the crossing from one side.
		const onX = rnd() < 0.5;
		const s = onX ? c.along : c.across;
		const cross = onX ? c.across : c.along;
		const dir: 1 | -1 = rnd() < 0.5 ? 1 : -1;
		const centre = onX ? c.x : c.z;
		const stop = centre - dir * (cross.width / 2 + 2.5);
		const before = cars.length;
		queue(rnd, obstacles, s, dir, stop, lowPower ? 4 : 5, cars);
		// A shorter line in the other lane, stopped short of the crossing too.
		queue(
			rnd,
			obstacles,
			s,
			-dir as 1 | -1,
			centre + dir * (cross.width / 2 + 2.5 + range(rnd, 0, 8)),
			lowPower ? 2 : 3,
			cars
		);
		if (cars.length - before < 3) {
			cars.length = before;
			continue;
		}
		jammed.push([c.x, c.z]);
		made++;
	}

	// The avenue's (#664): a jam or two backed up from its crossings, the main drag out.
	for (const w of (layout.ways ?? []).filter((q) => q.kind === 'avenue')) {
		const total = wayLength(w);
		const want = lowPower ? 1 : 2;
		const lane = (w.width - w.median) / 2 / w.lanes;
		for (let tries = 0, made = 0; made < want && tries < 40 && w.crossings.length; tries++) {
			const [c0, c1] = w.crossings[Math.floor(rnd() * w.crossings.length)]!;
			const dir: 1 | -1 = rnd() < 0.5 ? 1 : -1;
			// Stopped short of the crossing, in two or three of its lanes, toward it.
			const stop = dir > 0 ? c0 - 8 : c1 + 8;
			if (stop < 40 || stop > total - 40) continue;
			const before = cars.length;
			const lanes = 2 + Math.floor(rnd() * 2);
			for (let k = 0; k < lanes; k++) {
				const o = dir * (w.median / 2 + (k + 0.5) * lane);
				let nose = stop - dir * range(rnd, 0, 4);
				const n = (lowPower ? 3 : 5) - k;
				for (let q = 0; q < n; q++) {
					const item = jamCar(rnd, obstacles.jams);
					const d = itemSize(item)[2];
					const centre = nose - dir * (d / 2);
					nose = centre - dir * (d / 2 + range(rnd, 0.5, 1.5));
					const p = pointAt(w, centre, o + (rnd() - 0.5) * 0.8);
					const car = carPlacement(
						item,
						p.x,
						0,
						p.z,
						p.yaw + (dir > 0 ? 0 : Math.PI) + (rnd() - 0.5) * 0.3
					);
					if (!obstacles.carFree(obbOf(car))) continue;
					obstacles.addCar(car);
					cars.push(car);
				}
			}
			if (cars.length - before < 4) {
				cars.length = before;
				continue;
			}
			made++;
		}
	}

	// The highway's approach: a few nose to tail in one lane of the deck, on the
	// left as they face, like the deck's abandoned cars (dressing.ts deckCars, #2545).
	const hw = layout.highway;
	const onDeck = placed.filter((p) => p.y > 1 && isCar(p.item));
	if (hw && hw.spans.length) {
		const n = lowPower ? 3 : 4;
		for (let tries = 0; tries < 40; tries++) {
			const s = hw.spans[Math.floor(rnd() * hw.spans.length)]!;
			if (s.length < 40) continue;
			const side = rnd() < 0.5 ? -1 : 1;
			const lane = (hw.width / 4) * side;
			const dirYaw = s.yaw + (side > 0 ? Math.PI : 0);
			const start = range(rnd, -s.length / 2 + 8, s.length / 2 - 8 - n * 6);
			const batch: Placement[] = [];
			let t = start;
			for (let k = 0; k < n; k++) {
				const item = jamCar(rnd, obstacles.jams);
				const d = itemSize(item)[2];
				const across = lane + (rnd() - 0.5) * 0.8;
				const sin = Math.sin(s.yaw),
					cos = Math.cos(s.yaw);
				const along = side > 0 ? t + d / 2 : -(t + d / 2);
				const car = carPlacement(
					item,
					s.x + sin * along + cos * across,
					hw.y,
					s.z + cos * along - sin * across,
					dirYaw + (rnd() - 0.5) * 0.14
				);
				batch.push(car);
				t += d + range(rnd, 0.6, 1.4);
			}
			if (
				batch.every((c) => !onDeck.some((o) => obbOverlap(obbOf(c), obbOf(o), 1.2))) &&
				batch.every((c, i) => batch.every((o, j) => i >= j || !obbOverlap(obbOf(c), obbOf(o), 0.3)))
			) {
				for (const c of batch) obstacles.addCar(c);
				cars.push(...batch);
				break;
			}
		}
	}

	const paving = footGround(layout);
	const paved = (x: number, z: number) =>
		paving.some((g) => {
			const top = topOver(g, x, z);
			return top !== null && Math.abs(top - PAVEMENT) < 0.01;
		});

	// One up on the kerb, one nosed into a lamp post.
	const lamps = layout.props.filter(
		(p) => p.kind === 'lamp' && p.y === 0 && groundAt(layout, p.x, p.z) === 0
	);
	const special = (nosed: boolean) => {
		for (let tries = 0; tries < 80 && lamps.length; tries++) {
			const lamp = lamps[Math.floor(rnd() * lamps.length)]!;
			const dir = towardStreet(layout, lamp);
			const item = jamCar(rnd, obstacles.jams);
			const [w, , d] = itemSize(item);
			let car: Placement;
			if (nosed) {
				// Facing the post from the road, its nose a hand short of it.
				const gap = d / 2 + 0.55;
				car = carPlacement(
					item,
					lamp.x + dir[0] * gap,
					0,
					lamp.z + dir[1] * gap,
					facing([-dir[0], -dir[1]]) + (rnd() - 0.5) * 0.12
				);
			} else {
				// Up on the pavement, askew, its tail still over the kerb: on the
				// pavement's side of the lamps (#971 S6: on the road's side its
				// middle hung over the road, the whole car 25 cm in the air).
				const along: [number, number] = [Math.abs(dir[1]), Math.abs(dir[0])];
				const a = range(rnd, 6, 12) * (rnd() < 0.5 ? -1 : 1);
				car = carPlacement(
					item,
					lamp.x + along[0] * a - dir[0] * (w / 2 + 0.3),
					PAVEMENT,
					lamp.z + along[1] * a - dir[1] * (w / 2 + 0.3),
					facing(dir) + Math.PI / 2 + range(rnd, 0.6, 0.9) * (rnd() < 0.5 ? -1 : 1)
				);
			}
			if (!obstacles.carFree(obbOf(car), 0.6)) continue;
			// Up on the kerb, it stands on paving (#971 S6).
			if (car.y === PAVEMENT && !paved(car.x, car.z)) continue;
			obstacles.addCar(car);
			cars.push(car);
			return;
		}
	};
	special(true);
	if (!lowPower) special(false);

	// Left behind: a few telling things on the pavements, a block at a time.
	const cap = lowPower ? MAX_THINGS_PER_BLOCK_LOW : MAX_THINGS_PER_BLOCK;
	const parks = layout.open.filter((o) => o.kind === 'park');
	const KINDS: readonly [ThingKind, number][] = [
		['suitcase', 0.28],
		['bag', 0.2],
		['papers', 0.18],
		['bike', 0.12],
		['sign', 0.1]
	];
	const weight = KINDS.reduce((sum, [, w]) => sum + w, 0);

	for (const b of blocksOf(layout)) {
		const cx = (b.x0 + b.x1) / 2,
			cz = (b.z0 + b.z1) / 2;
		if (groundAt(layout, cx, cz) !== 0) continue;
		if (parks.some((o) => o.x0 < b.x1 && o.x1 > b.x0 && o.z0 < b.z1 && o.z1 > b.z0)) continue;
		const roll = rnd();
		// Most blocks have nothing; a few one thing, fewer two, rarely three.
		const cuts = lowPower ? [0.8, 0.96] : [0.6, 0.88, 0.97];
		const n = Math.min(cap, cuts.filter((c) => roll >= c).length);
		const here: Thing[] = [];
		const block = b.i * 100 + b.j;
		for (let tries = 0; here.length < n && tries < 40; tries++) {
			let r = rnd() * weight;
			let kind: ThingKind = 'suitcase';
			for (const [k, w] of KINDS) {
				if ((r -= w) < 0) {
					kind = k;
					break;
				}
			}
			// Which kerb (0 south, 1 north, 2 west, 3 east), how far along it, and how far in.
			const side = Math.floor(rnd() * 4);
			const len = side < 2 ? b.x1 - b.x0 : b.z1 - b.z0;
			const s = range(rnd, 10, len - 10);
			const depth = range(rnd, 1.6, kind === 'sign' ? 2.4 : SIDEWALK - 1.6);
			const x = side < 2 ? b.x0 + s : side === 2 ? b.x0 + depth : b.x1 - depth;
			const z = side === 0 ? b.z0 + depth : side === 1 ? b.z1 - depth : b.z0 + s;
			const reach = THING_REACH[kind];
			if (!obstacles.free(x, z, reach)) continue;
			// Only on paving (#971 S6): where a way's road or a superblock cut a
			// block's pavement, a thing at PAVEMENT stood 25 cm over the road.
			if (!paved(x, z)) continue;
			if (here.some((t) => Math.hypot(t.x - x, t.z - z) < 10)) continue;
			const yaw = rnd() * Math.PI * 2,
				variant = rnd();
			// Outside a shop, what its customers dropped may stand here instead (#1212):
			// the spot is the old thing's, so the old kinds' stream never moves.
			const shop = shopRnd ? shopThing(shopRnd, fronts, x, z) : null;
			if (shop && obstacles.free(x, z, THING_REACH[shop.kind])) {
				here.push({ kind: shop.kind, x, y: PAVEMENT, z, yaw, variant, block, ...shop.tipped });
				obstacles.addThing(x, z, THING_REACH[shop.kind]);
				continue;
			}
			here.push({ kind, x, y: PAVEMENT, z, yaw, variant, block });
			obstacles.addThing(x, z, reach);
		}
		things.push(...here);
	}

	// Outside a MARKET (#1212): a cart or a basket on its pavement, after every other
	// thing is laid, on the shops' own stream, within the block's cap. Then outside
	// a bakery or a cafe (#1280), the same way on a stream of its own, so the
	// markets' never shift.
	if (shopRnd) {
		const blocks = blocksOf(layout);
		const perBlock = new Map<number, Thing[]>();
		for (const t of things) perBlock.set(t.block, [...(perBlock.get(t.block) ?? []), t]);
		const power = lowPower ? 'lowPower' : 'desktop';
		const leave = (
			f: (typeof layout.signs)[number],
			srnd: () => number,
			pick: () => ThingKind | null
		) => {
			const kind = pick();
			if (!kind) return;
			const tips = TIPPED[kind];
			const tipped = tips !== undefined && srnd() < tips;
			const reach = THING_REACH[kind];
			// Out from the shop's front, a few steps to one side of its sign (and its door).
			const out = [Math.sin(f.yaw), Math.cos(f.yaw)] as const;
			for (let tries = 0; tries < 6; tries++) {
				const depth = range(srnd, 2, 3.6);
				const side = range(srnd, 2, 5) * (srnd() < 0.5 ? -1 : 1);
				const x = f.x + out[0] * depth + out[1] * side,
					z = f.z + out[1] * depth - out[0] * side;
				const b = blocks.find((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
				if (!b || parks.some((o) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1)) continue;
				const block = b.i * 100 + b.j;
				const here = perBlock.get(block) ?? [];
				if (here.length >= cap) break;
				if (!obstacles.free(x, z, reach) || !paved(x, z)) continue;
				if (here.some((t) => Math.hypot(t.x - x, t.z - z) < 10)) continue;
				const t: Thing = {
					kind,
					x,
					y: PAVEMENT,
					z,
					yaw: srnd() * Math.PI * 2,
					variant: srnd(),
					block,
					...(tipped ? { tipped: true as const } : {})
				};
				perBlock.set(block, [...here, t]);
				things.push(t);
				obstacles.addThing(x, z, reach);
				break;
			}
		};
		const street = (f: (typeof layout.signs)[number]) => !f.roof && f.building !== undefined;
		for (const f of layout.signs) {
			if (!street(f) || f.label !== 'MARKET') continue;
			leave(f, shopRnd, () =>
				shopRnd() >= MARKET_THINGS.chance[power]
					? null
					: shopRnd() < MARKET_THINGS.cart
						? 'cart'
						: 'basket'
			);
		}
		const frontRnd = seeded(layout.seed * 47 + 1280);
		for (const f of layout.signs) {
			const kind = street(f) ? FRONT_KINDS[f.label] : undefined;
			if (kind !== 'bakery' && kind !== 'cafe') continue;
			const rule = FRONT_THINGS[kind];
			leave(f, frontRnd, () =>
				frontRnd() >= rule.chance[power]
					? null
					: frontRnd() < rule.first
						? rule.kinds[0]
						: rule.kinds[1]
			);
		}
	}

	// Nothing stands over a tunnel's mouth (#671): the street there is a trench.
	const clear = <T extends { readonly x: number; readonly z: number }>(list: T[]) =>
		layout.tunnel ? list.filter((p) => !inMouth(layout.tunnel, p.x, p.z, 4)) : list;
	// Never in the walls' pilasters, nor on the median (#971 S6), as the parked cars.
	const kept = cars.filter(
		(c) => !WALL_BANDS.some((b) => carOverlaps(c, b)) && (c.y !== 0 || !offRoad(layout, c.x, c.z))
	);
	// Doors left open (#1044), more often than on the streets: people got out and ran.
	const left = leftOpen(clear(kept), seeded(layout.seed * 41 + 1044), OPEN_DOORS.jam);
	return { smokes: clear(smokes), cars: left, things: clear(things), debris: clear(debris) };
}

/**
 * One column's puffs, from the fire's top to the sheet under the ceiling. The
 * puffs crowd at the foot and thin out upward as they swell; the column leans
 * a little; the top spreads flat in wide low puffs. Three greys, lightest on
 * top; three drift groups (tiers), the sheet moving most.
 */
export function columnPuffs(
	rnd: () => number,
	x: number,
	z: number,
	baseY: number,
	lowPower: boolean
): Puff[] {
	// The stem ends a little under the sheet it feeds.
	const top = SMOKE_TOP - 22;
	const height = top - baseY;
	const scale = lowPower ? 1.2 : 1;
	const lean = rnd() * Math.PI * 2;
	const reach = range(rnd, 14, 34);
	const wander = range(rnd, 8, 16);
	const out: Puff[] = [];
	// Climbing: each puff a step above the last, the step a share of its own size, so
	// the column is solid at its foot and its puffs are still touching at its head.
	for (let h = 0; h < height;) {
		const t = h / height;
		const r = (4.5 + 25 * Math.pow(t, 0.9)) * scale * range(rnd, 0.85, 1.15);
		const ry = r * range(rnd, 0.8, 0.95);
		if (baseY + 2 * ry + h > top) break;
		const sway = Math.sin(t * Math.PI * 2.1 + lean) * wander * t;
		const bend = reach * t * t;
		out.push({
			x: x + Math.cos(lean) * bend + Math.cos(lean + 1.57) * sway + (rnd() - 0.5) * r * 0.6,
			y: baseY + ry + h,
			z: z + Math.sin(lean) * bend + Math.sin(lean + 1.57) * sway + (rnd() - 0.5) * r * 0.6,
			rx: r,
			ry,
			grey: t < 0.3 ? 2 : t < 0.65 ? 1 : 0,
			tier: t < 0.4 ? 0 : 1,
			yaw: rnd() * Math.PI * 2
		});
		h += r * (lowPower ? 1.5 : 1.05);
	}
	// The sheet: wide flat puffs spread under the ceiling round the column's head.
	const head = out[out.length - 1]!;
	const sheet = lowPower ? 5 : 9;
	for (let k = 0; k < sheet; k++) {
		const a = (k / sheet) * Math.PI * 2 + rnd() * 0.5;
		const d = k === 0 ? 0 : range(rnd, 28, 70);
		const rx = k === 0 ? 40 : range(rnd, 26, 44);
		const ry = range(rnd, 8, 10);
		out.push({
			x: Math.min(CITY.x1 - rx, Math.max(CITY.x0 + rx, head.x + Math.cos(a) * d)),
			y: SMOKE_TOP - ry - range(rnd, 0, 4),
			z: Math.min(CITY.z1 - rx, Math.max(CITY.z0 + rx, head.z + Math.sin(a) * d)),
			rx,
			ry,
			grey: k % 3 === 0 ? 0 : 1,
			tier: 2,
			yaw: rnd() * Math.PI * 2
		});
	}
	return out;
}

/** The apron length, for tests. */
export { ENTRY_APRON };
