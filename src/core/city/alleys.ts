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
 *  - in the hull's band or out of the hold.
 * So the alleys move nothing else in the city.
 *
 * They hurt nobody and stop nothing: drawn only (render/city/biome), no box in
 * the world, walked through as the evacuation's things are. So the switch is
 * `view`. Seeded on its own stream (`seed * 59 + 1216`): the city is the same
 * with them on or off.
 *
 * Standard; `?alleys=off` the kill switch. Grime is a new note in the city's
 * look: a colour-lighting guess, not yet seen by David (Taste.md).
 */
import { box, type Box } from '../collision/proxy';
import { seeded } from '../breach/random';
import type { CityWorld } from '../world/city';
import { FOOT, LAYER } from '../world/layers';
import { near, overlapDepth } from '../world/placement';
import { view } from '../world/world';
import { keepOuts } from './acUnits';
import { doorwayAt } from './doorways';
import type { Placement } from './dressing';
import { windowRects } from './facade';
import { Panes } from './glass';
import { groundTop } from './ground';
import { inBand } from './hull';
import { streetTest } from './interior';
import { itemSize, itemTriangles, type ItemRef } from './kits';
import { CITY, SIDEWALK, type CityLayout } from './layout';
import { levelsOf, tramStairRects } from './levels';
import { facetsOf, type Facet } from './stairFrame';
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
	/** Triangles a cluster may draw: a bag pile and a dumpster and the rest, under it. */
	triangles: 1800
} as const;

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
	puddle: 'alleyprops/puddle'
} as const satisfies Record<string, ItemRef>;

const ITEM = ALLEY_ITEMS;

/** The floor stains: flat, opaque, alleys only. */
export const STAIN_ITEMS: readonly ItemRef[] = [ITEM.oil, ITEM.crack, ITEM.puddle];
/** Hung on the wall, not stood on the ground. */
export const WALL_ITEMS: readonly ItemRef[] = [ITEM.meter, ITEM.junction];

/** Alleys and building backs (#1216): standard, `?alleys=off` the kill switch. */
export function pickAlleys(search: string): boolean {
	const raw = new URLSearchParams(search).get('alleys')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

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

export interface AlleyOptions {
	/** Low power: fewer walls, fewer bags, one stain at most. */
	readonly lowPower: boolean;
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
	const rnd = seeded((layout.seed * 59 + 1216) >>> 0);
	const share = lowPower ? ALLEYS.share.lowPower : ALLEYS.share.desktop;
	const panes = new Panes(layout);
	const avoid = keepOuts(layout);
	const lv = levelsOf(layout);
	const stairs = [...lv.ramps, ...tramStairRects(lv.tram, 0.5)];
	const onStair = (x: number, z: number) =>
		stairs.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
	const out: Alley[] = [];
	// Every piece down so far, all walls': two walls across a narrow alley never stack theirs.
	const boxes: Box[] = [];
	for (const { building, face, f } of alleyWalls(layout)) {
		// The wall's draws first, all of them, so one wall's pieces never shift another's.
		const take = rnd() < share;
		const wallSeed = Math.floor(rnd() * 2 ** 31);
		if (!take) continue;
		const b = layout.buildings[building]!;
		const p = b.parts[0]!;
		const base = p.y0;
		const l = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
		const along: [number, number] = [(f.b[0] - f.a[0]) / l, (f.b[1] - f.a[1]) / l];
		const yaw0 = Math.atan2(f.out[0], f.out[1]);
		// The windows the facade paints on the wall's ground storey: no meter over one.
		const windows = windowRects(
			p.facade,
			p.shops,
			f.u0,
			f.u0 + l * f.uScale,
			0,
			CITY.floor,
			f.faceTop - base,
			false,
			f.uEnd
		).map((r) => ({
			s0: (r.u0 - f.u0) / f.uScale,
			s1: (r.u1 - f.u0) / f.uScale,
			y0: r.y0,
			y1: r.y1
		}));
		const pieces = plan(l, seeded(wallSeed), lowPower);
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
			// In the hold, off the hull's band, away from the streets, off every stair.
			if (
				foot.some(
					([fx, fz]) =>
						fx < CITY.x0 + 2 ||
						fx > CITY.x1 - 2 ||
						fz < CITY.z0 + 2 ||
						fz > CITY.z1 - 2 ||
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
				const s0 = q.u - w / 2 - 0.1,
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
			if (!wall && near(blocked, x, z, r, r).some((o) => overlapDepth(pb, o) > TOUCH)) return null;
			// A wall piece sits on its wall: the building's own box is behind it, nothing else may be.
			if (
				wall &&
				near(blocked, x, z, r, r).some((o) => overlapDepth(pb, o) > TOUCH && !onWall(o, f, x, z))
			)
				return null;
			if (boxes.some((o) => overlapDepth(pb, o) > TOUCH)) return null;
			if (mine.some((o) => overlapDepth(pb, o) > TOUCH)) return null;
			return { at: { item: q.item, x, y, z, yaw, scale: 1, prop: -1 }, box: pb };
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
		boxes.push(...mine);
		if (placed.length) out.push({ building, face, y: base, pieces: placed });
	}
	return out;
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

/** What pieces draw, triangles. */
export function alleyTriangles(pieces: readonly Placement[]): number {
	return pieces.reduce((n, p) => n + itemTriangles(p.item), 0);
}
