// Hidden floor faces cut out of a kit model (#1515). A pack draws its floors'
// details as faces a few millimetres over the floor: the parking garage's bay
// lines 6 mm over its decks, the floor tiles' plank and grout lines 2 mm over
// the planks, a rug's middle 3 mm over its border, a deck laid twice in one
// plane. The depth buffer cannot hold a few millimetres apart from across a
// floor, so the two faces fight: which one draws changes pixel by pixel as the
// eye moves (David, 2026-12-14: "z-texture fighting ... for some of the floors
// from the new kit").
//
// The face underneath is hidden where the one over it lies, so that part of it
// is removed, not nudged: each floor face (one facing up, or up a ramp) with
// another of the same model over it within `HIDDEN_FLOOR.gap` is cut round it,
// and only what shows is drawn. Faces in one plane: the later one is cut. The
// face over it stays where it is, so nothing moves and the floor reads as
// before, minus the fight.
//
// render/city/kitView applies it to every kit item as it loads (vertexData),
// the one place every kit's floors pass through, and the tests apply it to the
// committed kits (hiddenFloors.test). Engine-free, on flat arrays.
import { coplanarOverlaps } from './coplanar';

export const HIDDEN_FLOOR = {
	/** Faces this near another's plane (m) count as lying on it: #1515's line, a centimetre. */
	gap: 0.01,
	/** A face is a floor when its normal is at least this far up (cos 11°): flat, or a ramp; not a car's bonnet. */
	up: 0.98,
	/** Pieces smaller than this (m²) are dropped: slivers from rounding. */
	sliver: 1e-6
} as const;

/** `up` squared, less a hair for rounding: under this share of a normal is up, and the face is no floor. */
const STEEP = HIDDEN_FLOOR.up ** 2 - 1e-6;

/** Per-vertex attributes carried through the cut: `size` floats a vertex. */
export interface VertexAttribute {
	readonly data: ArrayLike<number>;
	readonly size: number;
}

export interface CutGeometry {
	readonly positions: Float32Array;
	readonly indices: Uint32Array;
	/** The attributes, in the order given, for every vertex (old ones first, as they were). */
	readonly attributes: Float32Array[];
	/** How many faces were cut. */
	readonly cut: number;
}

type P2 = readonly [number, number];

/**
 * `positions`/`indices` with every floor face's hidden part removed: where
 * another floor face of the same mesh lies over it within the gap. Winding as
 * given: a face's front is the side its corners turn anticlockwise to (glTF's,
 * which kitView keeps through its mirror). Faces not cut keep their vertices.
 */
export function cutHiddenFloors(
	positions: ArrayLike<number>,
	indices: ArrayLike<number>,
	attributes: readonly (VertexAttribute | null)[] = []
): CutGeometry {
	// Again on what is left, until nothing is: a curved panel's pieces can meet a
	// face its first plane missed (their normals round into one bucket).
	let g = cutOnce(positions, indices, attributes);
	if (!g)
		return {
			positions: copyFloats(positions),
			indices: new Uint32Array(indices),
			attributes: attributes.map((a) => copyFloats(a?.data ?? [])),
			cut: 0
		};
	let cut = g.cut;
	for (let pass = 0; pass < 3; pass++) {
		const from: CutGeometry = g;
		const next = cutOnce(
			from.positions,
			from.indices,
			attributes.map((a, j) => (a ? { data: from.attributes[j]!, size: a.size } : null))
		);
		if (!next) break;
		g = next;
		cut += g.cut;
	}
	return { ...g, cut };
}

