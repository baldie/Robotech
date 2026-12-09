// Offices inside Macross City's buildings (#317), from LAYERLAB's office pack
// (the `office` kit): a city evacuated mid-workday. Engine-free and seeded per
// building and per floor, so the same street is different inside on every
// city seed and the same floor is the same on every visit.
//
// A floor is read as rooms: each side of the stair core's spine, cut by the
// partitions (core/city/interior's plans). Each room takes a use (open-plan
// desks, a private office, a meeting room, a break area, storage, or left
// half-cleared), and its use decides what stands against its walls and what
// stands free in the middle. Things are left as they were dropped: chairs
// pushed out and turned, a drawer pulled open, a cup by the keyboard, papers
// on the desks and the floor. No people.
//
// Walking room comes first, for the on-foot escape (#223). Nothing stands on
// the spine, in a doorway or round it, in front of the stair core's door, by
// a street door, or within an aisle of anything else that stands free. The
// tests walk every floor to prove each door still reaches the stair.
//
// The pack's plain wall panels clad the partitions on some floors, a finish
// per floor, cut to the storey (tools/assets/kits.ts OFFICE_WALL_HEIGHT).
import { seeded } from '../breach/random';
import type { Placement } from './dressing';
import { itemSize, itemTriangles, type ItemRef } from './kits';
import { SKIN, type Floor, type Interior, type Partition, type Plan, type XZ } from './interior';

/** What a room is used for. */
export type RoomUse = 'desks' | 'private' | 'meeting' | 'break' | 'storage' | 'cleared' | 'lobby';

type Rnd = () => number;
type Office = `office/${string}`;

/** The office kit's items, by the name its config gives them. */
const O = (id: string): Office => `office/${id}`;

// ---------------------------------------------------------------- tuning

/** Metres kept clear round anything that stands free: an aisle to walk. */
export const AISLE = 0.9;
/** Walking room round a doorway's middle, past half its width. */
const DOOR_CLEAR = 1.2;
/** Round the stair core's door. */
const CORE_DOOR_CLEAR = 2;
/** Round a street door's middle, on the ground floor. */
const STREET_DOOR_CLEAR = 3.5;
/** The spine in front of the core: 2.4 m wide, the whole floor long (interior.ts SPINE). */
const SPINE_FROM = 0;
const SPINE_TO = 2.4;
/**
 * A floor's triangles at most. One floor is drawn at a time indoors (with what
 * shows through the stair hole), and the frame's 150k on screen must hold the
 * building's skeleton and the street through the windows too.
 */
export const FLOOR_TRIANGLES = 70_000;
/** Gap between a back and its wall. */
const BACK_GAP = 0.03;
/** A cladding panel's thickness (the pack's, cut to the storey). */
const PANEL = 0.33;
/** Floor-to-ceiling heights cladding fits: the city's storey, not a double-height lobby. */
const CLAD_MIN = 3.55;
const CLAD_MAX = 3.85;
/** Panel widths: quarter, half and whole (tools/assets/kits.ts officeWalls). */
const PANEL_WIDTH = { 1: 0.55, 2: 1.099, 4: 2.198 } as const;

/** Each plan's rooms, by use: weights. */
const USES: Readonly<Record<Plan, Readonly<Partial<Record<RoomUse, number>>>>> = {
	lobby: { lobby: 1 },
	shops: { storage: 3, cleared: 2, desks: 1, break: 1 },
	open: { desks: 6, meeting: 1, break: 1, cleared: 1 },
	corridor: { private: 4, meeting: 2, desks: 1, storage: 2, break: 1, cleared: 2 },
	offices: { private: 3, desks: 3, meeting: 2, storage: 1, break: 1, cleared: 1 },
	hall: { meeting: 3, desks: 2, break: 1, storage: 1, cleared: 2 }
};

/** What stands against a room's walls, by use: item (or a kind of item) and weight. */
type WallPiece = Office | 'files' | 'art' | 'carton' | 'vending/vending';
const WALL_MENU: Readonly<Record<RoomUse, readonly (readonly [WallPiece, number])[]>> = {
	desks: [
		['files', 5],
		[O('bookshelf'), 2],
		[O('copier'), 1],
		[O('cooler'), 1],
		[O('plant'), 2],
		[O('whiteboard'), 1],
		['art', 2],
		['carton', 1]
	],
	private: [
		['files', 4],
		[O('bookshelf'), 3],
		[O('plant'), 2],
		[O('armchair'), 1],
		['art', 3]
	],
	meeting: [
		[O('whiteboard'), 3],
		[O('plant'), 2],
		['files', 1],
		['art', 3]
	],
	break: [
		[O('counter'), 2],
		[O('cooler'), 2],
		[O('plant'), 2],
		['vending/vending', 2],
		[O('cabinet-mid'), 2],
		['art', 2]
	],
	storage: [
		['files', 4],
		[O('bookshelf'), 2],
		['carton', 5],
		[O('copier'), 1]
	],
	cleared: [
		['carton', 4],
		['files', 1],
		[O('plant'), 1]
	],
	lobby: [
		[O('plant'), 4],
		['vending/vending', 2],
		[O('cooler'), 1],
		[O('armchair-blue'), 1],
		['art', 2]
	]
};

/** The chance each spot along a wall takes something, by use. */
const WALL_CHANCE: Readonly<Record<RoomUse, number>> = {
	desks: 0.45,
	private: 0.5,
	meeting: 0.35,
	break: 0.45,
	storage: 0.7,
	cleared: 0.25,
	lobby: 0.4
};

