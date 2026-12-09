import { seeded } from '../breach/random';
import { box, type Box } from '../collision/proxy';
import type { Quat } from '../math';
import { SHOP_BAY, windowRects } from './facade';
import { CITY, SIDEWALK, type Building, type CityLayout, type Part } from './layout';

/**
 * The inside of Macross City's buildings (#217): the skeleton an on-foot
 * pilot (#222) or a Battloid will one day walk through. Doors onto the
 * street, a stair from the lobby to the top floor, windows cut exactly where
 * the facade paints them (facade.ts), and floor plans built separately and
 * mixed per building and per floor, so the same street is different inside
 * on every city seed.
 *
 * Nothing here runs until asked: `interiorFor(layout, id)` builds one
 * building from its own seeded stream (the city's seed and the building's
 * index), so the exteriors never move and an interior costs nothing until
 * someone stands at its door. Engine-free; render/city/interior draws it.
 *
 * The frame is the city's (layout.ts): metres, y up, storeys of 4 m. Human
 * scale inside: doors 2.4 m by 2.7 m to the street, 1 m inside.
 */
export type XZ = readonly [number, number];

export const STOREY = CITY.floor;
/** Floor slab thickness: a ceiling is the slab above's underside. */
export const SLAB = 0.3;
/** Floor tops stand this far over the storey lines, clear of the exterior's roof faces. */
export const LIFT = 0.05;
/** The ground floor's top: over the sidewalk's kerb (0.25). */
export const GROUND = 0.3;
/** How far in from the facade the inside face of an outer wall stands. */
export const SKIN = 0.35;
export const PARTITION = 0.15;
export const CORE_WALL = 0.2;
export const STREET_DOOR = { width: 2.4, height: 2.7 } as const;
export const INNER_DOOR = { width: 1, height: 2.2 } as const;

export type Plan = 'lobby' | 'shops' | 'open' | 'corridor' | 'offices' | 'hall';

/** A rectangle on a wall: metres along it from its first corner, and world heights. */
export interface Span {
	readonly u0: number;
	readonly u1: number;
	readonly y0: number;
	readonly y1: number;
}

export interface Rect {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}

/** One side of the building's outline, in the facade's own order: its windows count from `a`. */
export interface Facet {
	readonly a: XZ;
	readonly b: XZ;
	/** Unit normal out of the building. */
	readonly out: XZ;
	/** The facade's own u at `a`, and its u per metre toward `b` (1 but on round walls). */
	readonly u0: number;
	readonly uScale: number;
	/** The facade face's top, for the shader's last-half-storey rule. */
	readonly faceTop: number;
	/** Faces a street across the sidewalk. */
	readonly street: boolean;
}

export interface PerimeterWall extends Facet {
	readonly y0: number;
	readonly y1: number;
	/** Cut through the wall: windows, shopfronts, doors. Metres along a->b. */
	readonly holes: readonly Span[];
	/** Glazed parts of the holes. */
	readonly glass: readonly Span[];
	/** Walk-through parts of the holes. */
	readonly doors: readonly Span[];
}

export interface Gap {
	/** Metres from `a`. */
	readonly from: number;
	readonly to: number;
	/** World height of the doorway's head. */
	readonly top: number;
}

/** A wall inside: its centre line from a to b, floor to ceiling, with doorways. */
export interface Partition {
	readonly kind: 'partition' | 'spine' | 'core' | 'unit';
	readonly a: XZ;
	readonly b: XZ;
	readonly y0: number;
	readonly y1: number;
	readonly thickness: number;
	readonly gaps: readonly Gap[];
}

export interface Floor {
	/** Storey index: 0 is the street. */
	readonly level: number;
	/** Which of the building's parts it stands in. */
	readonly part: number;
	/** Floor top. */
	readonly y: number;
	/** The slab above's underside, or the roof's. */
	readonly ceiling: number;
	readonly plan: Plan;
	/** The building's outline at this floor, in facade order. */
	readonly outline: readonly XZ[];
	readonly floorHole: Rect | null;
	readonly ceilingHole: Rect | null;
	readonly perimeter: readonly PerimeterWall[];
	readonly walls: readonly Partition[];
	readonly columns: readonly XZ[];
	/** Ceiling light panels. */
	readonly lights: readonly Rect[];
	/** Collision for an on-foot mover: this floor's slab, walls, columns (and ceiling where it is a roof). */
	readonly boxes: readonly Box[];
}

export interface Flight {
	/** Centre of the foot and the head of the flight, on plan. */
	readonly from: XZ;
	readonly to: XZ;
	readonly width: number;
	readonly y0: number;
	readonly y1: number;
	/** Risers. */
	readonly steps: number;
}

export interface Landing extends Rect {
	readonly y: number;
}

export interface Stair {
	/** The core's outer walls, on plan. */
	readonly core: Rect;
	/** Where you stand outside the core's door, on plan. */
	readonly door: XZ;
	/** Floor tops it reaches, one per storey from the street (a double-height lobby's gap included). */
	readonly levels: readonly number[];
	/** Two per storey: up to the half landing, then on up. */
	readonly flights: readonly Flight[];
	/** Half landings, and a landing inside the core's door on every storey above the street, SLAB deep. */
	readonly landings: readonly Landing[];
	readonly boxes: readonly Box[];
}

export interface StreetDoor {
	/** On the facade plane: the doorway's two sides. */
	readonly a: XZ;
	readonly b: XZ;
	readonly out: XZ;
	readonly y0: number;
	readonly y1: number;
	/** A shop unit's own door, in a shopfront bay. */
	readonly shop: boolean;
	readonly street: boolean;
}

export interface Interior {
	readonly id: number;
	readonly seed: number;
	readonly floors: readonly Floor[];
	readonly stair: Stair;
	readonly doors: readonly StreetDoor[];
}

type Rnd = () => number;
const range = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();
const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;

// ---------------------------------------------------------------- geometry

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const lerp = (p: XZ, q: XZ, t: number): XZ => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
const len = (p: XZ) => Math.hypot(p[0], p[1]);

function centroid(poly: readonly XZ[]): XZ {
	let x = 0,
		z = 0;
	for (const p of poly) {
		x += p[0];
		z += p[1];
	}
	return [x / poly.length, z / poly.length];
}

interface Half {
	/** Inward unit normal. */
	readonly n: XZ;
	/** dot(n, p) >= c inside. */
	readonly c: number;
}

/** The convex polygon's sides as half-planes, inward, whatever its winding. */
const halfCache = new WeakMap<readonly XZ[], Half[]>();
function halves(poly: readonly XZ[]): Half[] {
	let cached = halfCache.get(poly);
	if (!cached) {
		cached = halvesOf(poly);
		halfCache.set(poly, cached);
	}
	return cached;
}
function halvesOf(poly: readonly XZ[]): Half[] {
	const mid = centroid(poly);
	const out: Half[] = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i]!,
			b = poly[(i + 1) % poly.length]!;
		const d = sub(b, a);
		const l = len(d);
		if (l < 1e-9) continue;
		let n: XZ = [-d[1] / l, d[0] / l];
		if (n[0] * (mid[0] - a[0]) + n[1] * (mid[1] - a[1]) < 0) n = [-n[0], -n[1]];
		out.push({ n, c: n[0] * a[0] + n[1] * a[1] });
	}
	return out;
}

function insideConvex(poly: readonly XZ[], p: XZ, margin = 0): boolean {
	return halves(poly).every((h) => h.n[0] * p[0] + h.n[1] * p[1] - h.c >= margin - 1e-9);
}

/** Keeps the part of a convex polygon where dot(n, p) >= c. */
export function clipPoly(poly: readonly XZ[], n: XZ, c: number): XZ[] {
	const out: XZ[] = [];
	const side = (p: XZ) => n[0] * p[0] + n[1] * p[1] - c;
	for (let i = 0; i < poly.length; i++) {
		const p = poly[i]!,
			q = poly[(i + 1) % poly.length]!;
		const sp = side(p),
			sq = side(q);
		if (sp >= 0) out.push(p);
		if (sp >= 0 !== sq >= 0) out.push(lerp(p, q, sp / (sp - sq)));
	}
	// A corner on the line comes out twice: drop the repeats (they make zero-area triangles).
	return out.filter((p, i) => {
		const q = out[(i + 1) % out.length]!;
		return out.length < 2 || Math.abs(p[0] - q[0]) > 1e-7 || Math.abs(p[1] - q[1]) > 1e-7;
	});
}

