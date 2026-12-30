/**
 * Alleys and building backs (#1216, the city upgrade's slice N7, spec section
 * G). The streets are dressed front to back; the gaps between buildings and
 * the walls that face away from the street were bare. Here they get what a
 * city's backs hold: a dumpster, bin bags (one, a few, or a pile), a stack of
 * flattened cartons or an open one, paper litter, a meter box and a junction
 * box on the wall, and on the ground, flat and opaque, an oil stain, a crack
 * or a puddle. Built from EH98's Utilities & Grime and Tactical City packs (the
 * `alleyprops` kit). Never the packs' wall grime: rust streaks and damp would
 * cover the facades slice 4 keeps clear and fight the pastel, inked look (#242).
 *
 * Where: on the ground part's flat walls that front no street (core/city/
 * interior streetTest), the back and side walls, a cluster at most per wall,
 * each piece against the wall or a little way out from it. A piece is left out
 * where it would stand
 *  - in the way out of a door, a back door or a party doorway (#1065: the
 *    clear ground core/city/doorways keeps outside every door at the ground);
 *  - in front of a pane of real glass (core/city/glass), or over a window the
 *    facade paints (a meter box);
 *  - on a stair, a ramp or the tram's stairs, or off level ground;
 *  - on a street or its pavement, or within `fromStreet` of one: the backs only;
 *  - in anything already there (a building, a car, a tree, a kerb, a bench), or
 *    in another piece;
 *  - in the hull's band or off the city's ground (core/world/locale).
 * So the alleys move nothing else in the city.
 *
 * They hurt nobody and stop nothing: drawn only (render/city/biome), no box in
 * the world, walked through as the evacuation's things are. So the switch is
 * `view`. Seeded on its own stream (`seed * 59 + 1216`): the city is the same
 * with them on or off.
 *
 * Standard (David's verdict on #1252). Grime is a new note in the city's
 * look: a colour-lighting guess, not yet seen by David (Taste.md).
 *
 * Garbage cans and pipes (#1280, David's verdict on #1252: "for alleys and
 * building backs add garbage cans, and pipes"). A cluster may have one to
 * three cans against its wall: the street's bin (`megaprops/bin`), drawn only
 * (Placement.still), so nothing knocks it over. And a back wall may carry a
 * downpipe, from the ground to its roof with a shoe at its foot, and a
 * horizontal wall run under the first floor, its ends bent into the wall:
 * the rooftop plant's pipe (`roofplant/pipe-2`, its elbow), at a downpipe's
 * width, stood upright by Placement.roll. A pipe keeps clear of every window
 * column the facade paints, every pane of real glass, every door's way out
 * and everything already there, as a meter box does. On their own stream
 * (the wall's seed, turned), so the clusters' draws never move.
 */
import { box, type Box } from '../collision/proxy';
import { seeded } from '../breach/random';
import type { CityWorld } from '../world/city';
import { localeOf } from '../world/locale';
import { FOOT, LAYER } from '../world/layers';
import { near, overlapsBy } from '../world/placement';
import { view } from '../world/world';
import { keepOuts } from './acUnits';
import { doorwayAt } from './doorways';
import type { Placement } from './dressing';
import { windowRects } from './facade';
import { Panes } from './glass';
import { groundTop } from './ground';
import { inBand } from './hull';
import { streetDoorsOf, streetTest, type StreetDoor } from './interior';
import { GATHER_SLACK, reachOf } from './budget';
import { itemSize, itemTriangles, type ItemRef } from './kits';
import { CITY, SIDEWALK, type CityLayout } from './layout';
import { levelsOf, tramStairRects } from './levels';
import { PLANT_EXTENT } from './roofPlant';
import { facetsOf, wallTopAt, type Facet } from './stairFrame';
import { onAnyWay } from './ways';

/** The tuning, one place. Colour-lighting and pacing guesses, not yet seen by David (Taste.md). */
export const ALLEYS = {
	/** A wall this long at least holds a cluster (m). */
	minWall: 6,
	/** The share of those walls that hold one: the rest stay bare, so a back reads lived in, not dressed. */
	share: { desktop: 0.55, lowPower: 0.35 },
	/** No piece's middle nearer a street's pavement than this (m): the backs only. */
	fromStreet: 3,
	/** Standing this far off the wall (m). */
	off: 0.06,
	/** A meter box's foot this high up its wall (m), the junction box's beside it. */
	meterAt: [1.1, 1.5] as readonly [number, number],
	/** A floor stain's middle this far out from the wall (m). */
	stainOut: [1.1, 2.6] as readonly [number, number],
	/** A stain this far over the ground (m): flat on it, clear of its depth fight. */
	stainLift: 0.012,
	/** The fewest metres of wall kept at each end, clear of the corner. */
	corner: 0.6,
	/** Triangles a cluster may draw: a bag pile and a dumpster and the rest, under it (its pipes apart). */
	triangles: 2000,
	/** The share of clusters with garbage cans against their wall (#1280). */
	cans: 0.5
} as const;

/**
 * The backs' pipes (#1280). Pacing and silhouettes guesses, not yet seen by
 * David (Taste.md).
 */