/** What stands free in a room, by use: a group and its weight. */
type Group =
	| 'bench'
	| 'pair'
	| 'single'
	| 'manager'
	| 'round'
	| 'board'
	| 'lounge'
	| 'bar'
	| 'cartons'
	| 'reception'
	| 'litter';
const FREE_MENU: Readonly<Record<RoomUse, readonly (readonly [Group, number])[]>> = {
	desks: [
		['bench', 4],
		['pair', 3],
		['single', 2],
		['litter', 1]
	],
	private: [
		['manager', 5],
		['single', 1],
		['lounge', 1]
	],
	meeting: [
		['board', 3],
		['round', 3],
		['litter', 1]
	],
	break: [
		['bar', 3],
		['lounge', 3],
		['round', 1]
	],
	storage: [
		['cartons', 5],
		['litter', 1]
	],
	cleared: [
		['cartons', 2],
		['litter', 3],
		['single', 1]
	],
	lobby: [
		['reception', 2],
		['lounge', 3],
		['litter', 1]
	]
};

/** Most lounge or bar groups in one room: past it a room reads as a hotel, not an office. */
export const GROUP_CAP = 2;
/** What takes a capped spot: a working office's mix, or nothing. */
const OFFICE_MIX: readonly (readonly [Group, number])[] = [
	['bench', 3],
	['pair', 3],
	['board', 2],
	['round', 2],
	['cartons', 2],
	['single', 2],
	['litter', 1]
];
/** The chance a capped spot stays open floor. */
const OPEN_FLOOR = 0.3;

/** The share of a room's free spots tried, by use: a cleared room keeps most of its floor bare. */
const FREE_CHANCE: Readonly<Record<RoomUse, number>> = {
	desks: 0.85,
	private: 0.9,
	meeting: 0.8,
	break: 0.6,
	storage: 0.5,
	cleared: 0.3,
	lobby: 0.6
};

// ---------------------------------------------------------------- geometry

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const dot = (p: XZ, q: XZ) => p[0] * q[0] + p[1] * q[1];
const len = (p: XZ) => Math.hypot(p[0], p[1]);

/** An oriented rectangle on plan: centre, unit axis `u` (its width), half sizes. */
export interface Footprint {
	readonly c: XZ;
	readonly u: XZ;
	readonly hw: number;
	readonly hd: number;
}

function corners(f: Footprint): XZ[] {
	const n: XZ = [-f.u[1], f.u[0]];
	const out: XZ[] = [];
	for (const [su, sn] of [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1]
	] as const)
		out.push([
			f.c[0] + f.u[0] * su * f.hw + n[0] * sn * f.hd,
			f.c[1] + f.u[1] * su * f.hw + n[1] * sn * f.hd
		]);
	return out;
}

/** Separating axes: do two footprints, each grown by `m`, overlap? */
export function overlaps(a: Footprint, b: Footprint, m = 0): boolean {
	const axes: XZ[] = [a.u, [-a.u[1], a.u[0]], b.u, [-b.u[1], b.u[0]]];
	const d = sub(b.c, a.c);
	for (const ax of axes) {
		const ra =
			Math.abs(dot(a.u, ax)) * (a.hw + m) + Math.abs(dot([-a.u[1], a.u[0]], ax)) * (a.hd + m);
		const rb = Math.abs(dot(b.u, ax)) * b.hw + Math.abs(dot([-b.u[1], b.u[0]], ax)) * b.hd;
		if (Math.abs(dot(d, ax)) > ra + rb) return false;
	}
	return true;
}

/** Does segment a-b come within `m` of the footprint? Clipped in its own frame. */
function segmentHits(f: Footprint, a: XZ, b: XZ, m: number): boolean {
	const n: XZ = [-f.u[1], f.u[0]];
	const pa: XZ = [dot(sub(a, f.c), f.u), dot(sub(a, f.c), n)];
	const pb: XZ = [dot(sub(b, f.c), f.u), dot(sub(b, f.c), n)];
	const hx = f.hw + m,
		hz = f.hd + m;
	let t0 = 0,
		t1 = 1;
	const d: XZ = [pb[0] - pa[0], pb[1] - pa[1]];
	for (const [p, q] of [
		[-d[0], pa[0] + hx],
		[d[0], hx - pa[0]],
		[-d[1], pa[1] + hz],
		[d[1], hz - pa[1]]
	] as const) {
		if (p === 0) {
			if (q < 0) return false;
		} else {
			const r = q / p;
			if (p < 0) t0 = Math.max(t0, r);
			else t1 = Math.min(t1, r);
			if (t0 > t1) return false;
		}
	}
	return true;
}

/** The convex outline's inward half-planes. */
function halvesOf(poly: readonly XZ[]): { n: XZ; c: number }[] {
	let cx = 0,
		cz = 0;
	for (const p of poly) {
		cx += p[0];
		cz += p[1];
	}
	const mid: XZ = [cx / poly.length, cz / poly.length];
	const out: { n: XZ; c: number }[] = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i]!,
			b = poly[(i + 1) % poly.length]!;
		const d = sub(b, a);
		const l = len(d);
		if (l < 1e-9) continue;
		let n: XZ = [-d[1] / l, d[0] / l];
		if (dot(n, sub(mid, a)) < 0) n = [-n[0], -n[1]];
		out.push({ n, c: dot(n, a) });
	}
	return out;
}

// ---------------------------------------------------------------- a floor's plan

interface Wall {
	readonly a: XZ;
	readonly b: XZ;
	readonly thickness: number;
	readonly kind: Partition['kind'] | 'outer';
	/** For outer walls: where windows and doors are cut, metres from a, and how low they come. */
	readonly holes: readonly { u0: number; u1: number; y0: number }[];
	readonly gaps: readonly { from: number; to: number }[];
}