/** The convex polygon pulled in by `d` all round. */
function inset(poly: readonly XZ[], d: number): XZ[] {
	let out: XZ[] = [...poly];
	for (const h of halves(poly)) {
		out = clipPoly(out, h.n, h.c + d);
		if (out.length < 3) return [];
	}
	return out;
}

/** The parameter range of a->b inside the convex polygon, or null. */
function clipSegment(poly: readonly XZ[], a: XZ, b: XZ): [number, number] | null {
	let t0 = 0,
		t1 = 1;
	const d = sub(b, a);
	for (const h of halves(poly)) {
		const s = h.n[0] * a[0] + h.n[1] * a[1] - h.c;
		const k = h.n[0] * d[0] + h.n[1] * d[1];
		if (Math.abs(k) < 1e-12) {
			if (s < -1e-9) return null;
			continue;
		}
		const t = -s / k;
		if (k > 0) t0 = Math.max(t0, t);
		else t1 = Math.min(t1, t);
	}
	return t1 - t0 > 1e-6 ? [t0, t1] : null;
}

/** A convex polygon less an axis-aligned rectangle: up to four convex pieces. */
export function minusRect(poly: readonly XZ[], hole: Rect | null): XZ[][] {
	if (!hole) return [[...poly]];
	const pieces = [
		clipPoly(poly, [0, -1], -hole.z0),
		clipPoly(poly, [0, 1], hole.z1),
		clipPoly(clipPoly(clipPoly(poly, [0, 1], hole.z0), [0, -1], -hole.z1), [-1, 0], -hole.x0),
		clipPoly(clipPoly(clipPoly(poly, [0, 1], hole.z0), [0, -1], -hole.z1), [1, 0], hole.x1)
	];
	return pieces.filter((p) => p.length >= 3 && area(p) > 1e-4);
}

function area(poly: readonly XZ[]): number {
	let s = 0;
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i]!,
			b = poly[(i + 1) % poly.length]!;
		s += a[0] * b[1] - b[0] * a[1];
	}
	return Math.abs(s) / 2;
}