export const PIPES = {
	/** The rooftop plant's pipe at this scale: 0.23 m across, a downpipe's width at the city's toy scale. */
	scale: 0.45,
	/** The share of back walls with a downpipe; and with a wall run. */
	share: { desktop: 0.3, lowPower: 0.2 },
	runShare: { desktop: 0.1, lowPower: 0 },
	/** A downpipe only up a wall at least this tall and at most this (m): a low back, not a tower's face. */
	minHeight: 3,
	maxHeight: 16,
	/**
	 * A pipe's straights about this long (m): a joint's flange every storey or
	 * so. Long, as the rooftop plant's pipe is drawn as far as the roofs' (110 m)
	 * and every piece counts in the alleys' frame budget.
	 */
	segment: 6,
	/** A downpipe's foot this far into the ground (m): into its drain. */
	sink: 0.03,
	/**
	 * The most triangles of pipe within twice the pipe's reach (and the gather
	 * slack) of any pipe, so no eye has more than this drawn: they are drawn as far
	 * as the roofs' plant, so they are spread thin to keep the alleys under their
	 * frame budget (ALLEY_FRAME, alleys.checks).
	 */
	frame: 1700,
	/** A pipe's axis this far off its wall, past its own radius (m): on its brackets. */
	gap: 0.06,
	/** A wall run's axis this high over the ground (m): under the first floor's windows, over the doors. */
	runAt: [2.9, 3.3] as readonly [number, number],
	/** A wall run's straight this long (m), its ends' elbows past it. */
	runLength: [2.5, 6] as readonly [number, number],
	/** Kept off a window column, or a pane's frame, along the wall (m). */
	clear: 0.35
} as const;

/** The pipe's pieces (the rooftop plant's kit, #1215): a 2 m straight along +x, an elbow. */
export const PIPE_ITEMS = {
	straight: 'roofplant/pipe-2',
	elbow: 'roofplant/pipe-elbow'
} as const satisfies Record<string, ItemRef>;

/** The street's bin, an alley's garbage can (#1280). */
export const CAN_ITEM: ItemRef = 'megaprops/bin';

export const ALLEY_ITEMS = {
	dumpster: 'alleyprops/dumpster',
	bags: 'alleyprops/bags',
	bag: 'alleyprops/bag',
	baggreen: 'alleyprops/baggreen',
	cardboard: 'alleyprops/cardboard',
	box: 'alleyprops/box',
	litter: 'alleyprops/litter',
	meter: 'alleyprops/meter',
	junction: 'alleyprops/junction',
	oil: 'alleyprops/oil',
	crack: 'alleyprops/crack',
	puddle: 'alleyprops/puddle',
	// #1280: the garbage cans, and the pipes.
	can: CAN_ITEM,
	pipe: PIPE_ITEMS.straight,
	elbow: PIPE_ITEMS.elbow
} as const satisfies Record<string, ItemRef>;

const ITEM = ALLEY_ITEMS;

/** The floor stains: flat, opaque, alleys only. */
export const STAIN_ITEMS: readonly ItemRef[] = [ITEM.oil, ITEM.crack, ITEM.puddle];
/** Hung on the wall, not stood on the ground. */
export const WALL_ITEMS: readonly ItemRef[] = [ITEM.meter, ITEM.junction];

/** One wall's clutter. */
export interface Alley {
	readonly building: number;
	/** The wall, its index in `facetsOf(parts[0])`. */
	readonly face: number;
	/** Its ground: where the building stands. */
	readonly y: number;
	readonly pieces: readonly Placement[];
}

/** A piece before it is placed: along the wall from its `a` (u), out from it (v), up it (h, wall pieces). */
interface Piece {
	readonly item: ItemRef;
	readonly u: number;
	readonly v: number;
	/** Turned off square to the wall (rad). */
	readonly turn: number;
	/** A wall piece's foot over the ground. */
	readonly up?: number;
	/**
	 * Its group (the bins, the meter, ...): the group's first piece is its
	 * anchor, and the whole group slides along the wall together, to the
	 * first of `GROUP_TRIES` spots where the anchor stands clear.
	 */
	readonly group: number;
}

/** Where a group is tried along its wall: its planned spot, then further each way (m). */
const GROUP_TRIES: readonly number[] = [0, 2.5, -2.5, 5, -5];

const width = (item: ItemRef) => itemSize(item)[0];
const depth = (item: ItemRef) => itemSize(item)[2];

/**
 * One wall's cluster in the wall's own frame (u along it from `a`, v out),
 * `l` metres of wall: the bins against it (a dumpster, then bags beside it, or
 * bags alone), cartons or litter, a meter box with a junction box beside it
 * somewhere else along, and a stain or two out on the ground.
 */