/** What a floor offers to place things in: its walls, its keep-clear zones, and its rooms. */
export interface FloorSite {
	readonly floor: Floor;
	readonly walls: readonly Wall[];
	/** Unit vector along the spine (the building's long side), and out of the core's door. */
	readonly along: XZ;
	readonly out: XZ;
	/** Keep-clear discs: doorways, the core's door, street doors. */
	readonly discs: readonly { c: XZ; r: number }[];
	/** Rooms: the spine's two sides, cut by the partitions across them. */
	roomOf(p: XZ): string;
	/** Is a footprint clear of every wall, column, the core, the spine and the discs? */
	fits(f: Footprint, own?: Wall | null): boolean;
}

export function siteOf(inside: Interior, floor: Floor): FloorSite {
	const walls: Wall[] = [
		...floor.perimeter.map((w) => {
			const off: XZ = [(-w.out[0] * SKIN) / 2, (-w.out[1] * SKIN) / 2];
			return {
				a: [w.a[0] + off[0], w.a[1] + off[1]] as XZ,
				b: [w.b[0] + off[0], w.b[1] + off[1]] as XZ,
				thickness: SKIN,
				kind: 'outer' as const,
				holes: w.holes.map((h) => ({ u0: h.u0, u1: h.u1, y0: h.y0 })),
				gaps: w.doors.map((d) => ({ from: d.u0, to: d.u1 }))
			};
		}),
		...floor.walls.map((w) => ({
			a: w.a,
			b: w.b,
			thickness: w.thickness,
			kind: w.kind,
			holes: [],
			gaps: w.gaps.map((g) => ({ from: g.from, to: g.to }))
		}))
	];
	const core = inside.stair.core;
	const coreMid: XZ = [(core.x0 + core.x1) / 2, (core.z0 + core.z1) / 2];
	const toDoor = sub(inside.stair.door, coreMid);
	// The core's door faces along x or z: snap.
	const out: XZ =
		Math.abs(toDoor[0]) > Math.abs(toDoor[1])
			? [Math.sign(toDoor[0]), 0]
			: [0, Math.sign(toDoor[1])];
	const along: XZ = [-out[1], out[0]];
	// The core's face the door is in: the spine runs in front of it.
	const face = Math.max(dot([core.x0, core.z0], out), dot([core.x1, core.z1], out));
	const discs: { c: XZ; r: number }[] = [{ c: inside.stair.door, r: CORE_DOOR_CLEAR }];
	const at = (w: { a: XZ; b: XZ }, m: number): XZ => {
		const l = len(sub(w.b, w.a)) || 1;
		return [w.a[0] + ((w.b[0] - w.a[0]) * m) / l, w.a[1] + ((w.b[1] - w.a[1]) * m) / l];
	};
	for (const w of walls)
		for (const g of w.gaps)
			discs.push({
				c: at(w, (g.from + g.to) / 2),
				r: (g.to - g.from) / 2 + (w.kind === 'outer' ? STREET_DOOR_CLEAR : DOOR_CLEAR)
			});
	const halves = halvesOf(floor.outline);
	const inner = SKIN + 0.05;
	// Walls bucketed on a 4 m grid, for the many footprints a floor tries.
	const CELL = 4;
	const buckets = new Map<string, Wall[]>();
	const key = (i: number, j: number) => `${i},${j}`;
	for (const w of walls) {
		const r = w.thickness / 2 + 0.1;
		const i0 = Math.floor((Math.min(w.a[0], w.b[0]) - r) / CELL),
			i1 = Math.floor((Math.max(w.a[0], w.b[0]) + r) / CELL);
		const j0 = Math.floor((Math.min(w.a[1], w.b[1]) - r) / CELL),
			j1 = Math.floor((Math.max(w.a[1], w.b[1]) + r) / CELL);
		for (let i = i0; i <= i1; i++)
			for (let j = j0; j <= j1; j++) {
				const list = buckets.get(key(i, j));
				if (list) list.push(w);
				else buckets.set(key(i, j), [w]);
			}
	}
	// Partitions across the spine, by where they cross it: the rooms' edges.
	const cuts = walls
		.filter((w) => w.kind === 'partition' || w.kind === 'unit')
		.filter((w) => Math.abs(dot(sub(w.b, w.a), along)) < 0.2 * len(sub(w.b, w.a)))
		.map((w) => ({ at: dot(w.a, along), lo: Math.min(dot(w.a, out), dot(w.b, out)) }));
	const spineBack = face + SPINE_FROM;
	const spineFront = face + SPINE_TO;
	const side = (p: XZ) => (dot(p, out) > spineFront ? 'front' : 'back');
	return {
		floor,
		walls,
		along,
		out,
		discs,
		roomOf(p) {
			const s = side(p);
			const a = dot(p, along);
			const n = cuts.filter((c) => c.at < a && (s === 'front' ? c.lo > face : c.lo <= face)).length;
			return `${s}${n}`;
		},
		fits(f, own = null) {
			const cs = corners(f);
			for (const p of cs) for (const h of halves) if (dot(h.n, p) - h.c < inner) return false;
			// The core, the stair hole, and the spine before the core's door.
			const coreBox: Footprint = {
				c: coreMid,
				u: [1, 0],
				hw: (core.x1 - core.x0) / 2 + 0.5,
				hd: (core.z1 - core.z0) / 2 + 0.5
			};
			if (overlaps(coreBox, f)) return false;
			for (const p of [...cs, f.c]) {
				const o = dot(p, out);
				if (o > spineBack - 0.1 && o < spineFront + 0.15) return false;
			}
			// The spine band, even where no corner falls in it (a long table across it).
			const lo = Math.min(...cs.map((p) => dot(p, out))),
				hi = Math.max(...cs.map((p) => dot(p, out)));
			if (lo < spineFront && hi > spineBack) return false;
			for (const col of floor.columns)
				if (overlaps({ c: col, u: [1, 0], hw: 0.3, hd: 0.3 }, f, 0.15)) return false;
			for (const d of discs) {
				const p = sub(d.c, f.c);
				const n: XZ = [-f.u[1], f.u[0]];
				const qx = Math.max(0, Math.abs(dot(p, f.u)) - f.hw),
					qz = Math.max(0, Math.abs(dot(p, n)) - f.hd);
				if (Math.hypot(qx, qz) < d.r) return false;
			}
			const r = Math.hypot(f.hw, f.hd);
			const i0 = Math.floor((f.c[0] - r) / CELL),
				i1 = Math.floor((f.c[0] + r) / CELL);
			const j0 = Math.floor((f.c[1] - r) / CELL),
				j1 = Math.floor((f.c[1] + r) / CELL);
			const seen = new Set<Wall>();
			for (let i = i0; i <= i1; i++)
				for (let j = j0; j <= j1; j++)
					for (const w of buckets.get(key(i, j)) ?? []) {
						if (w === own || seen.has(w)) continue;
						seen.add(w);
						if (segmentHits(f, w.a, w.b, w.thickness / 2 + 0.04)) return false;
					}
			return true;
		}
	};
}