/** One pass of the cut; null when no floor face of it is hidden (#3113: nothing copied to say so). */
function cutOnce(
	positions: ArrayLike<number>,
	indices: ArrayLike<number>,
	attributes: readonly (VertexAttribute | null)[]
): CutGeometry | null {
	// The floor faces, as their own soup, each with its normal.
	const floorTris: number[] = [];
	const normals: [number, number, number][] = [];
	const soupPos: number[] = [];
	const soupIdx: number[] = [];
	// Scalar, with nothing allocated for a face that is not a floor (#1692): a
	// walk-in pre-built kit has some 80,000 faces, and this ran on every one.
	for (let t = 0; t < indices.length; t += 3) {
		const ia = indices[t]! * 3;
		const ib = indices[t + 1]! * 3;
		const ic = indices[t + 2]! * 3;
		const ax = positions[ia]!;
		const ay = positions[ia + 1]!;
		const az = positions[ia + 2]!;
		const ux = positions[ib]! - ax;
		const uy = positions[ib + 1]! - ay;
		const uz = positions[ib + 2]! - az;
		const wx = positions[ic]! - ax;
		const wy = positions[ic + 1]! - ay;
		const wz = positions[ic + 2]! - az;
		const nx = uy * wz - uz * wy;
		const ny = uz * wx - ux * wz;
		const nz = ux * wy - uy * wx;
		// Well off level, as most faces are: told without the root (#3113).
		if (ny <= 0 || ny * ny < STEEP * (nx * nx + ny * ny + nz * nz)) continue;
		const len = Math.hypot(nx, ny, nz);
		if (len < 1e-9 || ny / len < HIDDEN_FLOOR.up) continue;
		floorTris.push(t / 3);
		normals.push([nx / len, ny / len, nz / len]);
		const base = soupPos.length / 3;
		soupPos.push(
			ax,
			ay,
			az,
			positions[ib]!,
			positions[ib + 1]!,
			positions[ib + 2]!,
			positions[ic]!,
			positions[ic + 1]!,
			positions[ic + 2]!
		);
		soupIdx.push(base, base + 1, base + 2);
	}
	if (floorTris.length < 2) return null;
	const pairs = coplanarOverlaps(soupPos, soupIdx, {
		gap: HIDDEN_FLOOR.gap,
		minArea: HIDDEN_FLOOR.sliver,
		limit: Infinity,
		pad: HIDDEN_FLOOR.gap
	});
	if (!pairs.length) return null;
	// Which face is over which: the one further along their normal; in one plane, the earlier.
	const over = new Map<number, number[]>();
	for (const o of pairs) {
		const n = normals[o.a]!;
		const pa = soupPos.slice(o.a * 9, o.a * 9 + 3);
		const pb = soupPos.slice(o.b * 9, o.b * 9 + 3);
		const along = n[0] * (pb[0]! - pa[0]!) + n[1] * (pb[1]! - pa[1]!) + n[2] * (pb[2]! - pa[2]!);
		const [hidden, top] =
			Math.abs(along) < 1e-5
				? o.a > o.b
					? [o.a, o.b]
					: [o.b, o.a]
				: along > 0
					? [o.a, o.b]
					: [o.b, o.a];
		const list = over.get(hidden);
		if (list) list.push(top);
		else over.set(hidden, [top]);
	}
	const outPos = new Grown(positions);
	const outIdx: number[] = [];
	const outAttr = attributes.map((a) => new Grown(a?.data ?? []));
	const flat = (s: number, k: number): P2 => [soupPos[s * 9 + k * 3]!, soupPos[s * 9 + k * 3 + 2]!];
	const hiddenOf = new Map<number, number>();
	for (const [s] of over) hiddenOf.set(floorTris[s]!, s);
	let cut = 0;
	for (let t = 0; t < indices.length; t += 3) {
		const s = hiddenOf.get(t / 3);
		if (s === undefined) {
			outIdx.push(indices[t]!, indices[t + 1]!, indices[t + 2]!);
			continue;
		}
		cut++;
		// On plan (x, z): a floor face's plan is one to one with it, its normal being up.
		const tri: P2[] = [flat(s, 0), flat(s, 1), flat(s, 2)];
		let pieces: P2[][] = [ccw(tri)];
		for (const top of over.get(s)!) {
			const hole = ccw([flat(top, 0), flat(top, 1), flat(top, 2)]);
			pieces = pieces.flatMap((p) => subtract(p, hole));
			if (!pieces.length) break;
		}
		emitPieces(
			positions,
			attributes,
			[indices[t]!, indices[t + 1]!, indices[t + 2]!],
			tri,
			pieces,
			{
				outPos,
				outIdx,
				outAttr
			}
		);
	}
	return {
		positions: outPos.floats(),
		indices: Uint32Array.from(outIdx),
		attributes: outAttr.map((a) => a.floats()),
		cut
	};
}