function plan(l: number, rnd: () => number, lowPower: boolean): Piece[] {
	const { off, corner, meterAt, stainOut } = ALLEYS;
	const out: Piece[] = [];
	const lo = corner,
		hi = l - corner;
	const at = (w: number) => lo + w / 2 + rnd() * Math.max(0, hi - lo - w);
	const jiggle = (k: number) => (rnd() - 0.5) * k;
	let group = 0;
	const push = (p: Omit<Piece, 'group'>) => out.push({ ...p, group });
	// The bins: a dumpster with bags beside it, or a pile of bags, or a few loose ones.
	const bins = rnd();
	let u = at(4.2);
	if (bins < 0.4) {
		push({ item: ITEM.dumpster, u, v: off + depth(ITEM.dumpster) / 2, turn: jiggle(0.06) });
		const side = rnd() < 0.5 ? -1 : 1;
		u += side * (width(ITEM.dumpster) / 2 + 0.45);
		push({ item: ITEM.bag, u, v: off + 0.32, turn: rnd() * 6.283 });
		if (!lowPower && rnd() < 0.6)
			push({ item: ITEM.baggreen, u: u + side * 0.55, v: off + 0.5, turn: rnd() * 6.283 });
	} else if (bins < 0.65) {
		push({ item: ITEM.bags, u, v: off + depth(ITEM.bags) / 2, turn: jiggle(0.3) });
		if (!lowPower && rnd() < 0.5)
			push({
				item: ITEM.box,
				u: u + (rnd() < 0.5 ? -1.3 : 1.3),
				v: off + 0.3,
				turn: jiggle(0.5)
			});
	} else {
		const n = lowPower ? 1 : 1 + Math.floor(rnd() * 3);
		for (let k = 0; k < n; k++)
			push({
				item: rnd() < 0.6 ? ITEM.bag : ITEM.baggreen,
				u: u + (k - (n - 1) / 2) * 0.62 + jiggle(0.12),
				v: off + 0.32 + jiggle(0.1),
				turn: rnd() * 6.283
			});
	}
	// Cartons flattened for the bins, or an open one.
	group++;
	const paper = rnd();
	if (paper < 0.35) push({ item: ITEM.cardboard, u: at(1.2), v: off + 0.6, turn: jiggle(0.6) });
	else if (paper < 0.5 && !lowPower)
		push({ item: ITEM.litter, u: at(1.4), v: 1 + rnd(), turn: rnd() * 6.283 });
	// The building's meter, a junction box beside it.
	group++;
	if (rnd() < 0.55) {
		const mu = at(1);
		const up = meterAt[0] + rnd() * (meterAt[1] - meterAt[0]);
		push({ item: ITEM.meter, u: mu, v: depth(ITEM.meter) / 2, turn: 0, up });
		if (rnd() < 0.6)
			push({
				item: ITEM.junction,
				u: mu + (rnd() < 0.5 ? -0.42 : 0.42),
				v: depth(ITEM.junction) / 2,
				turn: 0,
				up: up + 0.08
			});
	}
	// A stain or two on the ground, out from the wall.
	const stains = lowPower ? (rnd() < 0.5 ? 1 : 0) : 1 + (rnd() < 0.35 ? 1 : 0);
	for (let k = 0; k < stains; k++) {
		group++;
		const pick = rnd();
		const item = pick < 0.4 ? ITEM.oil : pick < 0.7 ? ITEM.crack : ITEM.puddle;
		push({
			item,
			u: at(2),
			v: stainOut[0] + rnd() * (stainOut[1] - stainOut[0]),
			turn: rnd() * 6.283
		});
	}
	// Garbage cans against the wall (#1280): one, or a pair. Drawn
	// last, so every draw above is what it was.
	group++;
	if (rnd() < ALLEYS.cans) {
		const n = lowPower ? 1 : 1 + Math.floor(rnd() * 2);
		const pitch = width(ITEM.can) + 0.1;
		const cu = at(n * pitch);
		for (let k = 0; k < n; k++)
			push({
				item: ITEM.can,
				u: cu + (k - (n - 1) / 2) * pitch + jiggle(0.06),
				v: off + depth(ITEM.can) / 2 + 0.02 + jiggle(0.04),
				turn: jiggle(0.5)
			});
	}
	return out;
}

/**
 * How tall a piece's box is taken, at least, for what it may not stand in (m):
 * a stain or the litter flat on the ground still keeps out from under a car or
 * a bench, and off another piece.
 */
export const PROBE = 0.5;

/** A piece's box as tested: its foot on `y`, centred on plan, turned `yaw`, at least PROBE tall. */
export function pieceBox(item: ItemRef, x: number, y: number, z: number, yaw: number): Box {
	const [w, h, d] = itemSize(item);
	const hh = Math.max(h, PROBE) / 2;
	return box(
		{ x, y: y + hh, z },
		{ x: w / 2, y: hh, z: d / 2 },
		{ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
	);
}

/** Its footprint's corners and middle on plan. */
function footprint(item: ItemRef, x: number, z: number, yaw: number): [number, number][] {
	const [w, , d] = itemSize(item);
	const c = Math.cos(yaw),
		s = Math.sin(yaw);
	const out: [number, number][] = [[x, z]];
	for (const [a, b] of [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1]
	] as const) {
		const lx = (a * w) / 2,
			lz = (b * d) / 2;
		out.push([x + lx * c + lz * s, z - lx * s + lz * c]);
	}
	return out;
}