// ---------------------------------------------------------------- placing

/** A part of a group, in the group's own frame: x right, z toward its front. */
interface Part {
	readonly item: ItemRef;
	readonly x: number;
	readonly z: number;
	/** Over the floor. */
	readonly y?: number;
	/** Radians, in the group's frame. */
	readonly yaw?: number;
}

interface Built {
	readonly parts: Part[];
	/** The group's footprint, its own frame: x from x0 to x1, z from z0 to z1. */
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}

const DESK_TOP = 0.758;
const WIDE_TOP = 0.772;
const TABLE_TOP = 0.765;
const BAR_TOP = 0.98;

const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;
const jitter = (rnd: Rnd, s: number) => (rnd() - 0.5) * 2 * s;

/** What a desk is left with: a monitor and keyboard most of the time, then the day's clutter. */
function deskTop(
	rnd: Rnd,
	top: number,
	w: number,
	parts: Part[],
	at: (x: number, z: number) => XZ
) {
	const put = (item: ItemRef, x: number, z: number, yaw = 0) => {
		const [px, pz] = at(x, z);
		parts.push({ item, x: px, z: pz, y: top, yaw });
	};
	const half = w / 2 - 0.15;
	const left = rnd() < 0.5 ? -1 : 1;
	if (rnd() < 0.8) {
		put(O('monitor'), left * 0.3 + jitter(rnd, 0.05), -0.17, jitter(rnd, 0.25));
		if (rnd() < 0.9) put(O('keyboard'), left * 0.3 + jitter(rnd, 0.05), 0.1, jitter(rnd, 0.15));
		if (rnd() < 0.8) put(O('mouse'), left * 0.3 + 0.32, 0.1, jitter(rnd, 0.6));
	} else if (rnd() < 0.7) {
		put(O('laptop'), left * 0.3, 0, jitter(rnd, 0.4));
	}
	const spots: [number, number][] = [
		[-left * half * 0.9, -0.12],
		[-left * half * 0.45, 0.08],
		[-left * 0.05, -0.18],
		[left * half * 0.95, 0.15]
	];
	const clutter: (readonly [ItemRef, number])[] = [
		[O('cup'), 3],
		[O('mug'), 2],
		[O('takeaway'), 3],
		[O('paper'), 5],
		[O('notebook'), 2],
		[O('phone'), 3],
		[O('files'), 2],
		[O('books'), 2],
		[O('pad'), 2],
		[O('calculator'), 1],
		[O('desk-stand'), 2],
		[O('flower'), 1],
		[O('speaker'), 1],
		[O('file'), 1]
	];
	const total = clutter.reduce((n, [, k]) => n + k, 0);
	for (const [x, z] of spots) {
		if (rnd() < 0.35) continue;
		let r = rnd() * total;
		let item = clutter[0]![0];
		for (const [it, k] of clutter)
			if ((r -= k) < 0) {
				item = it;
				break;
			}
		put(item, x + jitter(rnd, 0.06), z + jitter(rnd, 0.04), jitter(rnd, 0.8));
	}
}

/**
 * A desk, its pedestal and its chair, facing +z (the sitter's side), the
 * desk's back on z = 0. `wide`: the manager's desk.
 */