/** A float array as a new Float32Array: a block copy when it is one already. */
function copyFloats(data: ArrayLike<number>): Float32Array {
	return data instanceof Float32Array ? data.slice() : Float32Array.from(data);
}

/**
 * A flat list that starts as `base` and grows at its end (#1692): the cut's
 * new corners go after the model's own, which are never copied into a JS
 * array (a walk-in kit's some 250,000 corners, fourteen floats each, were).
 */
class Grown {
	private readonly added: number[] = [];
	constructor(private readonly base: ArrayLike<number>) {}
	get length(): number {
		return this.base.length + this.added.length;
	}
	push(...values: number[]): void {
		for (const v of values) this.added.push(v);
	}
	floats(): Float32Array {
		const out = new Float32Array(this.length);
		out.set(this.base);
		out.set(this.added, this.base.length);
		return out;
	}
}

/** The growing output of a cut: positions, indices and attributes as flat lists. */
interface CutOut {
	readonly outPos: Grown;
	readonly outIdx: number[];
	readonly outAttr: Grown[];
}

/**
 * Each convex piece of the face with `corners`, whose plan is `tri`, back on
 * the face: its corners' positions and attributes blended from the face's,
 * fanned, turning the way the face did.
 */
function emitPieces(
	positions: ArrayLike<number>,
	attributes: readonly (VertexAttribute | null)[],
	corners: readonly number[],
	tri: readonly P2[],
	pieces: readonly P2[][],
	{ outPos, outIdx, outAttr }: CutOut
): void {
	const flip = signedArea(tri) < 0;
	for (const piece of pieces) {
		if (Math.abs(signedArea(piece)) < HIDDEN_FLOOR.sliver) continue;
		const ids = piece.map((q) => {
			const [l0, l1, l2] = barycentric(tri, q);
			const id = outPos.length / 3;
			for (let k = 0; k < 3; k++)
				outPos.push(
					l0 * positions[corners[0]! * 3 + k]! +
						l1 * positions[corners[1]! * 3 + k]! +
						l2 * positions[corners[2]! * 3 + k]!
				);
			attributes.forEach((a, j) => {
				if (!a) return;
				for (let k = 0; k < a.size; k++)
					outAttr[j]!.push(
						l0 * a.data[corners[0]! * a.size + k]! +
							l1 * a.data[corners[1]! * a.size + k]! +
							l2 * a.data[corners[2]! * a.size + k]!
					);
			});
			return id;
		});
		for (let k = 1; k + 1 < ids.length; k++)
			if (flip) outIdx.push(ids[0]!, ids[k + 1]!, ids[k]!);
			else outIdx.push(ids[0]!, ids[k]!, ids[k + 1]!);
	}
}

/** Where a seated pre-built model meets the pavement (core/city/prefabs `seatPlaneOf`), in the frame of the positions cut. */
export interface SeatPlane {
	/** The pavement's top, in the model's frame (m). */
	readonly y: number;
	/** Where the paving is opened under the model's own floor; absent: nowhere. */
	readonly open?: {
		readonly x0: number;
		readonly x1: number;
		readonly z0: number;
		readonly z1: number;
	};
}