/** Is (x, z) on a street or its pavement, or within `pad` of one? */
function nearStreet(layout: CityLayout, x: number, z: number, pad: number): boolean {
	for (const s of layout.streets) {
		const half = s.width / 2 + SIDEWALK + pad;
		const [across, along] = s.axis === 'x' ? [z, x] : [x, z];
		if (Math.abs(across - s.at) < half && along > s.from - pad && along < s.to + pad) return true;
	}
	return onAnyWay(layout, x, z, SIDEWALK + pad);
}

/** The walls that may hold a cluster: each building's ground part's flat walls that front no street. */
export function alleyWalls(layout: CityLayout): { building: number; face: number; f: Facet }[] {
	const streets = streetTest(layout);
	const out: { building: number; face: number; f: Facet }[] = [];
	layout.buildings.forEach((b, building) => {
		// A depot (#446) is its own prefab, its apron dressed by its stores (#1213).
		if (b.depot || b.bunker) return;
		// A prefab (#1295): the model's own walls, no clutter set against a stand-in's.
		if (b.prefab) return;
		const p = b.parts[0];
		if (!p) return;
		facetsOf(p, streets).forEach((f, face) => {
			if (f.street) return;
			if (Math.abs(f.out[0]) < 0.999 && Math.abs(f.out[1]) < 0.999) return;
			if (Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]) < ALLEYS.minWall) return;
			out.push({ building, face, f });
		});
	});
	return out;
}

/**
 * The windows the facade paints on a wall's ground storey, along the wall from
 * its `a` (s, m) and up from the building's foot (y): no meter hangs over one.
 */
export function wallWindows(
	layout: CityLayout,
	building: number,
	f: Facet
): { s0: number; s1: number; y0: number; y1: number }[] {
	const p = layout.buildings[building]!.parts[0]!;
	const l = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
	return windowRects(
		p.facade,
		p.shops,
		f.u0,
		f.u0 + l * f.uScale,
		0,
		CITY.floor,
		f.faceTop - p.y0,
		false,
		f.uEnd
	).map((r) => ({
		s0: (r.u0 - f.u0) / f.uScale,
		s1: (r.u1 - f.u0) / f.uScale,
		y0: r.y0,
		y1: r.y1
	}));
}

export interface AlleyOptions {
	/** Low power: fewer walls, fewer bags, one stain at most. */
	readonly lowPower: boolean;
}

/** A wall's own stream (#1216, #1295): its draws depend on the seed, its building and its face alone. */
export function wallStream(seed: number, building: number, face: number): () => number {
	return seeded(
		(Math.imul(seed * 59 + 1216, 0x9e3779b1) ^ Math.imul(building * 8 + face + 1, 0x85ebca6b)) >>> 0
	);
}

/** How deep a piece may meet what is there before it is left out: touching faces, a hair. */
const TOUCH = 0.02;

/**
 * The city's alley clutter (#1216): a cluster on a seeded share of the walls
 * `alleyWalls` finds, each piece clear of `blocked` (what already stands
 * there: the world's boxes the pilot meets) and of every rule in the header.
 * Its own stream: nothing else moves.
 */