function workstation(rnd: Rnd, x: number, back: number, facing: 1 | -1, wide = false): Part[] {
	const parts: Part[] = [];
	const [w, , d] = itemSize(wide ? O('desk-wide') : O('desk'));
	const top = wide ? WIDE_TOP : DESK_TOP;
	const zc = back + (facing * d) / 2;
	const yaw = facing === 1 ? 0 : Math.PI;
	// The group's frame turned to face `facing`.
	const at = (lx: number, lz: number): XZ => [x + lx * facing, zc + lz * facing];
	parts.push({ item: wide ? O('desk-wide') : O('desk'), x, z: zc, yaw });
	// The pedestal under the right end, and its top drawer now and then left open.
	const side = rnd() < 0.5 ? 1 : -1;
	const [px, pz] = at(side * (w / 2 - 0.32), 0.03);
	parts.push({ item: O('pedestal'), x: px, z: pz, yaw });
	const open = rnd() < 0.3 ? 0.18 + rnd() * 0.12 : 0;
	const [dx, dz] = at(side * (w / 2 - 0.32), 0.03 + open);
	parts.push({ item: O('pedestal-drawer'), x: dx, z: dz, yaw });
	deskTop(rnd, top, w, parts, at);
	// The chair, pushed back and turned as it was left: now and then gone.
	if (rnd() < 0.9) {
		const chair = wide ? O('chair') : pick(rnd, [O('chair'), O('chair'), O('chair-plain')]);
		const [cx, cz] = at(-side * 0.25 + jitter(rnd, 0.2), d / 2 + 0.35 + rnd() * 0.55);
		parts.push({ item: chair, x: cx, z: cz, yaw: yaw + Math.PI + jitter(rnd, 0.9) });
	}
	// A bin by the desk, and something on the floor.
	if (rnd() < 0.5) {
		const [bx, bz] = at(-side * (w / 2 - 0.15), d / 2 + 0.05);
		parts.push({ item: O('bin'), x: bx, z: bz });
	}
	if (rnd() < 0.35) {
		const [fx, fz] = at(jitter(rnd, w / 2), d / 2 + 0.3 + rnd() * 0.6);
		parts.push({
			item: pick(rnd, [O('paper'), O('crumple'), O('paper')]),
			x: fx,
			z: fz,
			yaw: rnd() * 6.28
		});
	}
	return parts;
}

function chairsRound(
	rnd: Rnd,
	parts: Part[],
	seats: readonly { x: number; z: number; yaw: number }[],
	chair: ItemRef
) {
	for (const s of seats) {
		if (rnd() < 0.15) continue;
		const out = 0.05 + rnd() * 0.45;
		parts.push({
			item: chair,
			x: s.x + Math.sin(s.yaw + Math.PI) * out,
			z: s.z + Math.cos(s.yaw + Math.PI) * out,
			yaw: s.yaw + jitter(rnd, 0.7)
		});
	}
}

function tableTop(rnd: Rnd, parts: Part[], w: number, d: number, top: number) {
	const n = Math.floor(rnd() * 5);
	for (let i = 0; i < n; i++)
		parts.push({
			item: pick(rnd, [
				O('paper'),
				O('paper'),
				O('cup'),
				O('takeaway'),
				O('laptop'),
				O('notebook')
			]),
			x: jitter(rnd, w / 2 - 0.25),
			z: jitter(rnd, d / 2 - 0.2),
			y: top,
			yaw: rnd() * 6.28
		});
}