/**
 * A seated pre-built model's floor faces in the pavement's own plane, cut away
 * where the pavement lies (#1515, after #1500). The model's ground floor is
 * seated with its top on the paving's and the paving opened under that floor
 * only, so what of the model's base lies in that plane past the opening (the
 * city hall's floor edge, the town hall tower's plinth strip) fought the
 * pavement. The pavement is there, so that part is removed, not pulled: a
 * pull's slope factor reorders a model's own faces at a grazing angle (the
 * towers lost their ink to it). Winding as `cutHiddenFloors` reads it.
 */
export function cutSeatPlane(
	positions: ArrayLike<number>,
	indices: ArrayLike<number>,
	seat: SeatPlane,
	attributes: readonly (VertexAttribute | null)[] = []
): CutGeometry {
	// The pavement, on plan: four bands round the opening, far past any model.
	const F = 1e4;
	const o = seat.open;
	const bands: P2[][] = o
		? [
				[
					[-F, -F],
					[F, -F],
					[F, o.z0],
					[-F, o.z0]
				],
				[
					[-F, o.z1],
					[F, o.z1],
					[F, F],
					[-F, F]
				],
				[
					[-F, o.z0],
					[o.x0, o.z0],
					[o.x0, o.z1],
					[-F, o.z1]
				],
				[
					[o.x1, o.z0],
					[F, o.z0],
					[F, o.z1],
					[o.x1, o.z1]
				]
			]
		: [
				[
					[-F, -F],
					[F, -F],
					[F, F],
					[-F, F]
				]
			];
	const out: CutOut = {
		outPos: new Grown(positions),
		outIdx: [],
		outAttr: attributes.map((a) => new Grown(a?.data ?? []))
	};
	let cut = 0;
	for (let t = 0; t < indices.length; t += 3) {
		const corners = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
		const c = corners.map((i) => [
			positions[i * 3]!,
			positions[i * 3 + 1]!,
			positions[i * 3 + 2]!
		]) as [number[], number[], number[]];
		const u = [c[1][0]! - c[0][0]!, c[1][1]! - c[0][1]!, c[1][2]! - c[0][2]!];
		const w = [c[2][0]! - c[0][0]!, c[2][1]! - c[0][1]!, c[2][2]! - c[0][2]!];
		const ny = u[2]! * w[0]! - u[0]! * w[2]!;
		const len = Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, ny, u[0]! * w[1]! - u[1]! * w[0]!);
		const inPlane = c.every((q) => Math.abs(q[1]! - seat.y) <= HIDDEN_FLOOR.gap);
		if (len < 1e-9 || ny / len < HIDDEN_FLOOR.up || !inPlane) {
			out.outIdx.push(...corners);
			continue;
		}
		const tri: P2[] = c.map((q) => [q[0]!, q[2]!] as P2);
		let pieces: P2[][] = [ccw(tri)];
		for (const band of bands) pieces = pieces.flatMap((p) => subtract(p, band));
		const kept = pieces.reduce((a, p) => a + Math.abs(signedArea(p)), 0);
		if (Math.abs(kept - Math.abs(signedArea(tri))) < HIDDEN_FLOOR.sliver) {
			out.outIdx.push(...corners);
			continue;
		}
		cut++;
		emitPieces(positions, attributes, corners, tri, pieces, out);
	}
	return {
		positions: out.outPos.floats(),
		indices: Uint32Array.from(out.outIdx),
		attributes: out.outAttr.map((a) => a.floats()),
		cut
	};
}

/**
 * Does a piece rest a face flat on what it stands on (#1515)? A floor face of
 * it within `HIDDEN_FLOOR.gap` of its lowest point: a notebook's cover, an open
 * box's bottom, a stand-in's plinth. Stood on a floor, that face lies on the
 * floor's own plane, so kitView draws the piece with the coplanar rule's pull
 * (render/coplanar `kitFlat`). Winding as `cutHiddenFloors` reads it.
 */