export function alleys(
	layout: CityLayout,
	blocked: readonly Box[],
	{ lowPower }: AlleyOptions
): Alley[] {
	const share = lowPower ? ALLEYS.share.lowPower : ALLEYS.share.desktop;
	const pipeShare = lowPower ? PIPES.share.lowPower : PIPES.share.desktop;
	const runShare = lowPower ? PIPES.runShare.lowPower : PIPES.runShare.desktop;
	// The pipes laid so far (#1280), and how far one is drawn: spread thin under PIPES.frame.
	const spent: { x: number; z: number; n: number }[] = [];
	// A building's doors, for the wall runs: its own and its neighbours'.
	const doorCache = new Map<number, readonly StreetDoor[]>();
	const doorsOf = (id: number) => {
		let d = doorCache.get(id);
		if (!d) doorCache.set(id, (d = streetDoorsOf(layout, id)));
		return d;
	};
	const pipeReach = reachOf(PIPE_ITEMS.straight, lowPower) + GATHER_SLACK;
	const panes = new Panes(layout);
	const avoid = keepOuts(layout);
	const { ground } = localeOf(layout);
	const lv = levelsOf(layout);
	const stairs = [...lv.ramps, ...tramStairRects(lv.tram, 0.5)];
	const onStair = (x: number, z: number) =>
		stairs.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
	const out: Alley[] = [];
	// Every piece down so far, all walls': two walls across a narrow alley never stack theirs.
	const boxes: Box[] = [];
	for (const { building, face, f } of alleyWalls(layout)) {
		// The wall's draws first, all of them, from a stream of its own keyed by its building
		// and face, so one wall's pieces never shift another's, and a building that leaves the
		// list (a prefab, #1295) rerolls no other wall's clutter.
		const wrnd = wallStream(layout.seed, building, face);
		const take = wrnd() < share;
		const wallSeed = Math.floor(wrnd() * 2 ** 31);
		// Its pipes (#1280) on a stream turned from the wall's, so the clusters' never move.
		const prnd = seeded((wallSeed ^ 0x51280) >>> 0);
		const downpipe = prnd() < pipeShare;
		const wallRun = prnd() < runShare;
		if (!take && !downpipe && !wallRun) continue;
		const b = layout.buildings[building]!;
		const p = b.parts[0]!;
		const base = p.y0;
		const l = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
		const along: [number, number] = [(f.b[0] - f.a[0]) / l, (f.b[1] - f.a[1]) / l];
		const yaw0 = Math.atan2(f.out[0], f.out[1]);
		// The windows the facade paints on the wall's ground storey: no meter over one.
		const windows = wallWindows(layout, building, f);
		const pieces = take ? plan(l, seeded(wallSeed), lowPower) : [];
		const placed: Placement[] = [];
		const mine: Box[] = [];
		/** The piece slid `du` along its wall, placed, or null where a rule leaves it out. */
		const tryPiece = (q: Piece, du: number): { at: Placement; box: Box } | null => {
			const u = q.u + du;
			if (u < ALLEYS.corner || u > l - ALLEYS.corner) return null;
			const wall = q.up !== undefined;
			const stain = STAIN_ITEMS.includes(q.item);
			const x = f.a[0] + along[0] * u + f.out[0] * q.v;
			const z = f.a[1] + along[1] * u + f.out[1] * q.v;
			const yaw = yaw0 + q.turn;
			const [w, h, d] = itemSize(q.item);
			const r = Math.hypot(w, d) / 2;
			const foot = footprint(q.item, x, z, yaw);
			// On the city's ground, off the hull's band, away from the streets, off every stair.
			if (
				foot.some(
					([fx, fz]) =>
						fx < ground.x0 + 2 ||
						fx > ground.x1 - 2 ||
						fz < ground.z0 + 2 ||
						fz > ground.z1 - 2 ||
						(layout.hull && inBand(layout.hull, fx, fz, 1)) ||
						onStair(fx, fz)
				)
			)
				return null;
			if (nearStreet(layout, x, z, ALLEYS.fromStreet)) return null;
			// Never in the way out of a door (#1065), back or street.
			if (doorwayAt(layout, x, z, wall ? 0.05 : r)) return null;
			// Level ground, at the building's own: a wall piece over the ground at its foot.
			const floors = (
				wall ? [[x + f.out[0] * 0.4, z + f.out[1] * 0.4] as [number, number]] : foot
			).map(([fx, fz]) => groundTop(layout, fx, fz));
			const y0 = floors[0]!;
			if (floors.some((g) => Math.abs(g - y0) > 0.03)) return null;
			if (Math.abs(y0 - base) > 0.5) return null;
			const y = wall ? y0 + q.up! : stain ? y0 + ALLEYS.stainLift : y0;
			if (wall) {
				// Between the windows the facade paints, clear of signs and openings.
				const s0 = u - w / 2 - 0.1,
					s1 = u + w / 2 + 0.1;
				const u0 = y - y0 - 0.1,
					u1 = y - y0 + h + 0.1;
				if (windows.some((r) => r.s0 < s1 && s0 < r.s1 && r.y0 < u1 && u0 < r.y1)) return null;
				if (
					avoid.some(
						(e) => x > e.x0 && x < e.x1 && z > e.z0 && z < e.z1 && y < e.y1 && y + h > e.y0
					)
				)
					return null;
			}
			// No pane of real glass behind it: a shopfront, a lobby's glass.
			if (!stain && panes.near({ x, y: y + h / 2, z }, Math.max(w, h) / 2 + 0.15).length)
				return null;
			const pb = pieceBox(q.item, x, y, z, yaw);
			if (!wall && near(blocked, x, z, r, r).some((o) => overlapsBy(pb, o, TOUCH))) return null;
			// A wall piece sits on its wall: the building's own box is behind it, nothing else may be.
			if (
				wall &&
				near(blocked, x, z, r, r).some((o) => overlapsBy(pb, o, TOUCH) && !onWall(o, f, x, z))
			)
				return null;
			if (boxes.some((o) => overlapsBy(pb, o, TOUCH))) return null;
			if (mine.some((o) => overlapsBy(pb, o, TOUCH))) return null;
			const still = q.item === CAN_ITEM ? { still: true as const } : {};
			return { at: { item: q.item, x, y, z, yaw, scale: 1, prop: -1, ...still }, box: pb };
		};
		// Group by group: the anchor at the first spot it stands clear, the rest of its group slid with it.
		for (const g of new Set(pieces.map((q) => q.group))) {
			const members = pieces.filter((q) => q.group === g);
			for (const du of GROUP_TRIES) {
				const anchor = tryPiece(members[0]!, du);
				if (!anchor) continue;
				mine.push(anchor.box);
				placed.push(anchor.at);
				for (const q of members.slice(1)) {
					const got = tryPiece(q, du);
					if (!got) continue;
					mine.push(got.box);
					placed.push(got.at);
				}
				break;
			}
		}
		// The fullest cluster under the cap: the heaviest goes first.
		while (alleyTriangles(placed) > ALLEYS.triangles) {
			let k = 0;
			placed.forEach((q, i) => {
				if (itemTriangles(q.item) > itemTriangles(placed[k]!.item)) k = i;
			});
			placed.splice(k, 1);
			mine.splice(k, 1);
		}
		// Then its pipes (#1280), clear of the cluster.
		if (downpipe || wallRun) {
			const top = (u: number) => wallTopAt(p, f.a[0] + along[0] * u, f.a[1] + along[1] * u);
			// Every window column the facade paints, up the whole wall: no pipe across one.
			const columns = windowRects(
				p.facade,
				p.shops,
				f.u0,
				f.u0 + l * f.uScale,
				0,
				f.faceTop - base,
				f.faceTop - base,
				false,
				f.uEnd
			).map((r) => ({
				s0: (r.u0 - f.u0) / f.uScale - PIPES.clear,
				s1: (r.u1 - f.u0) / f.uScale + PIPES.clear,
				y0: base + r.y0 - PIPES.clear,
				y1: base + r.y1 + PIPES.clear
			}));
			const pipes = wallPipes({
				layout,
				f,
				l,
				along,
				yaw0,
				base,
				top,
				columns,
				rnd: prnd,
				downpipe,
				wallRun,
				clear: (pb, x, z, reach) =>
					!near(blocked, x, z, reach, reach).some(
						(o) => overlapsBy(pb, o, TOUCH) && !onWall(o, f, x, z)
					) &&
					!boxes.some((o) => overlapsBy(pb, o, TOUCH)) &&
					!mine.some((o) => overlapsBy(pb, o, TOUCH)),
				free: (x, z, y0, y1) =>
					!avoid.some(
						(e) => x > e.x0 && x < e.x1 && z > e.z0 && z < e.z1 && y0 < e.y1 && y1 > e.y0
					),
				glass: (x, y, z) => panes.near({ x, y, z }, PIPE_R + 0.2).length > 0,
				onStair,
				door: (x, z, y0, y1) =>
					layout.buildings.some((nb, id) => {
						// Its own doors, and any of a neighbour's that stands within reach.
						const q = nb.parts[0];
						if (!q || x < q.x0 - 2 || x > q.x1 + 2 || z < q.z0 - 2 || z > q.z1 + 2) return false;
						return doorsOf(id).some(
							(d) => d.y0 < y1 && d.y1 > y0 && toSegment(d.a, d.b, x, z) < 0.6
						);
					}),
				afford: (x, z, n) => {
					let near = n;
					for (const q of spent) if (Math.hypot(q.x - x, q.z - z) < 2 * pipeReach) near += q.n;
					if (near > PIPES.frame) return false;
					spent.push({ x, z, n });
					return true;
				}
			});
			for (const q of pipes) {
				mine.push(q.box);
				placed.push(...q.pieces);
			}
		}
		boxes.push(...mine);
		if (placed.length) out.push({ building, face, y: base, pieces: placed });
	}
	return out;
}