/** A group: its parts in its own frame and its footprint, or null if the room cannot take it. */
function build(group: Group, rnd: Rnd): Built | null {
	const parts: Part[] = [];
	switch (group) {
		case 'single': {
			parts.push(...workstation(rnd, 0, -0.35, 1));
			return { parts, x0: -0.9, x1: 0.9, z0: -0.4, z1: 1.55 };
		}
		case 'manager': {
			parts.push(...workstation(rnd, 0, -0.45, 1, true));
			// A visitor's chair or two across the desk.
			for (const x of [-0.45, 0.45])
				if (rnd() < 0.6)
					parts.push({ item: O('chair-plain'), x, z: -1.0 - rnd() * 0.3, yaw: jitter(rnd, 0.5) });
			return { parts, x0: -1.0, x1: 1.0, z0: -1.5, z1: 1.6 };
		}
		case 'pair': {
			// Two desks back to back (the pack's Group_desk_07).
			parts.push(...workstation(rnd, 0, 0, 1), ...workstation(rnd, 0, 0, -1));
			return { parts, x0: -0.9, x1: 0.9, z0: -1.9, z1: 1.9 };
		}
		case 'bench': {
			// Two to four pairs side by side (Group_desk_01, _02, _05).
			const n = 2 + Math.floor(rnd() * 3);
			const w = itemSize(O('desk'))[0];
			for (let i = 0; i < n; i++) {
				const x = (i - (n - 1) / 2) * w;
				parts.push(...workstation(rnd, x, 0, 1), ...workstation(rnd, x, 0, -1));
			}
			return { parts, x0: (-n * w) / 2 - 0.05, x1: (n * w) / 2 + 0.05, z0: -1.9, z1: 1.9 };
		}
		case 'round': {
			// A square table and its chairs (Group_table_01, _03).
			const [w, , d] = itemSize(O('table-square'));
			parts.push({ item: O('table-square'), x: 0, z: 0 });
			const r = w / 2 + 0.25;
			const seats = [0, 1, 2, 3].flatMap((k) => {
				const a = (k * Math.PI) / 2;
				return [-0.4, 0.4].map((s) => ({
					x: Math.sin(a) * r + Math.cos(a) * s,
					z: Math.cos(a) * r - Math.sin(a) * s,
					yaw: a + Math.PI
				}));
			});
			chairsRound(
				rnd,
				parts,
				seats,
				pick(rnd, [O('chair-blue'), O('chair-red'), O('chair-stack')])
			);
			tableTop(rnd, parts, w, d, TABLE_TOP);
			return { parts, x0: -1.75, x1: 1.75, z0: -1.75, z1: 1.75 };
		}
		case 'board': {
			// The long boardroom table (Group_table_04).
			const [w, , d] = itemSize(O('table-long'));
			parts.push({ item: O('table-long'), x: 0, z: 0 });
			const seats: { x: number; z: number; yaw: number }[] = [];
			for (let k = 0; k < 5; k++) {
				const x = (k - 2) * 0.95;
				seats.push({ x, z: d / 2 + 0.3, yaw: Math.PI }, { x, z: -d / 2 - 0.3, yaw: 0 });
			}
			seats.push(
				{ x: w / 2 + 0.3, z: 0, yaw: -Math.PI / 2 },
				{ x: -w / 2 - 0.3, z: 0, yaw: Math.PI / 2 }
			);
			chairsRound(rnd, parts, seats, pick(rnd, [O('chair'), O('chair-blue'), O('chair-red')]));
			tableTop(rnd, parts, w, d, TABLE_TOP);
			return { parts, x0: -w / 2 - 0.9, x1: w / 2 + 0.9, z0: -d / 2 - 0.9, z1: d / 2 + 0.9 };
		}
		case 'lounge': {
			// Armchairs round a low table on a rug (Group_sofa_01).
			const rug = rnd() < 0.5 ? O('rug') : O('rug-wide');
			parts.push({ item: rug, x: 0, z: 0, yaw: rnd() < 0.5 ? 0 : Math.PI / 2 });
			parts.push({ item: O('table-low'), x: 0, z: 0, yaw: jitter(rnd, 0.1) });
			const chair = pick(rnd, [
				O('armchair'),
				O('armchair-wide'),
				O('armchair-blue'),
				O('armchair-green')
			]);
			for (const [x, z, yaw] of [
				[0, 1.05, Math.PI],
				[0, -1.05, 0],
				[1.25, 0, -Math.PI / 2],
				[-1.25, 0, Math.PI / 2]
			] as const)
				if (rnd() < 0.7) parts.push({ item: chair, x, z, yaw: yaw + jitter(rnd, 0.4) });
			if (rnd() < 0.6)
				parts.push({
					item: pick(rnd, [O('takeaway'), O('cup'), O('paper')]),
					x: 0.2,
					z: 0,
					y: 0.44,
					yaw: rnd() * 6
				});
			return { parts, x0: -1.75, x1: 1.75, z0: -1.55, z1: 1.55 };
		}
		case 'bar': {
			// A high table and its stools (Group_table_02).
			const [w, , d] = itemSize(O('table-high'));
			parts.push({ item: O('table-high'), x: 0, z: 0 });
			const seats: { x: number; z: number; yaw: number }[] = [];
			for (const x of [-0.8, 0, 0.8])
				seats.push({ x, z: d / 2 + 0.25, yaw: Math.PI }, { x, z: -d / 2 - 0.25, yaw: 0 });
			chairsRound(rnd, parts, seats, O('chair-stack'));
			tableTop(rnd, parts, w, d, BAR_TOP);
			return { parts, x0: -w / 2 - 0.2, x1: w / 2 + 0.2, z0: -d / 2 - 0.8, z1: d / 2 + 0.8 };
		}
		case 'cartons': {
			// Packed and never taken: a stack or two.
			const n = 2 + Math.floor(rnd() * 4);
			for (let i = 0; i < n; i++) {
				const big = rnd() < 0.6;
				const x = jitter(rnd, 0.7),
					z = jitter(rnd, 0.5);
				parts.push({ item: big ? O('carton') : O('carton-small'), x, z, yaw: jitter(rnd, 0.6) });
				if (big && rnd() < 0.4)
					parts.push({
						item: O('carton-small'),
						x,
						z,
						y: itemSize(O('carton'))[1],
						yaw: jitter(rnd, 1)
					});
			}
			return { parts, x0: -1.2, x1: 1.2, z0: -1.0, z1: 1.0 };
		}
		case 'reception': {
			// The pack's information desk: its low working side on +z, the counter
			// on -z where visitors stood. The receptionist's chair pushed back.
			parts.push({ item: O('reception'), x: 0, z: 0 });
			parts.push({
				item: O('chair'),
				x: jitter(rnd, 0.6),
				z: 0.95 + rnd() * 0.35,
				yaw: Math.PI + jitter(rnd, 0.8)
			});
			if (rnd() < 0.6)
				parts.push({ item: O('phone'), x: jitter(rnd, 0.8), z: 0.2, y: 0.76, yaw: Math.PI });
			return { parts, x0: -1.5, x1: 1.5, z0: -0.5, z1: 1.55 };
		}
		case 'litter': {
			// What fell in the rush: papers, a dropped cup, a chair left in the open.
			const n = 2 + Math.floor(rnd() * 4);
			for (let i = 0; i < n; i++)
				parts.push({
					item: pick(rnd, [
						O('paper'),
						O('paper'),
						O('crumple'),
						O('takeaway'),
						O('file'),
						O('notebook')
					]),
					x: jitter(rnd, 0.8),
					z: jitter(rnd, 0.8),
					yaw: rnd() * 6.28
				});
			if (rnd() < 0.4)
				parts.push({
					item: pick(rnd, [O('chair'), O('chair-plain')]),
					x: jitter(rnd, 0.4),
					z: jitter(rnd, 0.4),
					yaw: rnd() * 6.28
				});
			return { parts, x0: -1, x1: 1, z0: -1, z1: 1 };
		}
	}
}

