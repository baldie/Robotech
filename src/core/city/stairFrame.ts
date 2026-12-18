import { seeded } from '../breach/random';
import { CITY, type Building, type Part } from './layout';

/**
 * Where a building's stair core stands, and whether it goes on up to the
 * roof (#409). Split from interior.ts so the roof's dressing (roofs.ts, laid
 * out with the city) can keep its props off the stair's headhouse without
 * building the inside: both read the core's place from here, from the same
 * seeded stream, so the two always agree. Engine-free, and nothing here
 * reads the layout module at load (roofs.ts is part of it).
 */
export type XZ = readonly [number, number];

export interface Rect {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}

export const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
export const lerp = (p: XZ, q: XZ, t: number): XZ => [
	p[0] + (q[0] - p[0]) * t,
	p[1] + (q[1] - p[1]) * t
];
export const len = (p: XZ) => Math.hypot(p[0], p[1]);

export function centroid(poly: readonly XZ[]): XZ {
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
export function halves(poly: readonly XZ[]): Half[] {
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

export function insideConvex(poly: readonly XZ[], p: XZ, margin = 0): boolean {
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
export function inset(poly: readonly XZ[], d: number): XZ[] {
	let out: XZ[] = [...poly];
	for (const h of halves(poly)) {
		out = clipPoly(out, h.n, h.c + d);
		if (out.length < 3) return [];
	}
	return out;
}

/** The parameter range of a->b inside the convex polygon, or null. */
export function clipSegment(poly: readonly XZ[], a: XZ, b: XZ): [number, number] | null {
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

/** A convex polygon less several axis-aligned rectangles, each cut from what the last left. */
export function minusRects(poly: readonly XZ[], holes: readonly (Rect | null)[]): XZ[][] {
	let pieces: XZ[][] = [[...poly]];
	for (const h of holes) if (h) pieces = pieces.flatMap((p) => minusRect(p, h));
	return pieces;
}

export function area(poly: readonly XZ[]): number {
	let s = 0;
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i]!,
			b = poly[(i + 1) % poly.length]!;
		s += a[0] * b[1] - b[0] * a[1];
	}
	return Math.abs(s) / 2;
}

// ---------------------------------------------------------------- outline

/** One side of the building's outline, in the facade's own order: its windows count from `a`. */
export interface Facet {
	readonly a: XZ;
	readonly b: XZ;
	/** Unit normal out of the building. */
	readonly out: XZ;
	/** The facade's own u at `a`, and its u per metre toward `b` (1 but on round walls). */
	readonly u0: number;
	readonly uScale: number;
	/**
	 * The facade's u at `b` when the wall ends at a corner there: its glass
	 * closes short of it (#933, core/city/facade glassEnd). Null on a round
	 * wall, whose u runs on round it.
	 */
	readonly uEnd: number | null;
	/** The facade face's top, for the shader's last-half-storey rule. */
	readonly faceTop: number;
	/** Faces a street across the sidewalk. */
	readonly street: boolean;
}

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
	const raw: {
		a: XZ;
		b: XZ;
		u0: number;
		uScale: number;
		uEnd: number | null;
		faceTop: number;
	}[] = [];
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
				uEnd: null,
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
		for (let i = 7; i >= 0; i--) {
			const a = ring[(i + 1) % 8]!,
				b = ring[i]!;
			raw.push({ a, b, u0: 0, uScale: 1, uEnd: p.openEnds ? null : len(sub(b, a)), faceTop: p.y1 });
		}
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
			const a = corners[i]!,
				b = corners[(i + 1) % 4]!;
			raw.push({
				a,
				b,
				u0: 0,
				uScale: 1,
				uEnd: p.openEnds ? null : len(sub(b, a)),
				faceTop: p.y1 - dropAt(a)
			});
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

export const outlineOf = (facets: readonly Facet[]): XZ[] => facets.map((f) => f.a);
const noStreets = () => false;
/** A part's outline on plan, in facade order. */
export const partOutline = (p: Part): XZ[] => outlineOf(facetsOf(p, noStreets));

// ---------------------------------------------------------------- the frame

/** How far in from the facade the inside face of an outer wall stands. */
export const SKIN = 0.35;

/**
 * The building's own plan frame: `a` along its longer side, `b` across, the
 * stair at the origin. Its footprint (`CORE`) faces -b onto a 2.4 m spine
 * every plan keeps clear.
 *
 * The stair is open (#533, after #409's open wells): no walls round it, rails
 * round its hole. Along `a`, from -a: the lift's shaft (#465), a landing, one
 * straight flight a storey up the middle, and a landing; across `b`, two lanes,
 * the flights going +a up the front one and -a up the back one, storey about,
 * so a climb never doubles back inside a storey. Each landing is the floor's
 * own slab, open to the spine along its front edge.
 */
export interface Frame {
	readonly axis: 'x' | 'z';
	readonly ca: number;
	readonly cb: number;
	readonly s: 1 | -1;
}

/** The open stair's parts (#533): metres. Wider than the old core's 1.4 m flights. */
export const STAIR = {
	/** A lane's width: one flight's. */
	lane: 1.6,
	/** Between the two lanes: the flights' inner rails. */
	gap: 0.2,
	/** Floor kept round the hole, front and back and past the far landing: where its rails stand, and the headhouse's walls (#409). */
	margin: 0.2,
	/** A landing's depth along `a`, either end of the flights. */
	landing: 1.5,
	/** The lift's shaft (#465), at the -a end, walls included. */
	liftBay: 1.9,
	tread: 0.28,
	/** Risers in a storey's flight. */
	risers: 20
} as const;

/** A flight's run on plan: one storey, straight. */
export const RUN = STAIR.tread * (STAIR.risers - 1);
const HALF_A = (STAIR.liftBay + 2 * STAIR.landing + RUN + STAIR.margin) / 2;
/** The stair's footprint: the hole, its landings, the lift and the margins round them. */
export const CORE = {
	a: HALF_A,
	b0: -1.6,
	b1: -1.6 + 2 * STAIR.margin + 2 * STAIR.lane + STAIR.gap
} as const;
export const SPINE = { b0: -4, b1: -1.6 } as const;

/** Where the stair's parts stand along `a` and across `b`, in the frame. */
export const STAIR_PLAN = (() => {
	const shaft = { a0: -HALF_A, a1: -HALF_A + STAIR.liftBay };
	const near = { a0: shaft.a1, a1: shaft.a1 + STAIR.landing };
	const flights = { a0: near.a1, a1: near.a1 + RUN };
	const far = { a0: flights.a1, a1: flights.a1 + STAIR.landing };
	const front = { b0: CORE.b0 + STAIR.margin, b1: CORE.b0 + STAIR.margin + STAIR.lane };
	const back = { b0: front.b1 + STAIR.gap, b1: front.b1 + STAIR.gap + STAIR.lane };
	return {
		shaft,
		/** The landing at the lift's end, and the far one: the end the stair comes out at on the roof. */
		near,
		far,
		/** The flights' run: the hole in every floor they climb through, with the lanes. */
		flights,
		front,
		back,
		/** The hole: the flights' run across both lanes. */
		hole: { a0: flights.a0, a1: flights.a1, b0: front.b0, b1: back.b1 }
	} as const;
})();

export function toWorld(f: Frame, p: XZ): XZ {
	return f.axis === 'x' ? [f.ca + p[0], f.cb + f.s * p[1]] : [f.cb + f.s * p[1], f.ca + p[0]];
}
export function toLocal(f: Frame, p: XZ): XZ {
	return f.axis === 'x' ? [p[0] - f.ca, (p[1] - f.cb) * f.s] : [p[1] - f.ca, (p[0] - f.cb) * f.s];
}
export function rectToWorld(f: Frame, a0: number, a1: number, b0: number, b1: number): Rect {
	const p = toWorld(f, [a0, b0]),
		q = toWorld(f, [a1, b1]);
	return {
		x0: Math.min(p[0], q[0]),
		x1: Math.max(p[0], q[0]),
		z0: Math.min(p[1], q[1]),
		z1: Math.max(p[1], q[1])
	};
}

function coreFits(outline: readonly XZ[], f: Frame): boolean {
	const room = inset(outline, SKIN + 0.25);
	if (room.length < 3) return false;
	for (const a of [-CORE.a, CORE.a])
		for (const b of [SPINE.b0, CORE.b1]) if (!insideConvex(room, toWorld(f, [a, b]))) return false;
	return true;
}

/** A building's interior stream: the city's seed and the building, never the city's own stream. */
export function interiorSeed(citySeed: number, id: number): number {
	let h = (citySeed ^ 0x5bd1e995) >>> 0;
	h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
	h = (h + Math.imul(id + 1, 0x9e3779b1)) >>> 0;
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
	return (h ^ (h >>> 16)) >>> 0;
}

/** Which parts hold floors: a block's crown is its plant room, sealed. */
export function occupiedParts(b: Building): number[] {
	return b.parts.map((_, i) => i).filter((i) => !(b.archetype === 'block' && i > 0));
}

/**
 * The stair core's frame, centred on the highest part it fits in, and the
 * parts that hold floors under it. Takes the interior stream's first draw
 * (which way the core's door faces), so interior.ts goes on from there. A
 * walk-in prefab the city `turned` (#1742) takes the other way first.
 */
export function chooseFrame(b: Building, rnd: () => number): { frame: Frame; parts: number[] } {
	const ground = b.parts[0]!;
	const axis: 'x' | 'z' = ground.x1 - ground.x0 >= ground.z1 - ground.z0 ? 'x' : 'z';
	const drawn: 1 | -1 = rnd() < 0.5 ? 1 : -1;
	const firstSide: 1 | -1 = b.prefab?.open?.turned ? (-drawn as 1 | -1) : drawn;
	const outlines = b.parts.map(partOutline);
	let parts = occupiedParts(b);
	while (parts.length) {
		const top = b.parts[parts.at(-1)!]!;
		const ca = axis === 'x' ? (top.x0 + top.x1) / 2 : (top.z0 + top.z1) / 2;
		const cb = axis === 'x' ? (top.z0 + top.z1) / 2 : (top.x0 + top.x1) / 2;
		for (const s of [firstSide, -firstSide as 1 | -1]) {
			const f = { axis, ca, cb, s };
			if (parts.every((i) => coreFits(outlines[i]!, f))) return { frame: f, parts };
		}
		// Too slender for a stair: sealed (a plant room, a lift-only crown).
		parts = parts.slice(0, -1);
	}
	// Never in a laid-out city (the tests hold it); a last resort for a hand-made one.
	return {
		frame: {
			axis,
			ca: axis === 'x' ? (ground.x0 + ground.x1) / 2 : (ground.z0 + ground.z1) / 2,
			cb: axis === 'x' ? (ground.z0 + ground.z1) / 2 : (ground.x0 + ground.x1) / 2,
			s: 1
		},
		parts: [0]
	};
}

/**
 * The flat side of part `p`'s plan square to `axis` at `at`, facing `out`, as
 * its span across that axis, or null: a chamfer's side stops short of its cut
 * corners, a round part has none.
 */
export function flatSpan(
	p: Part,
	axis: 'x' | 'z',
	at: number,
	out: 1 | -1
): [number, number] | null {
	const n = axis === 'x' ? [out, 0] : [0, out];
	for (const f of facetsOf(p, () => false)) {
		if (Math.abs(f.out[0] - n[0]!) > 1e-6 || Math.abs(f.out[1] - n[1]!) > 1e-6) continue;
		if (Math.abs((axis === 'x' ? f.a[0] : f.a[1]) - at) > 0.01) continue;
		const [s0, s1] = axis === 'x' ? [f.a[1], f.b[1]] : [f.a[0], f.b[0]];
		return [Math.min(s0, s1), Math.max(s0, s1)];
	}
	return null;
}

/**
 * Can a doorway up a storey open in building `b`'s part `part` (#996,
 * core/city/openings)? Its wall is square to `axis` at `at`, facing `out`,
 * from `c0` to `c1` across it (its frame included), its sill at world `y`. It
 * can when one flat side of the part's plan holds all of it (not across a
 * chamfer's cut corner) and the building has a floor on that storey line in
 * that part (not up in a wedge's attic, nor a sealed crown): the same storeys
 * core/city/interior lays out.
 */
export function takesOpening(
	b: Building,
	part: number,
	axis: 'x' | 'z',
	at: number,
	out: 1 | -1,
	c0: number,
	c1: number,
	y: number
): boolean {
	const p = b.parts[part];
	if (!p) return false;
	const flat = flatSpan(p, axis, at, out);
	if (!flat || flat[0] > c0 + 0.01 || flat[1] < c1 - 0.01) return false;
	// The storeys, on the building's own ground (interior.ts interiorOf).
	const base = b.parts[0]!.y0;
	const own = base
		? { ...b, parts: b.parts.map((q) => ({ ...q, y0: q.y0 - base, y1: q.y1 - base })) }
		: b;
	if (!chooseFrame(own, () => 0).parts.includes(part)) return false;
	const q = own.parts[part]!;
	const k = (y - base) / CITY.floor;
	if (Math.abs(k - Math.round(k)) > 1e-6) return false;
	const top = q.shape === 'wedge' && q.slope ? q.y1 - q.slope.drop : q.y1;
	const k0 = Math.round(q.y0 / CITY.floor);
	const k1 = Math.floor(top / CITY.floor + 1e-9);
	// Storey 1 of a double-height lobby (#633) has no floor; no bridge comes that low (CLEARANCE).
	return Math.round(k) >= k0 && Math.round(k) < k1;
}

// ---------------------------------------------------------------- the roof

/** The headhouse over the stair (#409): its walls' height over the roof, slab included. */
export const HEADHOUSE = 3.3;
/** The headhouse door, centred in its far end wall, where the last flight comes up (#533). */
export const HEADHOUSE_DOOR = { width: 1.2, height: 2.2 } as const;
/**
 * Only roofs this high (m over the building's own ground) are worth the climb:
 * seven storeys and up look out over the street's roofs; lower ones look at walls. 28 m also
 * keeps the heaviest city under its budget with #419's cornices (render/city/build.test).
 */
export const ROOF_ACCESS_FROM = 28;
/** Clear roof kept in front of the headhouse door. */
const APRON = 2.6;

/**
 * The roofs a stair comes up onto: plant decks, gardens, bare roofs and glass
 * ones, whose skylight roofs.ts stands beside the headhouse (#1259); not a dome
 * or helipad, which take the middle.
 */
export const OPEN_ROOFS: ReadonlySet<Building['roof']> = new Set<Building['roof']>([
	'plant',
	'bare',
	'garden',
	'glass'
]);
/** The tops a stair comes out on: flat ones; a round tower's too (#1259), but never a wedge's slope. */
export const FLAT_TOPS: ReadonlySet<string> = new Set(['box', 'chamfer', 'cylinder']);

/** A stair that comes out on the roof (#409): the headhouse over its core, and the door onto the roof. */
export interface RoofAccess {
	/** The headhouse's outer walls on plan: the stair core's. */
	readonly house: Rect;
	/** Roof kept clear in front of its door. */
	readonly apron: Rect;
	/** The door's middle on the headhouse's outer face, and its outward unit normal. */
	readonly door: XZ;
	readonly out: XZ;
	/** The exterior roof it stands on. */
	readonly y: number;
}

/**
 * Does the stair go on up to the roof, and where does its headhouse stand?
 * When the core rises through the top part (not a crown it was too slender
 * for) and that part's roof is flat, open and wide enough for the door's
 * apron inside the edge's rail. From the frame chooseFrame gives.
 */
export function accessFor(b: Building, frame: Frame, parts: readonly number[]): RoofAccess | null {
	// A prefab (#1295) is sealed: no stair, no headhouse.
	if (b.prefab) return null;
	const last = b.parts.length - 1;
	if (parts.at(-1) !== last) return null;
	const top = b.parts[last]!;
	if (!FLAT_TOPS.has(top.shape)) return null;
	if (!OPEN_ROOFS.has(b.roof)) return null;
	if (top.y1 - b.parts[0]!.y0 < ROOF_ACCESS_FROM - 1e-6) return null;
	const roof = inset(partOutline(top), 0.9);
	if (roof.length < 3) return null;
	// The door is in the far end, straight on from the last flight (#533): the apron is past it.
	const apron = rectToWorld(frame, CORE.a, CORE.a + APRON, CORE.b0, CORE.b1);
	const house = rectToWorld(frame, -CORE.a, CORE.a, CORE.b0, CORE.b1);
	for (const r of [apron, house])
		for (const p of [
			[r.x0, r.z0],
			[r.x1, r.z0],
			[r.x1, r.z1],
			[r.x0, r.z1]
		] as XZ[])
			if (!insideConvex(roof, p)) return null;
	// A glass roof keeps its skylight, beside the headhouse (#1259): no room for one, no way up.
	if (b.roof === 'glass' && !skylightBeside(top, [house, apron], SKYLIGHT_MIN)) return null;
	const mid = (CORE.b0 + CORE.b1) / 2;
	const door = toWorld(frame, [CORE.a, mid]);
	const ahead = toWorld(frame, [CORE.a + 1, mid]);
	return { house, apron, door, out: sub(ahead, door), y: top.y1 };
}

/** A skylight's sides (m) are never cut below this to stand beside a headhouse (#1259). */
export const SKYLIGHT_MIN = 3;
/** Roof kept round a skylight, as roofs.ts keeps round all its props: its frame's reach past the glass, and the walk past that. */
const SKYLIGHT_REACH = 0.75;
const SKYLIGHT_WALK = 0.7;

/**
 * Where a glass roof's skylight stands when a headhouse takes the roof's
 * middle (#1259): the biggest it can be, up to `s0` and no smaller than
 * SKYLIGHT_MIN, inside roofs.ts's margin and clear of `taken` (the headhouse
 * and its apron) by the walk round it, and of those the nearest the roof's
 * middle. Searched on a half-metre grid with no draws, so the roof's stream is
 * spent as before. Null if none fits.
 */
export function skylightBeside(
	top: Part,
	taken: readonly Rect[],
	s0: number
): { x: number; z: number; s: number } | null {
	const margin = Math.max(2.5, top.chamfer ?? 0);
	const cx = (top.x0 + top.x1) / 2,
		cz = (top.z0 + top.z1) / 2;
	const clear = (x0: number, x1: number, z0: number, z1: number) =>
		!taken.some(
			(t) =>
				x0 < t.x1 + SKYLIGHT_WALK &&
				x1 > t.x0 - SKYLIGHT_WALK &&
				z0 < t.z1 + SKYLIGHT_WALK &&
				z1 > t.z0 - SKYLIGHT_WALK
		);
	// Down by steps from `s0`, the floor itself tried last.
	const floor = Math.min(s0, SKYLIGHT_MIN);
	const sizes: number[] = [];
	for (let s = s0; s > floor + 1e-9; s *= 0.85) sizes.push(s);
	sizes.push(floor);
	for (const s of sizes) {
		const r = s * SKYLIGHT_REACH;
		let best: { x: number; z: number; s: number } | null = null;
		let bestD = Infinity;
		// The grid from the middle outwards, so a centred roof keeps a centred line.
		const steps = (lo: number, hi: number, c: number) => {
			const out: number[] = [];
			if (lo > hi + 1e-9) return out;
			const c0 = Math.min(hi, Math.max(lo, c));
			for (let v = c0; v <= hi + 1e-9; v += 0.5) out.push(v);
			for (let v = c0 - 0.5; v >= lo - 1e-9; v -= 0.5) out.push(v);
			return out;
		};
		const xs = steps(top.x0 + margin + r, top.x1 - margin - r, cx);
		const zs = steps(top.z0 + margin + r, top.z1 - margin - r, cz);
		for (const x of xs)
			for (const z of zs) {
				const d = Math.hypot(x - cx, z - cz);
				if (d >= bestD - 1e-9) continue;
				if (clear(x - r, x + r, z - r, z + r)) {
					best = { x, z, s };
					bestD = d;
				}
			}
		if (best) return best;
	}
	return null;
}

/** `accessFor` from the city's seed and the building's index alone: what roofs.ts dresses round. */
export function roofAccess(citySeed: number, id: number, b: Building): RoofAccess | null {
	const { frame, parts } = chooseFrame(b, seeded(interiorSeed(citySeed, id)));
	return accessFor(b, frame, parts);
}

/**
 * A convex polygon less axis-aligned rectangles inside it, as the cells of
 * the grid all their sides' lines cut it into, those inside a hole left out.
 * Neighbouring cells share whole edges, so no corner of one lies part way
 * along another's: no T-junction to rasterise with pinholes (#408, #409).
 */
export function cellsAround(poly: readonly XZ[], holes: readonly Rect[]): XZ[][] {
	const lines = (k: 'x' | 'z') =>
		[...new Set(holes.flatMap((h) => (k === 'x' ? [h.x0, h.x1] : [h.z0, h.z1])))].sort(
			(a, b) => a - b
		);
	const bands = (p: readonly XZ[], axis: 0 | 1, cuts: readonly number[]): XZ[][] => {
		const n = (s: number): XZ => (axis === 0 ? [s, 0] : [0, s]);
		const out: XZ[][] = [];
		let rest: XZ[] = [...p];
		for (const c of cuts) {
			out.push(clipPoly(rest, n(-1), -c));
			rest = clipPoly(rest, n(1), c);
		}
		out.push(rest);
		return out;
	};
	const out: XZ[][] = [];
	for (const row of bands(poly, 1, lines('z')))
		for (const cell of bands(row, 0, lines('x'))) {
			if (cell.length < 3 || area(cell) < 1e-6) continue;
			const [cx, cz] = centroid(cell);
			if (holes.some((h) => cx > h.x0 && cx < h.x1 && cz > h.z0 && cz < h.z1)) continue;
			out.push(cell);
		}
	return out;
}

/**
 * Where the stair passes through each part's roof (#1249), by part index: the
 * city's shell leaves these open, so the stair's hole goes through the roof as
 * well as the ceiling and the floor.
 *
 * - The top part, where the stair comes out on the roof: under the headhouse (#409).
 * - A part the stair climbs on up from, into the part standing on it: the
 *   stair's hole (STAIR_PLAN.hole), the flights' run across both lanes. The
 *   roof face lies inside the slab between the lower part's top ceiling and
 *   the upper part's bottom floor, so the lane the interior leaves closed
 *   (the floor runs on there) keeps the shell's cut hidden: only the lane the
 *   flight comes up, the interior's own ceiling hole, is seen through.
 *   Both parts hold the whole core (chooseFrame), so the cut never opens to the sky.
 *
 * Everywhere else, null. From the city's seed and the building's index alone,
 * as `roofAccess` is: the interior's frame, without laying the interior out.
 */
export function roofHoles(citySeed: number, id: number, b: Building): (Rect | null)[] {
	if (b.prefab) return b.parts.map(() => null);
	const { frame, parts } = chooseFrame(b, seeded(interiorSeed(citySeed, id)));
	const access = accessFor(b, frame, parts);
	const H = STAIR_PLAN.hole;
	const hole = rectToWorld(frame, H.a0, H.a1, H.b0, H.b1);
	const last = parts.at(-1);
	return b.parts.map((_, i) => {
		if (access && i === b.parts.length - 1) return access.house;
		return parts.includes(i) && i !== last ? hole : null;
	});
}