/** The pipe's radius at its scale (m). */
const PIPE_R = PLANT_EXTENT['pipe-2'].max[1]! * PIPES.scale;
/**
 * An elbow at the pipe's scale (m): its body's reach past its inlet, and its
 * outlet's face off its inlet's axis (the outlet turned to its own -z).
 */
const ELBOW_REACH = PLANT_EXTENT['pipe-elbow'].max[0]! * PIPES.scale;
const ELBOW_BEND = -PLANT_EXTENT['pipe-elbow'].min[2]! * PIPES.scale;

interface WallPipeArgs {
	readonly layout: CityLayout;
	readonly f: Facet;
	/** The wall's length, and along it unit. */
	readonly l: number;
	readonly along: readonly [number, number];
	/** The yaw that turns a piece's front out of the wall. */
	readonly yaw0: number;
	/** The building's ground. */
	readonly base: number;
	/** The wall's real top (world y) `u` along it. */
	readonly top: (u: number) => number;
	/** Where no pipe may cross: the window columns, along the wall and up it (world y). */
	readonly columns: readonly { s0: number; s1: number; y0: number; y1: number }[];
	readonly rnd: () => number;
	readonly downpipe: boolean;
	readonly wallRun: boolean;
	/** Is a pipe's box clear of everything there, but its wall? */
	readonly clear: (pb: Box, x: number, z: number, reach: number) => boolean;
	/** Is (x, z) from y0 to y1 clear of the signs and openings on the wall? */
	readonly free: (x: number, z: number, y0: number, y1: number) => boolean;
	/** Is a pane of real glass by (x, y, z)? */
	readonly glass: (x: number, y: number, z: number) => boolean;
	readonly onStair: (x: number, z: number) => boolean;
	/** Is a door's opening by (x, z), between y0 and y1? */
	readonly door: (x: number, z: number, y0: number, y1: number) => boolean;
	/** May a pipe of `triangles` stand at (x, z), its neighbours' within reach counted? Spends them if so. */
	readonly afford: (x: number, z: number, triangles: number) => boolean;
}

/** One pipe on its wall: its pieces and its box. */
interface WallPipe {
	readonly pieces: Placement[];
	readonly box: Box;
}