/** One floor of offices: every placement, in world space. */
export function furnishOfficeFloor(inside: Interior, k: number, forceUse?: RoomUse): Placement[] {
	const floor = inside.floors[k]!;
	const rnd = seeded(((inside.seed * 31 + 317) ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0);
	const site = siteOf(inside, floor);
	const out: Placement[] = [];
	const taken: Footprint[] = [];
	const y = floor.y;
	const uses = new Map<string, RoomUse>();
	const useOf = (p: XZ): RoomUse => {
		const room = site.roomOf(p);
		let use = uses.get(room);
		if (!use && forceUse) {
			use = forceUse;
			uses.set(room, use);
		}
		if (!use) {
			const menu = USES[floor.plan];
			const total = Object.values(menu).reduce((n, w) => n + w, 0);
			let r = rnd() * total;
			use = 'cleared';
			for (const [u, w] of Object.entries(menu) as [RoomUse, number][])
				if ((r -= w) < 0) {
					use = u;
					break;
				}
			uses.set(room, use);
		}
		return use;
	};
	let triangles = 0;
	const placeWorld = (item: ItemRef, c: XZ, yaw: number, dy = 0) => {
		out.push({ item, x: c[0], y: y + dy, z: c[1], yaw, scale: 1, prop: -1 });
		triangles += itemTriangles(item);
	};

	// Cladding first: what stands against a clad wall stands off its panels.
	const clad = cladding(rnd, site);
	for (const p of clad.placements) {
		out.push({ ...p, y });
		triangles += itemTriangles(p.item);
	}

	// Against the walls.
	for (const w of site.walls) {
		const d = sub(w.b, w.a);
		const l = len(d);
		if (l < 1.5 || w.kind === 'core') continue;
		const u: XZ = [d[0] / l, d[1] / l];
		const left: XZ = [-u[1], u[0]];
		for (const n of [left, [-left[0], -left[1]] as XZ]) {
			const mid: XZ = [(w.a[0] + w.b[0]) / 2 + n[0] * 0.6, (w.a[1] + w.b[1]) / 2 + n[1] * 0.6];
			if (!insideOutline(floor.outline, mid)) continue;
			const half = clad.walls.has(w) ? Math.max(w.thickness, PANEL) / 2 : w.thickness / 2;
			for (let s = 0.7 + rnd() * 1.2; s < l - 0.7; s += 1.1 + rnd() * 1.1) {
				const spot: XZ = [w.a[0] + u[0] * s + n[0] * 1, w.a[1] + u[1] * s + n[1] * 1];
				const use = useOf(spot);
				if (rnd() > WALL_CHANCE[use]) continue;
				const choice = weighted(rnd, WALL_MENU[use]);
				const item = wallItem(rnd, choice);
				if (!item) continue;
				const hung = choice === 'art';
				// Under a window only what is lower than its sill.
				const [iw, ih, id] = itemSize(item);
				if (
					!hung &&
					w.holes.some((h) => h.u0 < s + iw / 2 && h.u1 > s - iw / 2 && h.y0 < y + ih + 0.05)
				)
					continue;
				if (hung && w.kind === 'outer') continue;
				const off = half + BACK_GAP + id / 2;
				const c: XZ = [w.a[0] + u[0] * s + n[0] * off, w.a[1] + u[1] * s + n[1] * off];
				const f: Footprint = { c, u, hw: iw / 2, hd: hung ? 0.05 : id / 2 };
				if (!site.fits(f, w)) continue;
				if (taken.some((t) => overlaps(t, f, hung ? 0 : 0.05))) continue;
				const yaw = Math.atan2(n[0], n[1]);
				if (hung) {
					// Pivots mid-frame: hung at eye height; a clock higher.
					const h = item === O('clock') ? 2.3 : 1.65 + rnd() * 0.15;
					placeWorld(item, c, yaw, h);
					continue;
				}
				placeWorld(item, c, yaw);
				taken.push(f);
				// A drink, a cup or a coffee machine on what has a top.
				if (item === O('cabinet-mid') && rnd() < 0.7) {
					placeWorld(pick(rnd, [O('coffee'), O('microwave'), O('takeaway')]), c, yaw, ih);
				} else if (item === O('cabinet-low') && rnd() < 0.5) {
					placeWorld(
						pick(rnd, [O('files'), O('books-stack'), O('phone')]),
						c,
						yaw + jitter(rnd, 0.3),
						ih
					);
				} else if (item === O('carton') && rnd() < 0.35) {
					placeWorld(O('carton-small'), c, yaw + jitter(rnd, 0.6), ih);
				}
			}
		}
	}

	// Free in the rooms: a grid along the spine, each spot a group its room takes.
	const a0 = Math.min(...floor.outline.map((p) => dot(p, site.along)));
	const a1 = Math.max(...floor.outline.map((p) => dot(p, site.along)));
	const b0 = Math.min(...floor.outline.map((p) => dot(p, site.out)));
	const b1 = Math.max(...floor.outline.map((p) => dot(p, site.out)));
	let reception = false;
	const grouped = new Map<string, number>();
	const STEP_A = 2.6,
		STEP_B = 2.4;
	for (let b = b0 + 1.4 + rnd() * 0.6; b < b1 - 1; b += STEP_B)
		for (let a = a0 + 1.4 + rnd() * 0.8; a < a1 - 1; a += STEP_A) {
			const c: XZ = [site.along[0] * a + site.out[0] * b, site.along[1] * a + site.out[1] * b];
			const use = useOf(c);
			if (rnd() > FREE_CHANCE[use]) continue;
			let group = weighted(rnd, FREE_MENU[use]);
			// A big break room or hall: a lounge or two, then desks, tables and bare floor.
			if (group === 'lounge' || group === 'bar') {
				const key = `${site.roomOf(c)}:${group}`;
				const n = grouped.get(key) ?? 0;
				if (n >= GROUP_CAP) {
					if (rnd() < OPEN_FLOOR) continue;
					group = weighted(rnd, OFFICE_MIX);
				} else grouped.set(key, n + 1);
			}
			// One front desk to a lobby.
			if (group === 'reception' && reception) group = 'lounge';
			const built = build(group, rnd);
			if (!built) continue;
			// Desks and tables square to the building; a lounge or litter any way.
			const loose = group === 'litter' || group === 'cartons';
			const turns = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
			const yaw0 = Math.atan2(site.out[0], site.out[1]);
			const yaw = yaw0 + pick(rnd, turns) + (loose ? jitter(rnd, 0.4) : 0);
			const ux: XZ = [Math.cos(yaw), -Math.sin(yaw)];
			const uz: XZ = [Math.sin(yaw), Math.cos(yaw)];
			const mx = (built.x0 + built.x1) / 2,
				mz = (built.z0 + built.z1) / 2;
			const fc: XZ = [c[0] + ux[0] * mx + uz[0] * mz, c[1] + ux[1] * mx + uz[1] * mz];
			const f: Footprint = {
				c: fc,
				u: ux,
				hw: (built.x1 - built.x0) / 2,
				hd: (built.z1 - built.z0) / 2
			};
			if (!site.fits(f)) continue;
			if (taken.some((t) => overlaps(t, f, AISLE))) continue;
			// The floor's triangles held under its budget: past it, the rest stays bare.
			const cost = built.parts.reduce((n, p) => n + itemTriangles(p.item), 0);
			if (triangles + cost > FLOOR_TRIANGLES) continue;
			taken.push(f);
			if (group === 'reception') reception = true;
			for (const p of built.parts) {
				const wc: XZ = [c[0] + ux[0] * p.x + uz[0] * p.z, c[1] + ux[1] * p.x + uz[1] * p.z];
				placeWorld(p.item, wc, yaw + (p.yaw ?? 0), p.y ?? 0);
			}
		}
	return out;
}

function insideOutline(poly: readonly XZ[], p: XZ): boolean {
	return halvesOf(poly).every((h) => dot(h.n, p) - h.c > SKIN);
}

function weighted<T>(rnd: Rnd, menu: readonly (readonly [T, number])[]): T {
	const total = menu.reduce((n, [, w]) => n + w, 0);
	let r = rnd() * total;
	for (const [it, w] of menu) if ((r -= w) < 0) return it;
	return menu[0]![0];
}

function wallItem(rnd: Rnd, choice: WallPiece): ItemRef | null {
	switch (choice) {
		case 'files':
			return pick(rnd, [O('cabinet-tall'), O('cabinet-mid'), O('cabinet-low'), O('cabinet-tall')]);
		case 'art':
			return pick(rnd, [O('board'), O('canvas'), O('frame'), O('clock')]);
		case 'carton':
			return pick(rnd, [O('carton'), O('carton-small'), O('carton')]);
		default:
			return choice;
	}
}

/** A floor's finish: one panel family on its partitions and spine walls, or none. */
function cladding(
	rnd: Rnd,
	site: FloorSite
): { placements: Omit<Placement, 'y'>[]; walls: Set<Wall> } {
	const floor = site.floor;
	const walls = new Set<Wall>();
	const placements: Omit<Placement, 'y'>[] = [];
	const height = floor.ceiling - floor.y;
	const family = pick(rnd, ['none', 'none', 'a', 'b', 'c'] as const);
	if (family === 'none' || height < CLAD_MIN || height > CLAD_MAX) return { placements, walls };
	for (const w of site.walls) {
		if (w.kind !== 'partition' && w.kind !== 'spine') continue;
		const d = sub(w.b, w.a);
		const l = len(d);
		const u: XZ = [d[0] / l, d[1] / l];
		// Runs between the doorways, short of the walls each end meets.
		const edges = [
			{ from: -Infinity, to: 0 },
			...[...w.gaps].sort((p, q) => p.from - q.from),
			{ from: l, to: Infinity }
		];
		for (let i = 0; i + 1 < edges.length; i++) {
			let s0 = edges[i]!.to,
				s1 = edges[i + 1]!.from;
			if (i === 0) s0 += 0.3;
			if (i + 2 === edges.length) s1 -= 0.3;
			// Clip to the floor's inside.
			const inA = (s: number) =>
				insideOutline(floor.outline, [w.a[0] + u[0] * s, w.a[1] + u[1] * s]);
			while (s0 < s1 && !inA(s0)) s0 += 0.1;
			while (s1 > s0 && !inA(s1)) s1 -= 0.1;
			const run = s1 - s0;
			if (run < PANEL_WIDTH[1]) continue;
			const pieces: (1 | 2 | 4)[] = [];
			let left = run;
			for (const k of [4, 2, 1] as const)
				while (left >= PANEL_WIDTH[k] - 1e-6) {
					pieces.push(k);
					left -= PANEL_WIDTH[k];
				}
			let s = s0 + left / 2;
			// The panel's width along the wall: its x on u.
			const yaw = Math.atan2(-u[1], u[0]);
			for (const k of pieces) {
				const m = s + PANEL_WIDTH[k] / 2;
				const c: XZ = [w.a[0] + u[0] * m, w.a[1] + u[1] * m];
				// Stood clear of columns: a panel through one is left out.
				if (
					!floor.columns.some(
						(col) =>
							Math.abs(col[0] - c[0]) < PANEL_WIDTH[k] / 2 + 0.3 &&
							Math.abs(col[1] - c[1]) < PANEL_WIDTH[k] / 2 + 0.3
					)
				)
					placements.push({
						item: O(`wall-${family}-${k}`),
						x: c[0],
						z: c[1],
						yaw,
						scale: 1,
						prop: -1
					});
				s += PANEL_WIDTH[k];
			}
			walls.add(w);
		}
	}
	return { placements, walls };
}

/** Every floor of a building, as offices. */
export function furnishOffices(inside: Interior): Placement[] {
	return inside.floors.flatMap((_, k) => furnishOfficeFloor(inside, k));
}