export function restsFlat(
	parts: readonly { readonly positions: ArrayLike<number>; readonly indices: ArrayLike<number> }[]
): boolean {
	let lo = Infinity;
	for (const { positions } of parts)
		for (let i = 1; i < positions.length; i += 3) lo = Math.min(lo, positions[i]!);
	for (const { positions: p, indices: x } of parts)
		for (let t = 0; t < x.length; t += 3) {
			const a = x[t]! * 3,
				b = x[t + 1]! * 3,
				c = x[t + 2]! * 3;
			if (Math.max(p[a + 1]!, p[b + 1]!, p[c + 1]!) > lo + HIDDEN_FLOOR.gap) continue;
			const u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
			const w = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
			const ny = u[2]! * w[0]! - u[0]! * w[2]!;
			const len = Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, ny, u[0]! * w[1]! - u[1]! * w[0]!);
			// A square centimetre and up: a sliver of a bevel is no face to lie on.
			if (len > 2e-4 && ny / len >= HIDDEN_FLOOR.up) return true;
		}
	return false;
}

/** Convex `p` less convex `hole`: up to one convex piece per edge of the hole. */
function subtract(p: readonly P2[], hole: readonly P2[]): P2[][] {
	if (!boxesMeet(p, hole)) return [p as P2[]];
	const out: P2[][] = [];
	let rest: P2[] = p as P2[];
	for (let k = 0; k < hole.length && rest.length >= 3; k++) {
		const a = hole[k]!;
		const b = hole[(k + 1) % hole.length]!;
		// Outside this edge of the hole: a piece of its own; inside: on to the next edge.
		const outside = clip(rest, b, a);
		if (outside.length >= 3 && Math.abs(signedArea(outside)) >= HIDDEN_FLOOR.sliver)
			out.push(outside);
		rest = clip(rest, a, b);
	}
	return out;
}

function boxesMeet(p: readonly P2[], q: readonly P2[]): boolean {
	const lo = (r: readonly P2[], k: 0 | 1) => Math.min(...r.map((v) => v[k]));
	const hi = (r: readonly P2[], k: 0 | 1) => Math.max(...r.map((v) => v[k]));
	return !(
		lo(p, 0) >= hi(q, 0) ||
		lo(q, 0) >= hi(p, 0) ||
		lo(p, 1) >= hi(q, 1) ||
		lo(q, 1) >= hi(p, 1)
	);
}

/** `poly` kept to the left of a→b (anticlockwise polygons keep their inside). */
function clip(poly: readonly P2[], a: P2, b: P2): P2[] {
	const side = (p: P2) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
	const out: P2[] = [];
	for (let i = 0; i < poly.length; i++) {
		const p = poly[i]!;
		const q = poly[(i + 1) % poly.length]!;
		const sp = side(p);
		const sq = side(q);
		if (sp >= 0) out.push(p);
		if (sp >= 0 !== sq >= 0) {
			const t = sp / (sp - sq);
			out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
		}
	}
	return out;
}

function ccw(p: P2[]): P2[] {
	return signedArea(p) < 0 ? [...p].reverse() : p;
}

function signedArea(p: readonly P2[]): number {
	let s = 0;
	for (let i = 0; i < p.length; i++) {
		const a = p[i]!;
		const b = p[(i + 1) % p.length]!;
		s += a[0] * b[1] - b[0] * a[1];
	}
	return s / 2;
}

function barycentric(t: readonly P2[], q: P2): [number, number, number] {
	const [a, b, c] = t as [P2, P2, P2];
	const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
	const l0 = ((b[1] - c[1]) * (q[0] - c[0]) + (c[0] - b[0]) * (q[1] - c[1])) / d;
	const l1 = ((c[1] - a[1]) * (q[0] - c[0]) + (a[0] - c[0]) * (q[1] - c[1])) / d;
	return [l0, l1, 1 - l0 - l1];
}