/** Where a pipe is tried along its wall: its drawn spot, then a step further each way at a time (m). */
const PIPE_TRIES: readonly number[] = [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, 2.8, -2.8, 4, -4];

/**
 * A wall's downpipe and wall run (#1280), each at the first of `PIPE_TRIES`
 * where it stands clear, or left out. The rooftop plant's pipe: a 2 m
 * straight along its own +x from its axis's end, an elbow whose inlet is at
 * its origin facing -x and whose outlet turns to its own -z.
 */
function wallPipes(a: WallPipeArgs): WallPipe[] {
	const { layout, f, l, along, yaw0, base, columns, rnd } = a;
	const k = PIPES.scale;
	const out: WallPipe[] = [];
	const at = (u: number, v: number): [number, number] => [
		f.a[0] + along[0] * u + f.out[0] * v,
		f.a[1] + along[1] * u + f.out[1] * v
	];
	const { ground } = localeOf(layout);
	const onGround = (x: number, z: number) =>
		x > ground.x0 + 2 &&
		x < ground.x1 - 2 &&
		z > ground.z0 + 2 &&
		z < ground.z1 - 2 &&
		!(layout.hull && inBand(layout.hull, x, z, 1)) &&
		!a.onStair(x, z);
	const crosses = (s0: number, s1: number, y0: number, y1: number) =>
		columns.some((c) => c.s0 < s1 && s0 < c.s1 && c.y0 < y1 && y0 < c.y1);
	const quat = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
	// A piece's own +x in the world at yaw0: along the wall, or against it.
	const sgn = Math.cos(yaw0) * along[0] - Math.sin(yaw0) * along[1] > 0 ? 1 : -1;

	// The downpipe: up from the ground (into its drain) to the wall's top, its axis just off the wall.
	const drawn = rnd(),
		runDrawn = rnd(),
		runHigh = rnd(),
		runLong = rnd();
	if (a.downpipe) {
		const v = PIPE_R + PIPES.gap;
		const span = l - 2 * ALLEYS.corner;
		for (const du of PIPE_TRIES) {
			const u = ALLEYS.corner + drawn * span + du;
			if (u < ALLEYS.corner + 0.3 || u > l - ALLEYS.corner - 0.3) continue;
			const [x, z] = at(u, v);
			if (!onGround(x, z)) continue;
			if (nearStreet(layout, x, z, ALLEYS.fromStreet)) continue;
			if (doorwayAt(layout, x, z, PIPE_R * 2)) continue;
			const y0 = groundTop(layout, x, z);
			if (Math.abs(y0 - base) > 0.5) continue;
			const y1 = a.top(u) - 0.05;
			const h = y1 - y0;
			if (h < PIPES.minHeight || h > PIPES.maxHeight) continue;
			if (crosses(u - PIPE_R, u + PIPE_R, y0, y1)) continue;
			if (!a.free(x, z, y0, y1)) continue;
			let glass = false;
			for (let y = y0 + 0.5; y < y1 && !glass; y += 1.5) glass = a.glass(x, y, z);
			if (glass) continue;
			const pb = box({ x, y: (y0 + y1) / 2, z }, { x: PIPE_R, y: h / 2, z: PIPE_R }, quat(yaw0));
			if (!a.clear(pb, x, z, 1)) continue;
			// The straights, stood upright, each alike, the lowest a hair into the ground.
			const foot = y0 - PIPES.sink;
			const n = Math.max(1, Math.round((y1 - foot) / PIPES.segment));
			const step = (y1 - foot) / n;
			const pieces: Placement[] = [];
			for (let i = 0; i < n; i++)
				pieces.push({
					item: PIPE_ITEMS.straight,
					x,
					y: foot + i * step,
					z,
					yaw: yaw0,
					scale: k,
					stretch: step / (2 * k),
					prop: -1,
					roll: Math.PI / 2
				});
			if (!a.afford(x, z, alleyTriangles(pieces))) break;
			out.push({ pieces, box: pb });
			break;
		}
	}

	// The wall run: a straight along the wall under the first floor, each end bent into the wall.
	if (a.wallRun) {
		// The elbows' mouths a hair into the wall.
		const v = ELBOW_BEND - 0.01;
		const len = PIPES.runLength[0] + runLong * (PIPES.runLength[1] - PIPES.runLength[0]);
		const y = base + PIPES.runAt[0] + runHigh * (PIPES.runAt[1] - PIPES.runAt[0]);
		const lo = ALLEYS.corner + ELBOW_REACH,
			hi = l - ALLEYS.corner - ELBOW_REACH;
		for (const du of PIPE_TRIES) {
			if (hi - lo < len) break;
			const u0 = lo + runDrawn * (hi - lo - len) + du;
			const u1 = u0 + len;
			if (u0 < lo || u1 > hi) continue;
			const [x0, z0] = at(u0, v),
				[x1, z1] = at(u1, v);
			const [mx, mz] = at((u0 + u1) / 2, v);
			if (!onGround(x0, z0) || !onGround(x1, z1)) continue;
			const [e0x, e0z] = at(u0 - ELBOW_REACH, v),
				[e1x, e1z] = at(u1 + ELBOW_REACH, v);
			if (
				[
					[mx, mz],
					[x0, z0],
					[x1, z1],
					[e0x, e0z],
					[e1x, e1z]
				].some(([px, pz]) => nearStreet(layout, px!, pz!, ALLEYS.fromStreet))
			)
				continue;
			if (y + PIPE_R > Math.min(a.top(u0), a.top(u1)) - 0.3) continue;
			if (crosses(u0 - ELBOW_REACH, u1 + ELBOW_REACH, y - PIPE_R, y + PIPE_R)) continue;
			let ok = true;
			for (let u = u0 - ELBOW_REACH; u <= u1 + ELBOW_REACH + 1e-6 && ok; u += 0.5) {
				const [px, pz] = at(Math.min(u, u1 + ELBOW_REACH), v);
				ok =
					a.free(px, pz, y - PIPE_R, y + PIPE_R) &&
					!a.glass(px, y, pz) &&
					!a.door(px, pz, y - PIPE_R - 0.1, y + PIPE_R + 0.1);
			}
			if (!ok) continue;
			const half = len / 2 + ELBOW_REACH;
			const pb = box(
				{ x: mx, y, z: mz },
				{ x: half, y: PIPE_R, z: PIPE_R },
				quat(sgn > 0 ? yaw0 : yaw0 + Math.PI)
			);
			if (!a.clear(pb, mx, mz, half)) continue;
			if (
				!a.afford(
					mx,
					mz,
					itemTriangles(PIPE_ITEMS.straight) * Math.max(1, Math.round(len / PIPES.segment)) +
						2 * itemTriangles(PIPE_ITEMS.elbow)
				)
			)
				break;
			// The straight from u0 along the wall: its own +x turned along it.
			const runYaw = sgn > 0 ? yaw0 : yaw0 + Math.PI;
			const n = Math.max(1, Math.round(len / PIPES.segment));
			const step = len / n;
			const pieces: Placement[] = [];
			for (let i = 0; i < n; i++) {
				const [px, pz] = at(u0 + i * step, v);
				pieces.push({
					item: PIPE_ITEMS.straight,
					x: px,
					y,
					z: pz,
					yaw: runYaw,
					scale: k,
					stretch: step / (2 * k),
					prop: -1
				});
			}
			// Its ends: the elbow's body on past the straight, its outlet into the wall. At
			// the far end its own +x along the wall; at the near end against it, turned over.
			const flip = { yaw: yaw0 + Math.PI, tip: Math.PI };
			const keep = { yaw: yaw0 };
			const far = sgn > 0 ? keep : flip,
				near0 = sgn > 0 ? flip : keep;
			pieces.push({ item: PIPE_ITEMS.elbow, x: x1, y, z: z1, scale: k, prop: -1, ...far });
			pieces.push({ item: PIPE_ITEMS.elbow, x: x0, y, z: z0, scale: k, prop: -1, ...near0 });
			out.push({ pieces, box: pb });
			break;
		}
	}
	return out;
}