const QUAT_ID: Quat = { x: 0, y: 0, z: 0, w: 1 };
function yawQuat(yaw: number): Quat {
	return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

/** An upright box from a to b (its length), `thick` across, y0 to y1. */
function wallBox(a: XZ, b: XZ, thick: number, y0: number, y1: number): Box {
	const d = sub(b, a);
	const l = len(d);
	// Local x along the wall: a turn about +y by -atan2(dz, dx) (y up, right-handed).
	const yaw = -Math.atan2(d[1], d[0]);
	const flat = Math.abs(Math.sin(2 * yaw)) < 1e-9;
	const axisX = Math.abs(d[1]) < 1e-9;
	const half = flat
		? axisX
			? { x: l / 2, y: (y1 - y0) / 2, z: thick / 2 }
			: { x: thick / 2, y: (y1 - y0) / 2, z: l / 2 }
		: { x: l / 2, y: (y1 - y0) / 2, z: thick / 2 };
	return box(
		{ x: (a[0] + b[0]) / 2, y: (y0 + y1) / 2, z: (a[1] + b[1]) / 2 },
		half,
		flat ? QUAT_ID : yawQuat(yaw)
	);
}

function rectBox(r: Rect, y0: number, y1: number): Box {
	return box(
		{ x: (r.x0 + r.x1) / 2, y: (y0 + y1) / 2, z: (r.z0 + r.z1) / 2 },
		{ x: (r.x1 - r.x0) / 2, y: (y1 - y0) / 2, z: (r.z1 - r.z0) / 2 }
	);
}

/** Collision strip width under curved and cut-corner floors. */
const STRIP = 0.3;

/**
 * Boxes for a convex slab: itself if it is an upright rectangle, else strips
 * 0.3 m wide, each the polygon's narrowest span over its width, so no
 * box pokes out past a round or cut-off wall.
 */
function slabBoxes(poly: readonly XZ[], y0: number, y1: number): Box[] {
	const xs = poly.map((p) => p[0]);
	const zs = poly.map((p) => p[1]);
	const x0 = Math.min(...xs),
		x1 = Math.max(...xs),
		z0 = Math.min(...zs),
		z1 = Math.max(...zs);
	const rect = poly.every(
		(p) =>
			(Math.abs(p[0] - x0) < 1e-6 || Math.abs(p[0] - x1) < 1e-6) &&
			(Math.abs(p[1] - z0) < 1e-6 || Math.abs(p[1] - z1) < 1e-6)
	);
	if (rect) return [rectBox({ x0, x1, z0, z1 }, y0, y1)];
	// Strips this narrow leave at most their width uncovered along a slanted wall:
	// all of it inside the wall's own thickness (SKIN) and the step a foot takes.
	const out: Box[] = [];
	const n = Math.max(1, Math.ceil((x1 - x0) / STRIP));
	const span = (x: number): [number, number] | null => {
		const t = clipSegment(poly, [x, z0 - 1], [x, z1 + 1]);
		if (!t) return null;
		const h = z1 - z0 + 2;
		return [z0 - 1 + t[0] * h, z0 - 1 + t[1] * h];
	};
	for (let i = 0; i < n; i++) {
		const xa = x0 + ((x1 - x0) * i) / n,
			xb = x0 + ((x1 - x0) * (i + 1)) / n;
		const sa = span(xa + 1e-4),
			sb = span(xb - 1e-4);
		if (!sa || !sb) continue;
		const za = Math.max(sa[0], sb[0]),
			zb = Math.min(sa[1], sb[1]);
		if (zb - za > 0.05) out.push(rectBox({ x0: xa, x1: xb, z0: za, z1: zb }, y0, y1));
	}
	return out;
}

// ---------------------------------------------------------------- outline

/**
 * The world height of the part's walls' real top at (x, z) on its outline: its
 * `y1`, but on a wedge the roof falls linearly to `y1 - drop` on its slope side
 * (render/city/geometry wedge), so a gable end's top is a slant (#437).
 */
export function wallTopAt(p: Part, x: number, z: number): number {
	if (p.shape !== 'wedge' || !p.slope) return p.y1;
	const { side, drop } = p.slope;
	const k = (v: number) => Math.min(Math.max(v, 0), 1);
	const t =
		side === 'x0'
			? k((p.x1 - x) / (p.x1 - p.x0))
			: side === 'x1'
				? k((x - p.x0) / (p.x1 - p.x0))
				: side === 'z0'
					? k((p.z1 - z) / (p.z1 - p.z0))
					: k((z - p.z0) / (p.z1 - p.z0));
	return p.y1 - drop * t;
}

/** The part's walls in the order and with the u the city's geometry gives them (render/city/geometry). */
export function facetsOf(p: Part, streets: (a: XZ, b: XZ, out: XZ) => boolean): Facet[] {
	const raw: { a: XZ; b: XZ; u0: number; uScale: number; faceTop: number }[] = [];
	if (p.shape === 'cylinder') {
		const sides = 16;
		const cx = (p.x0 + p.x1) / 2,
			cz = (p.z0 + p.z1) / 2;
		// A flush drum's sides sit flat on its rect: the same turn and widening as render/city/build.
		const grow = p.flush ? 1 / Math.cos(Math.PI / sides) : 1;
		const turn = p.flush ? Math.PI / sides : 0;
		const rx = ((p.x1 - p.x0) / 2) * grow,
			rz = ((p.z1 - p.z0) / 2) * grow;
		const around = Math.PI * (rx + rz);
		const ring: XZ[] = [];
		for (let i = 0; i <= sides; i++) {
			const t = (i / sides) * Math.PI * 2 + turn;
			ring.push([cx + Math.sin(t) * rx, cz + Math.cos(t) * rz]);
		}
		for (let i = 0; i < sides; i++) {
			const a = ring[i]!,
				b = ring[i + 1]!;
			raw.push({
				a,
				b,
				u0: (i / sides) * around,
				uScale: around / sides / len(sub(b, a)),
				faceTop: p.y1
			});
		}
	} else if (p.shape === 'chamfer') {
		const cut = p.chamfer ?? 4;
		const { x0, x1, z0, z1 } = p;
		const ring: XZ[] = [
			[x0 + cut, z1],
			[x1 - cut, z1],
			[x1, z1 - cut],
			[x1, z0 + cut],
			[x1 - cut, z0],
			[x0 + cut, z0],
			[x0, z0 + cut],
			[x0, z1 - cut]
		];
		// Each wall quad runs from ring[i + 1] to ring[i].
		for (let i = 7; i >= 0; i--)
			raw.push({ a: ring[(i + 1) % 8]!, b: ring[i]!, u0: 0, uScale: 1, faceTop: p.y1 });
	} else {
		const { x0, x1, z0, z1 } = p;
		const corners: XZ[] = [
			[x0, z0],
			[x1, z0],
			[x1, z1],
			[x0, z1]
		];
		const dropAt = (c: XZ) => {
			if (p.shape !== 'wedge' || !p.slope) return 0;
			const { side, drop } = p.slope;
			const hit =
				(side === 'x0' && c[0] === x0) ||
				(side === 'x1' && c[0] === x1) ||
				(side === 'z0' && c[1] === z0) ||
				(side === 'z1' && c[1] === z1);
			return hit ? drop : 0;
		};
		for (let i = 0; i < 4; i++) {
			const a = corners[i]!;
			raw.push({ a, b: corners[(i + 1) % 4]!, u0: 0, uScale: 1, faceTop: p.y1 - dropAt(a) });
		}
	}
	const mid = centroid(raw.map((r) => r.a));
	return raw.map((r) => {
		const d = sub(r.b, r.a);
		const l = len(d);
		let out: XZ = [d[1] / l, -d[0] / l];
		const m = lerp(r.a, r.b, 0.5);
		if (out[0] * (m[0] - mid[0]) + out[1] * (m[1] - mid[1]) < 0) out = [-out[0], -out[1]];
		return { ...r, out, street: streets(r.a, r.b, out) };
	});
}

/** Does the side a->b, facing `out`, front a street across the sidewalk? */
function streetTest(layout: CityLayout) {
	return (a: XZ, b: XZ, out: XZ): boolean => {
		const alongX = Math.abs(a[1] - b[1]) < 1e-6;
		const alongZ = Math.abs(a[0] - b[0]) < 1e-6;
		if (!alongX && !alongZ) return false;
		for (const s of layout.streets) {
			if (alongX && s.axis === 'x' && Math.abs(out[1]) > 0.5) {
				const kerb = s.at - out[1] * (s.width / 2 + SIDEWALK);
				if (
					Math.abs(kerb - a[1]) < 0.05 &&
					Math.max(a[0], b[0]) > s.from &&
					Math.min(a[0], b[0]) < s.to
				)
					return true;
			}
			if (alongZ && s.axis === 'z' && Math.abs(out[0]) > 0.5) {
				const kerb = s.at - out[0] * (s.width / 2 + SIDEWALK);
				if (
					Math.abs(kerb - a[0]) < 0.05 &&
					Math.max(a[1], b[1]) > s.from &&
					Math.min(a[1], b[1]) < s.to
				)
					return true;
			}
		}
		return false;
	};
}

// ---------------------------------------------------------------- the frame

/**
 * The building's own plan frame: `a` along its longer side, `b` across, the
 * stair core at the origin. The core is 3.4 m along `a` by 5.6 m across; its
 * door faces -b onto a 2.4 m spine every plan keeps clear.
 */
interface Frame {
	readonly axis: 'x' | 'z';
	readonly ca: number;
	readonly cb: number;
	readonly s: 1 | -1;
}

const CORE = { a: 1.7, b0: -1.6, b1: 4 } as const;
const SPINE = { b0: -4, b1: -1.6 } as const;

function toWorld(f: Frame, p: XZ): XZ {
	return f.axis === 'x' ? [f.ca + p[0], f.cb + f.s * p[1]] : [f.cb + f.s * p[1], f.ca + p[0]];
}
function toLocal(f: Frame, p: XZ): XZ {
	return f.axis === 'x' ? [p[0] - f.ca, (p[1] - f.cb) * f.s] : [p[1] - f.ca, (p[0] - f.cb) * f.s];
}
function rectToWorld(f: Frame, a0: number, a1: number, b0: number, b1: number): Rect {
	const p = toWorld(f, [a0, b0]),
		q = toWorld(f, [a1, b1]);
	return {
		x0: Math.min(p[0], q[0]),
		x1: Math.max(p[0], q[0]),
		z0: Math.min(p[1], q[1]),
		z1: Math.max(p[1], q[1])
	};
}

const outlineOf = (facets: readonly Facet[]): XZ[] => facets.map((f) => f.a);

function coreFits(outline: readonly XZ[], f: Frame): boolean {
	const room = inset(outline, SKIN + 0.25);
	if (room.length < 3) return false;
	for (const a of [-CORE.a, CORE.a])
		for (const b of [SPINE.b0, CORE.b1]) if (!insideConvex(room, toWorld(f, [a, b]))) return false;
	return true;
}

// ---------------------------------------------------------------- plans

interface PlanContext {
	readonly frame: Frame;
	readonly rnd: Rnd;
	/** The floor's inside, local frame. */
	readonly room: readonly XZ[];
	readonly y: number;
	readonly ceiling: number;
	readonly walls: Partition[];
	readonly columns: XZ[];
	/** Local points a column must keep clear of (door approaches), with radius. */
	readonly keepClear: readonly { p: XZ; r: number }[];
}

function bounds(poly: readonly XZ[]) {
	const as = poly.map((p) => p[0]),
		bs = poly.map((p) => p[1]);
	return { a0: Math.min(...as), a1: Math.max(...as), b0: Math.min(...bs), b1: Math.max(...bs) };
}

/** True if a local point sits in the core or in front of its door. */
const nearCore = (p: XZ, pad: number) =>
	Math.abs(p[0]) < CORE.a + pad && p[1] > SPINE.b0 - pad && p[1] < CORE.b1 + pad;

/**
 * An inside wall along local a->b (axis-aligned), clipped to the floor and
 * cut where it would cross the stair core, with doorways centred at `doors`
 * (local distance from a).
 */
function addWall(
	ctx: PlanContext,
	kind: Partition['kind'],
	a: XZ,
	b: XZ,
	doors: readonly number[],
	doorWidth: number = INNER_DOOR.width
) {
	const t = clipSegment(ctx.room, a, b);
	if (!t) return;
	const total = len(sub(b, a));
	let pieces: [number, number][] = [[t[0] * total, t[1] * total]];
	// Cut out the core: its own walls stand there.
	const alongA = Math.abs(a[1] - b[1]) < 1e-9;
	const cross = alongA ? a[1] : a[0];
	const [lo, hi] = alongA ? [-CORE.a, CORE.a] : [CORE.b0, CORE.b1];
	const [clo, chi] = alongA ? [CORE.b0, CORE.b1] : [-CORE.a, CORE.a];
	if (cross >= clo - 0.01 && cross <= chi + 0.01) {
		const start = alongA ? a[0] : a[1];
		const dir = alongA ? Math.sign(b[0] - a[0]) : Math.sign(b[1] - a[1]);
		const c0 = Math.min((lo - start) * dir, (hi - start) * dir);
		const c1 = Math.max((lo - start) * dir, (hi - start) * dir);
		pieces = pieces.flatMap(([p, q]) => {
			const out: [number, number][] = [];
			if (Math.min(q, c0) - p > 0.3) out.push([p, Math.min(q, c0)]);
			if (q - Math.max(p, c1) > 0.3) out.push([Math.max(p, c1), q]);
			return out;
		});
	}
	for (const [p, q] of pieces) {
		if (q - p < 0.3) continue;
		const gaps: Gap[] = [];
		for (const d of doors) {
			const from = d - doorWidth / 2 - p,
				to = d + doorWidth / 2 - p;
			if (from >= 0.15 && to <= q - p - 0.15)
				gaps.push({ from, to, top: Math.min(ctx.y + INNER_DOOR.height, ctx.ceiling - 0.2) });
		}
		ctx.walls.push({
			kind,
			a: toWorld(ctx.frame, lerp(a, b, p / total)),
			b: toWorld(ctx.frame, lerp(a, b, q / total)),
			y0: ctx.y,
			y1: ctx.ceiling,
			thickness: kind === 'core' ? CORE_WALL : PARTITION,
			gaps
		});
	}
}

function columnGrid(ctx: PlanContext, spacing: number, avoid: (p: XZ) => boolean = () => false) {
	const { a0, a1, b0, b1 } = bounds(ctx.room);
	const edge = inset(ctx.room, 1.4);
	if (edge.length < 3) return;
	const offB = (spacing / 2) % spacing;
	for (let i = Math.floor(a0 / spacing); i * spacing <= a1; i++)
		for (let j = Math.floor((b0 - offB) / spacing); j * spacing + offB <= b1; j++) {
			const p: XZ = [i * spacing, j * spacing + offB];
			if (!insideConvex(edge, p) || nearCore(p, 1.2) || avoid(p)) continue;
			if (ctx.keepClear.some((k) => len(sub(k.p, p)) < k.r)) continue;
			ctx.columns.push(toWorld(ctx.frame, p));
		}
}

/** Rooms along one band, each opening onto the spine wall at `wallB` through its own door. */
function roomBand(ctx: PlanContext, side: -1 | 1, wallB: number, far: number) {
	const { a0, a1 } = bounds(ctx.room);
	const cuts: number[] = [];
	let a = a0 + range(ctx.rnd, 3.5, 6);
	while (a < a1 - 3) {
		// The near band's rooms keep clear of the core: one room wraps it.
		if (!(side === 1 && Math.abs(a) < CORE.a + 2.6)) cuts.push(a);
		a += range(ctx.rnd, 4, 6.5);
	}
	const edges = [a0, ...cuts, a1];
	const doors: number[] = [];
	for (let i = 0; i + 1 < edges.length; i++) {
		const l = edges[i]!,
			r = edges[i + 1]!;
		if (r - l < 2) continue;
		let d = (l + r) / 2;
		// Not into the back of the core.
		if (side === 1 && Math.abs(d) < CORE.a + 0.8)
			d = l < -CORE.a - 1.4 ? (l + -CORE.a) / 2 : (CORE.a + r) / 2;
		doors.push(d - a0);
	}
	addWall(ctx, 'spine', [a0, wallB], [a1, wallB], doors);
	for (const c of cuts) addWall(ctx, 'partition', [c, wallB], [c, far], []);
}

function planOpen(ctx: PlanContext) {
	columnGrid(ctx, pick(ctx.rnd, [6, 7.2, 8.4]));
}

function planCorridor(ctx: PlanContext) {
	const { b0, b1 } = bounds(ctx.room);
	roomBand(ctx, -1, SPINE.b0, b0 - 1);
	roomBand(ctx, 1, SPINE.b1, b1 + 1);
}

function planOffices(ctx: PlanContext) {
	const { b0 } = bounds(ctx.room);
	roomBand(ctx, -1, SPINE.b0, b0 - 1);
	columnGrid(ctx, 7.2, (p) => p[1] < SPINE.b0 + 0.8);
}

function planHall(ctx: PlanContext) {
	const { a0, a1, b0, b1 } = bounds(ctx.room);
	const left = a0 + (a1 - a0) * range(ctx.rnd, 0.25, 0.4);
	const at = Math.abs(left) < CORE.a + 3 ? a1 - (a1 - a0) * 0.3 : left;
	if (Math.abs(at) > CORE.a + 3) {
		const w = b1 - b0;
		addWall(ctx, 'partition', [at, b0 - 1], [at, b1 + 1], [w * 0.25 + 1, w * 0.75 + 1], 2.4);
	}
	columnGrid(ctx, 9, (p) => Math.abs(p[0] - at) < 1.2);
}

const UPPER: readonly Plan[] = ['open', 'corridor', 'corridor', 'offices', 'offices', 'hall'];

/** Rooms either side of the spine need this much depth past it. */
function fitsBands(room: readonly XZ[]): boolean {
	const { b0, b1 } = bounds(room);
	return b0 < SPINE.b0 - 3 && b1 > CORE.b1 - 1;
}

// ---------------------------------------------------------------- ground floor

interface DoorPlan {
	readonly facet: number;
	readonly span: Span;
	readonly shop: boolean;
}

/** Facade metres along a facet to a world point on the facade plane. */
const along = (f: Facet, m: number): XZ => lerp(f.a, f.b, m / len(sub(f.b, f.a)));

function doorSpanInBay(k: number): Span {
	const mid = k * SHOP_BAY + SHOP_BAY / 2;
	return {
		u0: mid - STREET_DOOR.width / 2,
		u1: mid + STREET_DOOR.width / 2,
		y0: GROUND,
		y1: GROUND + STREET_DOOR.height
	};
}

/** Is the inside of the doorway (3 m deep) clear of the core? */
function approachClear(frame: Frame, f: Facet, span: Span): boolean {
	for (const m of [span.u0, (span.u0 + span.u1) / 2, span.u1])
		for (const d of [0.5, 1.5, 3]) {
			const p = along(f, m);
			const q: XZ = [p[0] - f.out[0] * d, p[1] - f.out[1] * d];
			if (nearCore(toLocal(frame, q), 0.6)) return false;
		}
	return true;
}

/**
 * The ground floor: shop units along the front when the building has
 * shopfronts and room for them, else an open lobby; a street door on every
 * side that faces a street.
 */
function groundFloor(
	rnd: Rnd,
	frame: Frame,
	part: Part,
	facets: readonly Facet[],
	ctx: PlanContext
): { plan: Plan; doors: DoorPlan[] } {
	const doors: DoorPlan[] = [];
	let plan: Plan = 'lobby';
	const fronts = facets
		.map((f, i) => ({ f, i, l: len(sub(f.b, f.a)) }))
		.filter((x) => x.f.street && (Math.abs(x.f.out[0]) > 0.999 || Math.abs(x.f.out[1]) > 0.999))
		.sort((p, q) => q.l - p.l);
	if (part.shops && fronts.length) {
		const { f, i, l } = fronts[0]!;
		const depth = range(rnd, 6, 8);
		const inward = (m: number, d: number): XZ => {
			const p = along(f, m);
			return [p[0] - f.out[0] * d, p[1] - f.out[1] * d];
		};
		// Bays clear of the core all the way back.
		const ok: number[] = [];
		for (let k = 0; (k + 1) * SHOP_BAY <= l; k++) {
			let clear = true;
			for (let m = k * SHOP_BAY; m <= (k + 1) * SHOP_BAY + 1e-6; m += 1.5)
				for (let d = 0; d <= depth + 1; d += 1)
					if (nearCore(toLocal(frame, inward(m, d)), 0.8)) clear = false;
			if (clear) ok.push(k);
		}
		// Group runs of bays into units of one to three.
		const units: [number, number][] = [];
		let k = 0;
		while (k < ok.length) {
			const n = 1 + Math.floor(rnd() * 3);
			let end = k;
			while (end + 1 < ok.length && end + 1 - k < n && ok[end + 1] === ok[end]! + 1) end++;
			units.push([ok[k]!, ok[end]!]);
			k = end + 1;
		}
		if (units.length) {
			plan = 'shops';
			const sides = new Set<number>();
			for (const [first, last] of units) {
				sides.add(first);
				sides.add(last + 1);
				const m0 = first * SHOP_BAY,
					m1 = (last + 1) * SHOP_BAY;
				const bay = first + Math.floor((last - first + 1) / 2);
				// The back wall, a door through to the lobby straight across from the street door.
				addWorldWall(ctx, 'unit', inward(m0, depth), inward(m1, depth), [
					(bay + 0.5) * SHOP_BAY - m0
				]);
				doors.push({ facet: i, span: doorSpanInBay(bay), shop: true });
			}
			for (const s of sides)
				addWorldWall(ctx, 'unit', inward(s * SHOP_BAY, SKIN), inward(s * SHOP_BAY, depth), []);
		}
	}
	// The lobby's own entrance on every street side the units leave free.
	for (const { f, i, l } of fronts) {
		if (doors.some((d) => d.facet === i)) continue;
		const candidates: Span[] = [];
		if (part.shops) {
			const bays = Math.floor(l / SHOP_BAY);
			const mid = Math.floor(bays / 2);
			for (let o = 0; o < bays; o++) {
				const k = mid + (o % 2 ? -1 : 1) * Math.ceil(o / 2);
				if (k >= 0 && k < bays) candidates.push(doorSpanInBay(k));
			}
		} else {
			for (const t of [0.5, 0.3, 0.7, 0.2, 0.8]) {
				const m = l * t;
				if (m - STREET_DOOR.width / 2 < 1.5 || m + STREET_DOOR.width / 2 > l - 1.5) continue;
				candidates.push({
					u0: m - STREET_DOOR.width / 2,
					u1: m + STREET_DOOR.width / 2,
					y0: GROUND,
					y1: GROUND + STREET_DOOR.height
				});
			}
		}
		// A short flat (a corner lobby's 5.35 m) cannot keep 1.5 m of wall either side of the
		// door: then the door stands centred, with whatever wall the side has left.
		if (!part.shops && !candidates.length && l >= STREET_DOOR.width + 2) {
			candidates.push({
				u0: l / 2 - STREET_DOOR.width / 2,
				u1: l / 2 + STREET_DOOR.width / 2,
				y0: GROUND,
				y1: GROUND + STREET_DOOR.height
			});
		}
		const span = candidates.find((c) => approachClear(frame, f, c));
		if (span) doors.push({ facet: i, span, shop: false });
	}
	// Street doors on the diagonals and round walls are left for later: every lot fronts a straight street.
	return { plan, doors };
}

/** An inside wall given in world points (the shop units, laid off the facade). */
function addWorldWall(
	ctx: PlanContext,
	kind: Partition['kind'],
	a: XZ,
	b: XZ,
	doors: readonly number[]
) {
	const la = toLocal(ctx.frame, a),
		lb = toLocal(ctx.frame, b);
	const t = clipSegment(ctx.room, la, lb);
	if (!t) return;
	const total = len(sub(lb, la));
	const p = t[0] * total,
		q = t[1] * total;
	if (q - p < 0.3) return;
	const gaps: Gap[] = [];
	for (const d of doors) {
		const from = d - INNER_DOOR.width / 2 - p,
			to = d + INNER_DOOR.width / 2 - p;
		if (from >= 0.15 && to <= q - p - 0.15) gaps.push({ from, to, top: ctx.y + INNER_DOOR.height });
	}
	ctx.walls.push({
		kind,
		a: toWorld(ctx.frame, lerp(la, lb, t[0])),
		b: toWorld(ctx.frame, lerp(la, lb, t[1])),
		y0: ctx.y,
		y1: ctx.ceiling,
		thickness: PARTITION,
		gaps
	});
}

// ---------------------------------------------------------------- walls with holes

/**
 * A facet's holes on one floor: the facade's panes (facade.ts) and, on the
 * ground floor, its street doors. A door inside a shopfront pane takes the
 * pane's middle; the rest stays glass.
 */
function perimeterWall(
	f: Facet,
	part: Part,
	y0: number,
	y1: number,
	doors: readonly Span[]
): PerimeterWall {
	const l = len(sub(f.b, f.a));
	const toM = (u: number) => (u - f.u0) / f.uScale;
	const panes = windowRects(part.facade, part.shops, f.u0, f.u0 + l * f.uScale, y0, y1, f.faceTop)
		.map((r) => ({ u0: toM(r.u0), u1: toM(r.u1), y0: r.y0, y1: r.y1 }))
		.filter((r) => r.u1 - r.u0 > 0.05 && r.y1 - r.y0 > 0.05);
	const holes: Span[] = [];
	const glass: Span[] = [];
	const overlaps = (p: Span, d: Span) => p.u0 < d.u1 && d.u0 < p.u1 && p.y0 < d.y1 && d.y0 < p.y1;
	for (const p of panes) {
		const door = doors.find((d) => overlaps(p, d));
		if (!door) {
			holes.push(p);
			glass.push(p);
			continue;
		}
		// The pane and the door together make one hole, as tall as either.
		const hole = {
			u0: Math.min(p.u0, door.u0),
			u1: Math.max(p.u1, door.u1),
			y0: Math.min(p.y0, door.y0),
			y1: Math.max(p.y1, door.y1)
		};
		holes.push(hole);
		if (door.u0 > hole.u0) glass.push({ ...hole, u1: door.u0 });
		if (hole.u1 > door.u1) glass.push({ ...hole, u0: door.u1 });
		if (hole.y1 > door.y1) glass.push({ u0: door.u0, u1: door.u1, y0: door.y1, y1: hole.y1 });
	}
	for (const d of doors) if (!panes.some((p) => overlaps(p, d))) holes.push(d);
	return { ...f, y0, y1, holes, glass, doors: [...doors] };
}

// ---------------------------------------------------------------- stairs

const TREAD = 0.28;
const RISERS = 10;
const LANDING_NEAR = 1.4;
const INNER = { a: CORE.a - CORE_WALL, b0: CORE.b0 + CORE_WALL, b1: CORE.b1 - CORE_WALL };

function stairOf(frame: Frame, levels: readonly number[]): Stair {
	const run = TREAD * (RISERS - 1);
	const foot = INNER.b0 + LANDING_NEAR;
	const flightW = INNER.a - 0.1;
	const flights: Flight[] = [];
	const landings: Landing[] = [];
	const boxes: Box[] = [];
	const midA = (INNER.a + 0.1) / 2;
	for (let k = 0; k + 1 < levels.length; k++) {
		const y0 = levels[k]!,
			y1 = levels[k + 1]!;
		const half = (y0 + y1) / 2;
		// Up the -a side, away from the door; back down the +a side.
		const legs: [number, number, number, number, number][] = [
			[-midA, foot, foot + run, y0, half],
			[midA, foot + run, foot, half, y1]
		];
		for (const [a, b0, b1, ya, yb] of legs) {
			flights.push({
				from: toWorld(frame, [a, b0]),
				to: toWorld(frame, [a, b1]),
				width: flightW,
				y0: ya,
				y1: yb,
				steps: RISERS
			});
			const r = (yb - ya) / RISERS;
			const dir = Math.sign(b1 - b0);
			for (let i = 0; i < RISERS - 1; i++) {
				const s0 = b0 + dir * i * TREAD,
					s1 = b0 + dir * (i + 1) * TREAD;
				boxes.push(
					rectBox(
						rectToWorld(
							frame,
							a - flightW / 2,
							a + flightW / 2,
							Math.min(s0, s1),
							Math.max(s0, s1)
						),
						ya - 0.2,
						ya + (i + 1) * r
					)
				);
			}
		}
		const landing = rectToWorld(frame, -INNER.a, INNER.a, foot + run, INNER.b1);
		landings.push({ ...landing, y: half });
		boxes.push(rectBox(landing, half - SLAB, half));
		// Every storey lands inside the core's door, a slab as deep as the floor's: its
		// edge closes the stair hole's open side, and the flights' soffits run into it (#311).
		const near = rectToWorld(frame, -INNER.a, INNER.a, INNER.b0, foot);
		landings.push({ ...near, y: y1 });
		boxes.push(rectBox(near, y1 - SLAB, y1));
	}
	return {
		core: rectToWorld(frame, -CORE.a, CORE.a, CORE.b0, CORE.b1),
		door: toWorld(frame, [0, CORE.b0 - 0.8]),
		levels,
		flights,
		landings,
		boxes
	};
}

/**
 * The core's walls on one floor, the door at the bottom onto the spine, and
 * the wall between the flights. Front and back run the core's full width and
 * the sides stand between them, so each corner is filled once (#311). They
 * rise from the floor to `top`, the floor above's top where there is one: the
 * stair hole takes the slab away inside the core, and a wall that stopped at
 * the ceiling would leave a band open onto the rooms at every storey.
 */
function coreWalls(frame: Frame, y0: number, top: number): Partition[] {
	const w = (a: XZ, b: XZ, gaps: Gap[] = []): Partition => ({
		kind: 'core',
		a: toWorld(frame, a),
		b: toWorld(frame, b),
		y0,
		y1: top,
		thickness: CORE_WALL,
		gaps
	});
	const t = CORE_WALL / 2;
	const door = 1.2;
	return [
		w(
			[-CORE.a, CORE.b0 + t],
			[CORE.a, CORE.b0 + t],
			[{ from: CORE.a - door / 2, to: CORE.a + door / 2, top: y0 + INNER_DOOR.height }]
		),
		w([-CORE.a, CORE.b1 - t], [CORE.a, CORE.b1 - t]),
		w([-CORE.a + t, INNER.b0], [-CORE.a + t, INNER.b1]),
		w([CORE.a - t, INNER.b0], [CORE.a - t, INNER.b1]),
		// Between the flights, up the well: the stair's own spine.
		w([0, INNER.b0 + LANDING_NEAR], [0, INNER.b0 + LANDING_NEAR + TREAD * (RISERS - 1)])
	];
}

/**
 * Where two inside walls meet, make them meet once (#311). Every plan lays
 * its walls centre line to centre line, so a wall running into another
 * poked half its thickness into it, and two walls ending at one corner
 * overlapped inside it and left a notch outside. Here a wall that ends on
 * another's side stops at its face (a T), and at a corner (an L) one wall
 * runs on to the other's outer face while the other stops at its inner one.
 * Walls run along x or z; a slanted one is left as it is.
 */
export function joinWalls(walls: readonly Partition[]): Partition[] {
	const eps = 1e-6;
	interface Run {
		/** 0: along x, 1: along z. */
		axis: 0 | 1;
		/** The other coordinate: the centre line. */
		at: number;
		lo: number;
		hi: number;
		t: number;
	}
	const runs: (Run | null)[] = walls.map((w) => {
		const axis: 0 | 1 | null =
			Math.abs(w.a[1] - w.b[1]) < eps ? 0 : Math.abs(w.a[0] - w.b[0]) < eps ? 1 : null;
		if (axis === null) return null;
		return {
			axis,
			at: w.a[axis === 0 ? 1 : 0],
			lo: Math.min(w.a[axis], w.b[axis]),
			hi: Math.max(w.a[axis], w.b[axis]),
			t: w.thickness / 2
		};
	});
	/** Does `w`'s end at `end` (its coordinate along w) stand on `v`'s centre band and within its run? */
	const endsOn = (w: Run, end: number, v: Run) =>
		Math.abs(end - v.at) <= v.t + eps && w.at >= v.lo - eps && w.at <= v.hi + eps;
	/** Does another wall carry wall `i`'s line on from its end at `end`? */
	const continues = (i: number, end: number) => {
		const w = runs[i]!;
		return runs.some(
			(r, k) =>
				r &&
				k !== i &&
				r.axis === w.axis &&
				Math.abs(r.at - w.at) < eps &&
				(Math.abs(r.lo - end) < eps || Math.abs(r.hi - end) < eps)
		);
	};
	// New end positions, along each wall's own axis, by wall: [lo, hi].
	const ends = runs.map((r) => (r ? [r.lo, r.hi] : null));
	const set = (i: number, which: 0 | 1, value: number) => {
		const e = ends[i]!;
		e[which] = value;
	};
	for (let i = 0; i < runs.length; i++)
		for (let j = 0; j < runs.length; j++) {
			const w = runs[i],
				v = runs[j];
			if (!w || !v || i === j || w.axis === v.axis) continue;
			if (walls[i]!.y1 <= walls[j]!.y0 || walls[j]!.y1 <= walls[i]!.y0) continue;
			for (const which of [0, 1] as const) {
				const end = which ? w.hi : w.lo;
				if (!endsOn(w, end, v)) continue;
				// Which way w runs from this end: into the wall's own length.
				const inward = which ? -1 : 1;
				const vEnd =
					Math.abs(v.lo - w.at) <= w.t + eps ? 0 : Math.abs(v.hi - w.at) <= w.t + eps ? 1 : -1;
				if (vEnd >= 0 && endsOn(v, vEnd ? v.hi : v.lo, w)) {
					// An L. If either wall goes on past the corner in a wall of its own
					// line, the other is a T into it; else the wall listed first runs
					// to the outer face and the other stops at its inner one.
					const wOn = continues(i, end),
						vOn = continues(j, vEnd ? v.hi : v.lo);
					if (wOn && !vOn) continue;
					if (vOn || i > j) set(i, which, v.at + inward * v.t);
					else set(i, which, v.at - inward * v.t);
				} else set(i, which, v.at + inward * v.t);
			}
		}
	return walls.map((w, i) => {
		const r = runs[i],
			e = ends[i];
		if (!r || !e) return w;
		const axis = r.axis;
		const aIsLo = w.a[axis] <= w.b[axis];
		const [na, nb] = aIsLo ? [e[0]!, e[1]!] : [e[1]!, e[0]!];
		const shift = Math.abs(na - w.a[axis]);
		const moved = aIsLo ? na - w.a[axis] : w.a[axis] - na;
		const l = Math.abs(nb - na);
		const point = (m: number): XZ => (axis === 0 ? [m, r.at] : [r.at, m]);
		if (shift < eps && Math.abs(nb - w.b[axis]) < eps) return w;
		return {
			...w,
			a: point(na),
			b: point(nb),
			gaps: w.gaps
				.map((g) => ({ ...g, from: g.from - moved, to: g.to - moved }))
				.filter((g) => g.from >= 0 && g.to <= l)
		};
	});
}

/** The hole a floor leaves inside the core: the flights, and the landing at the door the stair brings. */
function stairHole(frame: Frame): Rect {
	return rectToWorld(frame, -INNER.a, INNER.a, INNER.b0, INNER.b1);
}

// ---------------------------------------------------------------- collision

function wallBoxesWithGaps(
	a: XZ,
	b: XZ,
	thick: number,
	y0: number,
	y1: number,
	gaps: readonly { from: number; to: number; top: number }[],
	shift: XZ = [0, 0]
): Box[] {
	const l = len(sub(b, a));
	const at = (m: number): XZ => {
		const p = lerp(a, b, m / l);
		return [p[0] + shift[0], p[1] + shift[1]];
	};
	const out: Box[] = [];
	let m = 0;
	for (const g of [...gaps].sort((p, q) => p.from - q.from)) {
		if (g.from - m > 0.01) out.push(wallBox(at(m), at(g.from), thick, y0, y1));
		if (y1 - g.top > 0.01) out.push(wallBox(at(g.from), at(g.to), thick, g.top, y1));
		m = g.to;
	}
	if (l - m > 0.01) out.push(wallBox(at(m), at(l), thick, y0, y1));
	return out;
}

function floorBoxes(floor: Omit<Floor, 'boxes'>, roof: boolean): Box[] {
	const out: Box[] = [];
	const surface = inset(floor.outline, 0.02);
	const bottom = floor.level === 0 ? 0 : floor.y - SLAB;
	for (const piece of minusRect(surface, floor.floorHole))
		out.push(...slabBoxes(piece, bottom, floor.y));
	if (roof)
		for (const piece of minusRect(surface, floor.ceilingHole))
			out.push(...slabBoxes(piece, floor.ceiling, floor.ceiling + SLAB));
	for (const w of floor.perimeter) {
		// Between the inside face and the facade, solid but for the doors.
		const half = SKIN / 2;
		out.push(
			...wallBoxesWithGaps(
				w.a,
				w.b,
				SKIN,
				w.y0,
				w.y1,
				w.doors.map((d) => ({ from: d.u0, to: d.u1, top: d.y1 })),
				[-w.out[0] * half, -w.out[1] * half]
			)
		);
	}
	for (const w of floor.walls)
		out.push(...wallBoxesWithGaps(w.a, w.b, w.thickness, w.y0, w.y1, w.gaps));
	for (const [x, z] of floor.columns)
		out.push(
			rectBox({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 }, floor.y, floor.ceiling)
		);
	return out;
}

// ---------------------------------------------------------------- lights

function lightsFor(frame: Frame, room: readonly XZ[], walls: readonly Partition[]): Rect[] {
	const { a0, a1, b0, b1 } = bounds(room);
	const edge = inset(room, 0.9);
	if (edge.length < 3) return [];
	const out: Rect[] = [];
	const step = 4.8;
	const onWall = (p: XZ) =>
		walls.some((w) => {
			const la = toLocal(frame, w.a),
				lb = toLocal(frame, w.b);
			const d = sub(lb, la);
			const l2 = d[0] * d[0] + d[1] * d[1];
			const t = Math.max(0, Math.min(1, ((p[0] - la[0]) * d[0] + (p[1] - la[1]) * d[1]) / l2));
			return len(sub(p, lerp(la, lb, t))) < 0.9;
		});
	for (let a = Math.ceil(a0 / step) * step - step / 2; a < a1; a += step)
		for (let b = Math.ceil(b0 / step) * step - step / 2; b < b1; b += step) {
			const p: XZ = [a, b];
			if (!insideConvex(edge, p) || nearCore(p, 0.4) || onWall(p)) continue;
			out.push(rectToWorld(frame, a - 0.7, a + 0.7, b - 0.3, b + 0.3));
		}
	return out;
}

// ---------------------------------------------------------------- the building

/** A building's interior stream: the city's seed and the building, never the city's own stream. */
export function interiorSeed(citySeed: number, id: number): number {
	let h = (citySeed ^ 0x5bd1e995) >>> 0;
	h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
	h = (h + Math.imul(id + 1, 0x9e3779b1)) >>> 0;
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
	return (h ^ (h >>> 16)) >>> 0;
}

/** Which parts hold floors: a block's crown is its plant room, sealed. */
function occupiedParts(b: Building): number[] {
	return b.parts.map((_, i) => i).filter((i) => !(b.archetype === 'block' && i > 0));
}

function partTop(p: Part): number {
	return p.shape === 'wedge' && p.slope ? p.y1 - p.slope.drop : p.y1;
}

export function interiorFor(layout: CityLayout, id: number): Interior {
	const b = layout.buildings[id];
	if (!b)
		throw new RangeError(`No building ${id} in the city (0 to ${layout.buildings.length - 1})`);
	// On a terrace (#297): laid out on its own ground, as on the street, then
	// raised onto the terrace, so its street doors open at the terrace's level
	// and its windows stay where the facade (measured from that ground) paints them.
	const base = b.parts[0]!.y0;
	if (!base) return interiorOf(layout, b, id);
	const lowered: Building = {
		...b,
		parts: b.parts.map((p) => ({ ...p, y0: p.y0 - base, y1: p.y1 - base }))
	};
	return raised(interiorOf(layout, lowered, id), base);
}

function raised(inside: Interior, dy: number): Interior {
	const boxUp = (b: Box): Box => ({ ...b, center: { ...b.center, y: b.center.y + dy } });
	const spanUp = (s: Span): Span => ({ ...s, y0: s.y0 + dy, y1: s.y1 + dy });
	return {
		...inside,
		floors: inside.floors.map((f) => ({
			...f,
			y: f.y + dy,
			ceiling: f.ceiling + dy,
			perimeter: f.perimeter.map((w) => ({
				...w,
				faceTop: w.faceTop + dy,
				y0: w.y0 + dy,
				y1: w.y1 + dy,
				holes: w.holes.map(spanUp),
				glass: w.glass.map(spanUp),
				doors: w.doors.map(spanUp)
			})),
			walls: f.walls.map((w) => ({
				...w,
				y0: w.y0 + dy,
				y1: w.y1 + dy,
				gaps: w.gaps.map((g) => ({ ...g, top: g.top + dy }))
			})),
			boxes: f.boxes.map(boxUp)
		})),
		stair: {
			...inside.stair,
			levels: inside.stair.levels.map((y) => y + dy),
			flights: inside.stair.flights.map((f) => ({ ...f, y0: f.y0 + dy, y1: f.y1 + dy })),
			landings: inside.stair.landings.map((l) => ({ ...l, y: l.y + dy })),
			boxes: inside.stair.boxes.map(boxUp)
		},
		doors: inside.doors.map((d) => ({ ...d, y0: d.y0 + dy, y1: d.y1 + dy }))
	};
}

function interiorOf(layout: CityLayout, b: Building, id: number): Interior {
	const seed = interiorSeed(layout.seed, id);
	const rnd = seeded(seed);
	const streets = streetTest(layout);
	const facetsByPart = b.parts.map((p) => facetsOf(p, streets));

	// The frame: the ground part's long side; the core centred on the highest part it fits.
	const ground = b.parts[0]!;
	const axis: 'x' | 'z' = ground.x1 - ground.x0 >= ground.z1 - ground.z0 ? 'x' : 'z';
	const firstSide: 1 | -1 = rnd() < 0.5 ? 1 : -1;
	let parts = occupiedParts(b);
	let frame: Frame | null = null;
	while (parts.length) {
		const top = b.parts[parts.at(-1)!]!;
		const ca = axis === 'x' ? (top.x0 + top.x1) / 2 : (top.z0 + top.z1) / 2;
		const cb = axis === 'x' ? (top.z0 + top.z1) / 2 : (top.x0 + top.x1) / 2;
		for (const s of [firstSide, -firstSide as 1 | -1]) {
			const f = { axis, ca, cb, s };
			if (parts.every((i) => coreFits(outlineOf(facetsByPart[i]!), f))) {
				frame = f;
				break;
			}
		}
		if (frame) break;
		// Too slender for a stair: sealed (a plant room, a lift-only crown).
		parts = parts.slice(0, -1);
	}
	if (!frame) {
		// Never in a laid-out city (the tests hold it); a last resort for a hand-made one.
		frame = {
			axis,
			ca: axis === 'x' ? (ground.x0 + ground.x1) / 2 : (ground.z0 + ground.z1) / 2,
			cb: axis === 'x' ? (ground.z0 + ground.z1) / 2 : (ground.x0 + ground.x1) / 2,
			s: 1
		};
		parts = [0];
	}

	// Storeys.
	interface Slot {
		level: number;
		part: number;
		y: number;
		ceiling: number;
	}
	const slots: Slot[] = [];
	for (const pi of parts) {
		const p = b.parts[pi]!;
		const k0 = Math.round(p.y0 / STOREY);
		const k1 = Math.floor(partTop(p) / STOREY + 1e-9);
		for (let k = k0; k < k1; k++)
			slots.push({
				level: k,
				part: pi,
				y: k === 0 ? GROUND : k * STOREY + LIFT,
				ceiling: (k + 1) * STOREY + LIFT - SLAB
			});
	}
	const levels = slots.map((s) => s.y);

	// Plans, ground first: its street doors shape what fits behind them.
	const plans: Plan[] = [];
	let doors: { facet: number; span: Span; shop: boolean }[] = [];
	const built: Omit<Floor, 'boxes'>[] = [];
	// A double-height lobby now and then: the first storey's floor left out.
	const doubleLobby = slots.length >= 5 && rnd() < 0.35;
	const skipped = doubleLobby ? slots.splice(1, 1)[0]! : null;
	let run: Plan | null = null;
	let lastPart = -1;
	for (let i = 0; i < slots.length; i++) {
		const slot = slots[i]!;
		const facets = facetsByPart[slot.part]!;
		const outline = outlineOf(facets);
		const room = inset(outline, SKIN).map((p) => toLocal(frame, p));
		const walls: Partition[] = [];
		const columns: XZ[] = [];
		const keepClear: { p: XZ; r: number }[] = [];
		let ceiling = slot.ceiling;
		if (i === 0 && skipped) ceiling = skipped.ceiling;
		const ctx: PlanContext = { frame, rnd, room, y: slot.y, ceiling, walls, columns, keepClear };
		let plan: Plan;
		if (i === 0) {
			const g = groundFloor(rnd, frame, b.parts[slot.part]!, facets, ctx);
			doors = g.doors;
			plan = g.plan;
			for (const d of doors) {
				const f = facets[d.facet]!;
				const p = along(f, (d.span.u0 + d.span.u1) / 2);
				keepClear.push({ p: toLocal(frame, p), r: 4 });
			}
			if (plan === 'lobby' || plan === 'shops')
				columnGrid(ctx, plan === 'lobby' ? 8.4 : 9, (p) => walls.some((w) => near(w, frame, p)));
		} else {
			if (slot.part !== lastPart || run === null || rnd() < 0.45) run = pick(rnd, UPPER);
			plan = run;
			if ((plan === 'corridor' || plan === 'offices') && !fitsBands(room)) plan = 'open';
			if (plan === 'open') planOpen(ctx);
			else if (plan === 'corridor') planCorridor(ctx);
			else if (plan === 'offices') planOffices(ctx);
			else planHall(ctx);
		}
		lastPart = slot.part;
		// The core rises to the next floor's top, through the slab the stair hole leaves open.
		walls.push(...coreWalls(frame, slot.y, slots[i + 1]?.y ?? ceiling));
		plans.push(plan);
		const doorSpans = i === 0 ? doors : [];
		const perimeter = facets.map((f, fi) =>
			perimeterWall(
				f,
				b.parts[slot.part]!,
				slot.y,
				ceiling,
				doorSpans.filter((d) => d.facet === fi).map((d) => d.span)
			)
		);
		built.push({
			level: slot.level,
			part: slot.part,
			y: slot.y,
			ceiling,
			plan,
			outline,
			floorHole: i > 0 ? stairHole(frame) : null,
			ceilingHole: null,
			perimeter,
			walls: joinWalls(walls),
			columns,
			lights: lightsFor(frame, room, walls)
		});
	}
	// Every floor but the top has the stair going on up through its ceiling.
	const floorsNoBoxes = built.map((f, k) => ({
		...f,
		ceilingHole: k < built.length - 1 ? stairHole(frame) : null
	}));
	const floors: Floor[] = floorsNoBoxes.map((f, k) => {
		const next = floorsNoBoxes[k + 1];
		const roof = !next || next.part !== f.part;
		return { ...f, boxes: floorBoxes(f, roof) };
	});
	const stair = stairOf(frame, levels);

	const groundFacets = facetsByPart[floors[0]!.part]!;
	const streetDoors: StreetDoor[] = doors.map((d) => {
		const f = groundFacets[d.facet]!;
		return {
			a: along(f, d.span.u0),
			b: along(f, d.span.u1),
			out: f.out,
			y0: d.span.y0,
			y1: d.span.y1,
			shop: d.shop,
			street: f.street
		};
	});
	return { id, seed, floors, stair, doors: streetDoors };
}

/** Is the local point within a metre of a wall? */
function near(w: Partition, frame: Frame, p: XZ): boolean {
	const la = toLocal(frame, w.a),
		lb = toLocal(frame, w.b);
	const d = sub(lb, la);
	const l2 = d[0] * d[0] + d[1] * d[1];
	if (l2 < 1e-9) return false;
	const t = Math.max(0, Math.min(1, ((p[0] - la[0]) * d[0] + (p[1] - la[1]) * d[1]) / l2));
	return len(sub(p, lerp(la, lb, t))) < 1.2;
}

/**
 * The lazy door to every interior: nothing is built until a building is
 * asked for, and each is built once. What a later on-foot or Battloid
 * system (#222, #191) holds on to.
 */
export interface Interiors {
	interiorFor(id: number): Interior;
	/** How many have been built so far, rebuilds included. */
	readonly built: number;
	/** How many are held now: at most the cache's size. */
	readonly size: number;
}

/**
 * A walker passes many doors: keep the last few insides, least recently used
 * out first. Rebuilding one is a few milliseconds and the same every time.
 */
export function createInteriors(layout: CityLayout, keep = 8): Interiors {
	const cache = new Map<number, Interior>();
	let built = 0;
	return {
		interiorFor(id) {
			let inside = cache.get(id);
			if (inside) {
				cache.delete(id);
			} else {
				inside = interiorFor(layout, id);
				built++;
			}
			cache.set(id, inside);
			while (cache.size > keep) cache.delete(cache.keys().next().value!);
			return inside;
		},
		get built() {
			return built;
		},
		get size() {
			return cache.size;
		}
	};
}

/** The building whose lot holds (x, z), or -1. */
export function buildingAt(layout: CityLayout, x: number, z: number): number {
	return layout.buildings.findIndex(
		(b) => x >= b.lot.x0 && x <= b.lot.x1 && z >= b.lot.z0 && z <= b.lot.z1
	);
}

export type InteriorAim = 'door' | 'core' | 'stair' | 'street';

export interface InteriorView {
	readonly building: number;
	readonly floor: number;
	/** Where the camera starts: inside a street door, outside the core's door, or in the stairwell. */
	readonly aim: InteriorAim;
}

/**
 * The debug look inside (#217): `?interior=<building>` (with `&floor=<n>` and
 * `&aim=door|core|stair|street`) stands a free camera in that building; `?at=inside`
 * picks a tall shop building on the boulevard near the street spawn.
 */
export function pickInteriorView(search: string, layout: CityLayout): InteriorView | null {
	const params = new URLSearchParams(search);
	const floorRaw = Number(params.get('floor') ?? '0');
	const floor = Number.isInteger(floorRaw) && floorRaw >= 0 ? floorRaw : 0;
	const aimRaw = params.get('aim')?.trim().toLowerCase();
	const aim: InteriorAim =
		aimRaw === 'door' || aimRaw === 'core' || aimRaw === 'stair' || aimRaw === 'street'
			? aimRaw
			: floor === 0
				? 'door'
				: 'core';
	const raw = params.get('interior')?.trim();
	if (raw) {
		const n = Number(raw);
		return Number.isInteger(n) && n >= 0 && n < layout.buildings.length
			? { building: n, floor, aim }
			: null;
	}
	if (params.get('at')?.trim().toLowerCase() !== 'inside') return null;
	const boulevard = layout.streets.find((s) => s.median > 0)!;
	const kerb = (b: Building) =>
		Math.min(
			Math.abs(b.lot.z0 - (boulevard.at + boulevard.width / 2 + SIDEWALK)),
			Math.abs(b.lot.z1 - (boulevard.at - boulevard.width / 2 - SIDEWALK))
		);
	const startX = CITY.x0 + 260;
	const candidates = layout.buildings
		.map((b, i) => ({ b, i }))
		.filter(
			({ b }) => b.parts[0]!.shops && kerb(b) < 0.05 && Math.max(...b.parts.map((p) => p.y1)) >= 28
		)
		.sort(
			(p, q) =>
				Math.abs((p.b.lot.x0 + p.b.lot.x1) / 2 - startX) -
				Math.abs((q.b.lot.x0 + q.b.lot.x1) / 2 - startX)
		);
	for (const { i } of candidates) {
		const inside = interiorFor(layout, i);
		if (inside.floors.length >= 6 && inside.floors[0]!.plan === 'shops')
			return { building: i, floor, aim };
	}
	return candidates.length ? { building: candidates[0]!.i, floor, aim } : null;
}

export interface Viewpoint {
	readonly eye: { x: number; y: number; z: number };
	readonly target: { x: number; y: number; z: number };
}

/**
 * Where the debug camera starts. `street`: on the sidewalk facing the first
 * street door. `door`: just inside the ground floor's first
 * street door, looking in. `core`: outside the stair core's door, looking
 * down the spine to the far end of the floor. `stair`: on the landing inside the core, looking up the first flight.
 */
export function interiorViewpoint(
	inside: Interior,
	floorIndex: number,
	aim: InteriorAim
): Viewpoint {
	const k = Math.min(floorIndex, inside.floors.length - 1);
	const floor = inside.floors[k]!;
	const eyeY = floor.y + 1.65;
	if (aim === 'street' && inside.doors.length) {
		// Out on the sidewalk, looking back at the first street door.
		const d = inside.doors[0]!;
		const m = lerp(d.a, d.b, 0.5);
		const eye = { x: m[0] + d.out[0] * 9, y: 1.9, z: m[1] + d.out[1] * 9 };
		return { eye, target: { x: m[0], y: 2.4, z: m[1] } };
	}
	if (aim === 'door' && inside.doors.length) {
		const d = inside.doors[0]!;
		const m = lerp(d.a, d.b, 0.5);
		const eye = {
			x: m[0] - d.out[0] * 1.2,
			y: inside.floors[0]!.y + 1.65,
			z: m[1] - d.out[1] * 1.2
		};
		return { eye, target: { x: eye.x - d.out[0] * 10, y: eye.y - 0.4, z: eye.z - d.out[1] * 10 } };
	}
	const c = inside.stair.core;
	const mid: XZ = [(c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2];
	const door = inside.stair.door;
	const dir = sub(door, mid);
	const l = len(dir);
	const out: XZ = [dir[0] / l, dir[1] / l];
	if (aim === 'stair') {
		// On the landing, looking up the first flight.
		const flights = inside.stair.flights;
		const up = flights[Math.min(floor.level, flights.length / 2 - 1) * 2];
		if (up) {
			const d = sub(up.to, up.from);
			const l = len(d);
			// Back against the core's front wall, in line with the first flight.
			const eye = {
				x: up.from[0] - (d[0] / l) * 1.15,
				y: up.y0 + 1.65,
				z: up.from[1] - (d[1] / l) * 1.15
			};
			return { eye, target: { x: up.to[0], y: up.y1 - 0.7, z: up.to[1] } };
		}
	}
	// Down the spine, toward whichever end of the floor is further: the corridor and its doors, or the open floor.
	const reach = (dx: number, dz: number) => {
		const t = clipSegment(floor.outline, door, [door[0] + dx * 200, door[1] + dz * 200]);
		return t ? t[1] * 200 : 0;
	};
	const [dx, dz] =
		reach(-out[1], out[0]) >= reach(out[1], -out[0]) ? [-out[1], out[0]] : [out[1], -out[0]];
	const eye = { x: door[0], y: eyeY, z: door[1] };
	return { eye, target: { x: eye.x + dx * 10, y: eyeY - 0.4, z: eye.z + dz * 10 } };
}