/** Every pipe piece (#1280): drawn with a roll or bent, never tested as a ground piece. */
export const PIPE_PIECES: readonly ItemRef[] = [PIPE_ITEMS.straight, PIPE_ITEMS.elbow];

/** Metres on plan from (x, z) to the segment a-b. */
function toSegment(
	a: readonly [number, number],
	b: readonly [number, number],
	x: number,
	z: number
): number {
	const ux = b[0] - a[0],
		uz = b[1] - a[1];
	const t = Math.min(
		1,
		Math.max(0, ((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz || 1))
	);
	return Math.hypot(a[0] + ux * t - x, a[1] + uz * t - z);
}

/** Is box `o` the wall's own building: its face on the wall plane, behind (x, z)? */
function onWall(o: Box, f: Facet, x: number, z: number): boolean {
	// The point a hand behind the wall is inside the box.
	const bx = x - f.out[0] * 0.3,
		bz = z - f.out[1] * 0.3;
	const { center: c, half: h } = o;
	return Math.abs(bx - c.x) <= h.x + 1e-3 && Math.abs(bz - c.z) <= h.z + 1e-3;
}

/**
 * The alleys of a city whose world is built (core/city/simCity): laid round
 * everything in it the pilot meets, the footbridges' walkways too.
 */
export function alleysIn(world: CityWorld, options: AlleyOptions): Alley[] {
	return alleys(world.layout, view(world, FOOT | LAYER.FOOTWAY, LAYER.RAILS), options);
}

/** Every alley's pieces, as the kit draws them. */
export function alleyPlacements(list: readonly Alley[]): Placement[] {
	return list.flatMap((a) => a.pieces);
}

/** Which building each alley piece belongs to (#3775): a fallen building takes its pieces with it. */
export function alleyOwners(list: readonly Alley[]): Map<Placement, number> {
	const out = new Map<Placement, number>();
	for (const a of list) for (const p of a.pieces) out.set(p, a.building);
	return out;
}

/** What pieces draw, triangles. */
export function alleyTriangles(pieces: readonly Placement[]): number {
	return pieces.reduce((n, p) => n + itemTriangles(p.item), 0);
}
