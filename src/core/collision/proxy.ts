import { add, clamp, rotateVector, sub, type Quat, type Vec3 } from '../math';
import { cutTop, nearestOnCut, type Cut } from './cuts';

/** Overlaps shallower than this (metres) are rounding, not contact. */
const SURFACE_EPSILON = 1e-6;

const dot3 = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

/**
 * An oriented box: a collision proxy standing in for part of a hull. The
 * renderer never sees these; they are cheap stand-ins for a mesh that would be
 * far too expensive (and too jagged to slide along) to collide against.
 */
export interface Box {
	center: Vec3;
	/** Half the box's size along each of its local axes, in metres. */
	half: Vec3;
	/** Rotates box-local vectors into world space. */
	orientation: Quat;
	/**
	 * A slanted top (#793): the box less the wedge of air over its sloped roof.
	 * Absent, the box is the whole box.
	 */
	slope?: BoxSlope;
	/**
	 * Cut upright corners (#2111): metres cut off each of the four vertical
	 * corners in local (x, z), so |x| + |z| <= half.x + half.z - chamfer.
	 * Absent, the box has square corners.
	 */
	chamfer?: number;
	/**
	 * More planes cutting the box, box-local (#2878, the SDF-1's hull): the box
	 * is only what lies inside them all, any convex solid. Never changed once
	 * made (collision/cuts keeps its faces), and never with a slope or chamfer.
	 */
	readonly cuts?: readonly Cut[];
	/** Its cuts are only easy slopes (#2891, a dune): ground to walk and drive over, never a wall (onfoot/pilot pushClear). */
	readonly gentle?: true;
	/** Loose rubble (#3267): driven over, but no slope to be thrown off (drive/air). */
	readonly rubble?: true;
	/** A broken window's sill somebody climbed onto (#4506, onfoot/openWindows): off it, the pilot may walk down any drop. */
	readonly sill?: true;
}

/**
 * A box's slanted top (#793), box-local: its top falls along local `axis`
 * (`x` or `z`), from the full top at one end to `drop` under it at the `sign`
 * end (-1 the -half end, +1 the +half end). A building with a slanted roof
 * (core/city/layout Slope) is one, so rounds, marks, landings and the sweep
 * all pass through the air over the slant, as the drawn roof does. The plane
 * is worked out from `half` each time, so a box resized in place (a ruin
 * sinking, #581) keeps its slant under its new top.
 */
export interface BoxSlope {
	readonly axis: 'x' | 'z';
	readonly sign: -1 | 1;
	readonly drop: number;
}

/** Outward box-local unit normals of a chamfered box's four angled corners (#2111). */
export const CHAMFER_NORMALS: readonly Vec3[] = [
	{ x: Math.SQRT1_2, y: 0, z: Math.SQRT1_2 },
	{ x: Math.SQRT1_2, y: 0, z: -Math.SQRT1_2 },
	{ x: -Math.SQRT1_2, y: 0, z: Math.SQRT1_2 },
	{ x: -Math.SQRT1_2, y: 0, z: -Math.SQRT1_2 }
];

/** Effective corner cut (m) of a chamfered box, or 0 for square corners (#2111). */
export function chamferCut(b: Box): number {
	if (!b.chamfer || !(b.chamfer > 0)) return 0;
	return Math.min(b.chamfer, b.half.x, b.half.z);
}

/**
 * Whether box-local (x, z) lies past a chamfered box's angled corners (#3353):
 * over the air they leave, not over the box. `grow` moves the faces out by so
 * many metres. False for square corners, however far off the box.
 */
export function pastChamfer(b: Box, x: number, z: number, grow = 0): boolean {
	const cut = chamferCut(b);
	return cut > 0 && Math.abs(x) + Math.abs(z) > b.half.x + b.half.z - cut + grow * Math.SQRT2;
}

/** The nearest point to box-local (x, z) on the angled face at its corner of a box cut by `cut` > 0. */
function onChamfer(b: Box, cut: number, x: number, z: number): { x: number; z: number } {
	const sx = x < 0 ? -1 : 1;
	const sz = z < 0 ? -1 : 1;
	const ax = sx * (b.half.x - cut);
	const az = sz * b.half.z;
	const ex = sx * cut;
	const ez = -sz * cut;
	const ll = ex * ex + ez * ez;
	const t = ll > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / ll)) : 0;
	return { x: ax + ex * t, z: az + ez * t };
}

/** The nearest point of a box's plan to box-local (x, z), its angled corners cut (#3353): the point itself inside it. */
export function nearestOnPlan(b: Box, x: number, z: number): { x: number; z: number } {
	const at = {
		x: Math.max(-b.half.x, Math.min(b.half.x, x)),
		z: Math.max(-b.half.z, Math.min(b.half.z, z))
	};
	return pastChamfer(b, at.x, at.z) ? onChamfer(b, chamferCut(b), x, z) : at;
}

/**
 * The top of a box over box-local (x, z) on its plan, or null where its angled
 * corners (#3353) or its cuts (#2878) leave nothing there: what every floor
 * query reads. The caller tests the plan's rectangle.
 */
export function topOn(b: Box, x: number, z: number): number | null {
	if (b.cuts) return cutTop(b, x, z);
	return pastChamfer(b, x, z) ? null : localTop(b, x, z);
}

/** A sloped box's top as a plane, box-local: inside where dot(normal, p) <= offset; null for none. */
export function slopePlane(b: Box): { normal: Vec3; offset: number } | null {
	const s = b.slope;
	if (!s || !(s.drop > 0)) return null;
	const k = (s.sign * s.drop) / (2 * b.half[s.axis]);
	const l = Math.hypot(k, 1);
	const normal = { x: 0, y: 1 / l, z: 0 };
	normal[s.axis] = k / l;
	return { normal, offset: (b.half.y - s.drop / 2) / l };
}

/** A box's top over box-local (x, z): its half height, less the slant where it has one (#793). */
export function localTop(b: Box, x: number, z: number): number {
	const s = b.slope;
	if (!s || !(s.drop > 0)) return b.half.y;
	const h = b.half[s.axis];
	const a = Math.max(-h, Math.min(h, s.axis === 'x' ? x : z));
	return Math.max(-b.half.y, b.half.y - (s.drop * (s.sign * a + h)) / (2 * h));
}

/**
 * Where along a box-local ray o + t d (t any sign) it is under a sloped box's
 * plane: [from, to], either end infinite, or an empty span (from > to).
 */
export function underSlope(
	plane: { normal: Vec3; offset: number },
	o: Vec3,
	d: Vec3
): [number, number] {
	const nd = dot3(plane.normal, d);
	const gap = plane.offset - dot3(plane.normal, o);
	if (Math.abs(nd) < 1e-12) return gap >= 0 ? [-Infinity, Infinity] : [Infinity, -Infinity];
	const t = gap / nd;
	return nd > 0 ? [-Infinity, t] : [t, Infinity];
}

/**
 * The nearest point of a sloped box to box-local `p`, given that the nearest
 * point of the whole box lies over its slant: on the slanted face, then. The
 * box less its wedge is a prism along the axis the slant does not fall along,
 * so that axis clamps as for any box and the other two are a point to a
 * polygon: the box's section cut by the plane's line.
 */
function nearestUnderSlope(
	b: Box,
	p: Vec3,
	plane: { normal: Vec3; offset: number },
	ridge: 'x' | 'z'
): Vec3 {
	const a = b.slope!.axis;
	const ha = b.half[a],
		hy = b.half.y;
	const na = plane.normal[a],
		ny = plane.normal.y,
		off = plane.offset;
	// The section, a rectangle in (a, y), clipped to na * a + ny * y <= off.
	const rect: [number, number][] = [
		[-ha, -hy],
		[ha, -hy],
		[ha, hy],
		[-ha, hy]
	];
	const poly: [number, number][] = [];
	for (let i = 0; i < 4; i++) {
		const [ax, ay] = rect[i]!;
		const [bx, by] = rect[(i + 1) % 4]!;
		const da = na * ax + ny * ay - off,
			db = na * bx + ny * by - off;
		if (da <= 0) poly.push([ax, ay]);
		if (da < 0 !== db < 0 && da !== db) {
			const t = da / (da - db);
			poly.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
		}
	}
	const pa = p[a],
		py = p.y;
	let best = Infinity;
	let qa = pa,
		qy = py;
	for (let i = 0; i < poly.length; i++) {
		const [ax, ay] = poly[i]!;
		const [bx, by] = poly[(i + 1) % poly.length]!;
		const ex = bx - ax,
			ey = by - ay;
		const ll = ex * ex + ey * ey;
		const t = ll > 0 ? Math.max(0, Math.min(1, ((pa - ax) * ex + (py - ay) * ey) / ll)) : 0;
		const cx = ax + ex * t,
			cy = ay + ey * t;
		const d = (pa - cx) ** 2 + (py - cy) ** 2;
		if (d < best) {
			best = d;
			qa = cx;
			qy = cy;
		}
	}
	const out = { x: 0, y: qy, z: 0 };
	out[a] = qa;
	out[ridge] = Math.max(-b.half[ridge], Math.min(b.half[ridge], p[ridge]));
	return out;
}

export interface PushOut {
	position: Vec3;
	/** Unit direction the sphere was pushed in, away from the hull. */
	normal: Vec3;
	depth: number;
}

export interface Sweep {
	position: Vec3;
	/** Unit direction of the total push, or null if the sweep touched nothing. */
	normal: Vec3 | null;
}

const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 };
const AXES = ['x', 'y', 'z'] as const;
/** Resolution passes per query. Enough for a sphere wedged where boxes meet. */
const PASSES = 4;

export function box(center: Vec3, half: Vec3, orientation: Quat = IDENTITY): Box {
	return { center, half, orientation };
}

/** The nearest point of `b` to `p`. */
export function nearestOn(b: Box, p: Vec3): Vec3 {
	const { x, y, z, w } = b.orientation;
	const off = rotateVector({ x: -x, y: -y, z: -z, w }, sub(p, b.center));
	const { half } = b;
	const on = {
		x: clamp(off.x, -half.x, half.x),
		y: clamp(off.y, -half.y, half.y),
		z: clamp(off.z, -half.z, half.z)
	};
	return add(b.center, rotateVector(b.orientation, on));
}

function conjugate(q: Quat): Quat {
	return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
}

/** Drops negative zero so results compare cleanly. */
function tidy(v: Vec3): Vec3 {
	return { x: v.x + 0, y: v.y + 0, z: v.z + 0 };
}

/** `resolve` for a box with cuts (#2878): `local` is `p` in its frame. */
function resolveCut(b: Box, p: Vec3, local: Vec3, radius: number): Vec3 {
	// Clear of the box round it is clear of it: nearly every plate of a hull is.
	if (
		Math.abs(local.x) >= b.half.x + radius ||
		Math.abs(local.y) >= b.half.y + radius ||
		Math.abs(local.z) >= b.half.z + radius
	)
		return p;
	const { point, face, depth } = nearestOnCut(b, local);
	let target: Vec3;
	if (point) {
		const away = { x: local.x - point.x, y: local.y - point.y, z: local.z - point.z };
		const distance = Math.hypot(away.x, away.y, away.z);
		if (distance >= radius - SURFACE_EPSILON) return p;
		const scale = radius / distance;
		target = {
			x: point.x + away.x * scale,
			y: point.y + away.y * scale,
			z: point.z + away.z * scale
		};
	} else if (face) {
		// Inside: out through the nearest face.
		const n = face.normal;
		const out = depth + radius;
		target = { x: local.x + n.x * out, y: local.y + n.y * out, z: local.z + n.z * out };
	} else return p;
	const world = rotateVector(b.orientation, target);
	return { x: b.center.x + world.x, y: b.center.y + world.y, z: b.center.z + world.z };
}

/** Moves `p` out of one box to `radius` from its surface; returns p if clear. */
function resolve(b: Box, p: Vec3, radius: number): Vec3 {
	const local = rotateVector(conjugate(b.orientation), {
		x: p.x - b.center.x,
		y: p.y - b.center.y,
		z: p.z - b.center.z
	});
	if (b.cuts) return resolveCut(b, p, local, radius);
	let closest = {
		x: Math.max(-b.half.x, Math.min(b.half.x, local.x)),
		y: Math.max(-b.half.y, Math.min(b.half.y, local.y)),
		z: Math.max(-b.half.z, Math.min(b.half.z, local.z))
	};
	const plane = slopePlane(b);
	// Over a slant (#793): the nearest point is on the slanted face.
	if (plane && dot3(plane.normal, closest) > plane.offset)
		closest = nearestUnderSlope(b, local, plane, b.slope!.axis === 'x' ? 'z' : 'x');
	const cut = chamferCut(b);
	// Outside a chamfered corner (#2111): the nearest point is on that corner's angled face.
	if (pastChamfer(b, closest.x, closest.z))
		closest = { ...onChamfer(b, cut, local.x, local.z), y: closest.y };
	const away = { x: local.x - closest.x, y: local.y - closest.y, z: local.z - closest.z };
	const distance = Math.hypot(away.x, away.y, away.z);
	let target: Vec3;
	if (distance > 0) {
		// Within a micrometre of the surface counts as clear: rounding must not
		// become a contact with a noise normal (#57 review).
		if (distance >= radius - SURFACE_EPSILON) return p;
		const scale = radius / distance;
		target = {
			x: closest.x + away.x * scale,
			y: closest.y + away.y * scale,
			z: closest.z + away.z * scale
		};
	} else {
		// The centre is inside: leave through the nearest face.
		let axis: (typeof AXES)[number] = 'x';
		for (const a of AXES) {
			if (b.half[a] - Math.abs(local[a]) < b.half[axis] - Math.abs(local[axis])) axis = a;
		}
		target = { ...local };
		target[axis] = (local[axis] < 0 ? -1 : 1) * (b.half[axis] + radius);
		// Or out through the slant, if that is nearer (#793).
		let bestDist = b.half[axis] - Math.abs(local[axis]);
		if (plane) {
			const under = plane.offset - dot3(plane.normal, local);
			if (under < bestDist) {
				bestDist = under;
				const n = plane.normal;
				target = {
					x: local.x + n.x * (under + radius),
					y: local.y + n.y * (under + radius),
					z: local.z + n.z * (under + radius)
				};
			}
		}
		// Or out through the nearest chamfered corner (#2111).
		if (cut > 0) {
			const under =
				(b.half.x + b.half.z - cut - Math.abs(local.x) - Math.abs(local.z)) * Math.SQRT1_2;
			if (under < bestDist) {
				const sx = local.x < 0 ? -1 : 1;
				const sz = local.z < 0 ? -1 : 1;
				target = {
					x: local.x + sx * Math.SQRT1_2 * (under + radius),
					y: local.y,
					z: local.z + sz * Math.SQRT1_2 * (under + radius)
				};
			}
		}
	}
	const world = rotateVector(b.orientation, target);
	return { x: b.center.x + world.x, y: b.center.y + world.y, z: b.center.z + world.z };
}

/**
 * Pushes a sphere at `p` clear of every box. Returns null when it already was.
 */
export function pushOut(boxes: readonly Box[], p: Vec3, radius: number): PushOut | null {
	let position = p;
	for (let pass = 0; pass < PASSES; pass++) {
		const before = position;
		for (const b of boxes) position = resolve(b, position, radius);
		if (before === position) break;
	}
	if (position === p) return null;
	const d = { x: position.x - p.x, y: position.y - p.y, z: position.z - p.z };
	const depth = Math.hypot(d.x, d.y, d.z);
	if (depth < SURFACE_EPSILON) return null;
	return {
		position: tidy(position),
		normal: tidy({ x: d.x / depth, y: d.y / depth, z: d.z / depth }),
		depth
	};
}

/**
 * Whether the straight way `from` → `to` goes into any box it did not begin in
 * (#2930): what a push must never do to a body's middle. The SDF-1's hull is
 * thin plates with nothing behind them, so past one the next push only drives
 * it farther in. A body found inside a box may still be pushed out of it.
 */
function enters(boxes: readonly Box[], from: Vec3, to: Vec3): boolean {
	const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
	const length = Math.hypot(d.x, d.y, d.z);
	if (length === 0) return false;
	const way = { x: d.x / length, y: d.y / length, z: d.z / length };
	return boxes.some((b) => {
		const at = rayBox(b, from, way, length);
		return at !== null && at > 0;
	});
}

/**
 * Moves a sphere from `from` to `to`, resolving against the boxes in substeps
 * no longer than half its radius. A centre that moves at most a radius per
 * substep cannot cross the middle of any box from outside, so the push always
 * goes back the way it came: no tunnelling at any speed. Where several boxes'
 * pushes would add up to carry it through one, it stays where it was (#2930).
 * Motion along the surface survives each push, which is what makes the sphere
 * slide.
 */
export function sweep(boxes: readonly Box[], from: Vec3, to: Vec3, radius: number): Sweep {
	const delta = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
	const steps = Math.max(1, Math.ceil(Math.hypot(delta.x, delta.y, delta.z) / (radius / 2)));
	const moving = delta.x !== 0 || delta.y !== 0 || delta.z !== 0;
	let position = from;
	const pushed = { x: 0, y: 0, z: 0 };
	for (let i = 0; i < steps; i++) {
		// Each substep carries the moves so far, so earlier pushes are kept.
		const next = {
			x: position.x + delta.x / steps,
			y: position.y + delta.y / steps,
			z: position.z + delta.z / steps
		};
		const hit = pushOut(boxes, next, radius);
		if (!hit) {
			position = next;
			continue;
		}
		const stays = enters(boxes, position, hit.position);
		if (!stays) position = hit.position;
		// Held in place, it still touched: at rest, by the push it was spared.
		const to = stays && !moving ? hit.position : position;
		pushed.x += to.x - next.x;
		pushed.y += to.y - next.y;
		pushed.z += to.z - next.z;
	}
	const length = Math.hypot(pushed.x, pushed.y, pushed.z);
	if (length === 0) return { position: to, normal: null };
	return {
		position: tidy(position),
		normal: tidy({ x: pushed.x / length, y: pushed.y / length, z: pushed.z / length })
	};
}

/** A sphere carried by a moving body, placed in the body's own frame (nose +Z, up +Y). */
export interface Ball {
	readonly at: Vec3;
	readonly radius: number;
}

/** A body made of balls: the fighter's shape (#721, core/collision/fighterShape). */
export type Shape = readonly Ball[];

export interface ShapeSweep extends Sweep {
	/** Where the shape last touched a box, on the touching ball's surface; null if it touched none. */
	touch: Vec3 | null;
}

/** How far from the body's origin any of its balls reaches, metres. */
export function shapeReach(shape: Shape): number {
	let reach = 0;
	for (const b of shape) reach = Math.max(reach, Math.hypot(b.at.x, b.at.y, b.at.z) + b.radius);
	return reach;
}

/** How far the shape, turned by `orientation`, reaches along each world axis from its origin. */
export function shapeExtent(shape: Shape, orientation: Quat): Vec3 {
	const out = { x: 0, y: 0, z: 0 };
	for (const b of shape) {
		const at = rotateVector(orientation, b.at);
		for (const a of AXES) out[a] = Math.max(out[a], Math.abs(at[a]) + b.radius);
	}
	return out;
}

/** The distance from `p` to the segment from `a` to `b`. */
function toSegment(p: Vec3, a: Vec3, b: Vec3): number {
	const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
	const dd = d.x * d.x + d.y * d.y + d.z * d.z;
	const t =
		dd > 0
			? Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y + (p.z - a.z) * d.z) / dd))
			: 0;
	return Math.hypot(p.x - a.x - d.x * t, p.y - a.y - d.y * t, p.z - a.z - d.z * t);
}

/**
 * The push that brings a ball back out of a thin box it has swung into or past,
 * on the side the body's `middle` is, or null when no thin box stands between
 * them (#2930). A turn can carry a wing halfway through a plate a metre thick
 * or beyond; out of the plate's nearest face it would then go on inward, and
 * take the body with it. A thick box's nearest face is the one it came in by.
 */
function pullBack(boxes: readonly Box[], middle: Vec3, ball: Vec3, radius: number): PushOut | null {
	const d = { x: middle.x - ball.x, y: middle.y - ball.y, z: middle.z - ball.z };
	const length = Math.hypot(d.x, d.y, d.z);
	if (length === 0) return null;
	const back = { x: d.x / length, y: d.y / length, z: d.z / length };
	let out: { readonly distance: number; readonly normal: Vec3 } | null = null;
	for (const b of boxes) {
		if (!b.cuts && Math.min(b.half.x, b.half.y, b.half.z) >= radius) continue;
		if (rayBox(b, ball, back, length) === null) continue;
		const exit = rayBoxExit(b, ball, back);
		if (exit && exit.distance < length && exit.distance > (out?.distance ?? 0)) out = exit;
	}
	if (!out) return null;
	const { normal } = out;
	const depth = out.distance * dot3(back, normal) + radius;
	return {
		position: {
			x: ball.x + normal.x * depth,
			y: ball.y + normal.y * depth,
			z: ball.z + normal.z * depth
		},
		normal,
		depth
	};
}

/**
 * `sweep` for a body of several balls held at `orientation` (#721): the body's
 * origin moves from `from` to `to` in substeps no longer than half its smallest
 * ball's radius, and every ball that ends a substep inside a box pushes the
 * whole body out with it. A ball that has swung past a thin plate is brought back
 * to the origin's side of it, and a substep that would still carry the origin
 * through a box is not taken: the body stays where it was (#2930). Only boxes
 * the path comes within reach of are looked at: a box's bounding sphere against
 * the path, worked out every call, so a box moved in place (a ruin sinking,
 * #581) is never missed.
 */
export function sweepShape(
	boxes: readonly Box[],
	from: Vec3,
	to: Vec3,
	orientation: Quat,
	shape: Shape
): ShapeSweep {
	const reach = shapeReach(shape);
	const near = boxes.filter(
		(b) => toSegment(b.center, from, to) < Math.hypot(b.half.x, b.half.y, b.half.z) + reach
	);
	if (!near.length) return { position: to, normal: null, touch: null };
	const offsets = shape.map((b) => rotateVector(orientation, b.at));
	let smallest = Infinity;
	for (const b of shape) smallest = Math.min(smallest, b.radius);
	const delta = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
	const steps = Math.max(1, Math.ceil(Math.hypot(delta.x, delta.y, delta.z) / (smallest / 2)));
	let position = from;
	let touch: Vec3 | null = null;
	const pushed = { x: 0, y: 0, z: 0 };
	for (let i = 0; i < steps; i++) {
		const free = {
			x: position.x + delta.x / steps,
			y: position.y + delta.y / steps,
			z: position.z + delta.z / steps
		};
		let next = free;
		for (let pass = 0; pass < PASSES; pass++) {
			let moved = false;
			for (let k = 0; k < shape.length; k++) {
				const o = offsets[k]!;
				const r = shape[k]!.radius;
				const ball = { x: next.x + o.x, y: next.y + o.y, z: next.z + o.z };
				const touching = pushOut(near, ball, r);
				if (!touching) continue;
				const hit = pullBack(near, next, ball, r) ?? touching;
				moved = true;
				next = {
					x: next.x + hit.position.x - ball.x,
					y: next.y + hit.position.y - ball.y,
					z: next.z + hit.position.z - ball.z
				};
				touch = {
					x: hit.position.x - hit.normal.x * r,
					y: hit.position.y - hit.normal.y * r,
					z: hit.position.z - hit.normal.z * r
				};
			}
			if (!moved) break;
		}
		if (next !== free && enters(near, position, next)) next = position;
		pushed.x += next.x - free.x;
		pushed.y += next.y - free.y;
		pushed.z += next.z - free.z;
		position = next;
	}
	const length = Math.hypot(pushed.x, pushed.y, pushed.z);
	if (length < SURFACE_EPSILON) return { position: to, normal: null, touch: null };
	return {
		position: tidy(position),
		normal: tidy({ x: pushed.x / length, y: pushed.y / length, z: pushed.z / length }),
		touch: touch && tidy(touch)
	};
}

/** An axis-aligned box, world space. */
export interface Bounds {
	min: Vec3;
	max: Vec3;
}

/** The axis-aligned box around every proxy. Proxies are fixed, so build it once. */
export function bounds(boxes: readonly Box[]): Bounds {
	const min = { x: Infinity, y: Infinity, z: Infinity };
	const max = { x: -Infinity, y: -Infinity, z: -Infinity };
	for (const b of boxes) {
		// A box's reach along a world axis is the sum of its half-sizes projected onto it.
		const ax = rotateVector(b.orientation, { x: b.half.x, y: 0, z: 0 });
		const ay = rotateVector(b.orientation, { x: 0, y: b.half.y, z: 0 });
		const az = rotateVector(b.orientation, { x: 0, y: 0, z: b.half.z });
		for (const a of AXES) {
			const reach = Math.abs(ax[a]) + Math.abs(ay[a]) + Math.abs(az[a]);
			min[a] = Math.min(min[a], b.center[a] - reach);
			max[a] = Math.max(max[a], b.center[a] + reach);
		}
	}
	return { min, max };
}

/** Slack beyond the radius for the rounding of sweep's substeps, metres. */
const CLEAR_MARGIN = 1;

/**
 * True when a sphere moving from `from` to `to` stays more than `radius` from
 * the bounds the whole way, so `sweep` would find nothing. A cheap test to run
 * first: far from the ship it saves every substep's allocations.
 */
export function clearOf(b: Bounds, from: Vec3, to: Vec3, radius: number): boolean {
	const pad = radius + CLEAR_MARGIN;
	return AXES.some(
		(a) => Math.max(from[a], to[a]) < b.min[a] - pad || Math.min(from[a], to[a]) > b.max[a] + pad
	);
}

/**
 * How far along a ray (`direction` a unit vector) it first meets any box, up
 * to `maxDistance`; null if it meets none. A ray starting inside a box meets
 * it at 0. The gun's rounds (#220) fly these.
 */
export function raycast(
	boxes: readonly Box[],
	origin: Vec3,
	direction: Vec3,
	maxDistance: number
): number | null {
	let nearest = maxDistance;
	let found = false;
	for (const b of boxes) {
		const near = rayBox(b, origin, direction, nearest);
		if (near !== null) {
			nearest = near;
			found = true;
		}
	}
	return found ? nearest : null;
}

/**
 * How far along a ray (`direction` a unit vector) it first meets one box, up
 * to `maxDistance`; null if it misses it within that. Inside the box is 0.
 * `raycast` over one box, and what core/world/occlusion walks its grid with.
 */
export function rayBox(b: Box, origin: Vec3, direction: Vec3, maxDistance: number): number | null {
	const inverse = conjugate(b.orientation);
	const o = rotateVector(inverse, {
		x: origin.x - b.center.x,
		y: origin.y - b.center.y,
		z: origin.z - b.center.z
	});
	const d = rotateVector(inverse, direction);
	let near = 0;
	let far = maxDistance;
	for (const a of AXES) {
		const h = b.half[a];
		if (Math.abs(d[a]) < 1e-12) {
			if (o[a] < -h || o[a] > h) return null;
			continue;
		}
		let t0 = (-h - o[a]) / d[a];
		let t1 = (h - o[a]) / d[a];
		if (t0 > t1) [t0, t1] = [t1, t0];
		if (t0 > near) near = t0;
		if (t1 < far) far = t1;
		if (near > far) return null;
	}
	const plane = slopePlane(b);
	if (plane) {
		const [lo, hi] = underSlope(plane, o, d);
		near = Math.max(near, lo);
		far = Math.min(far, hi);
		if (near > far) return null;
	}
	const cut = chamferCut(b);
	if (cut > 0) {
		const offset = (b.half.x + b.half.z - cut) * Math.SQRT1_2;
		for (const normal of CHAMFER_NORMALS) {
			const [lo, hi] = underSlope({ normal, offset }, o, d);
			near = Math.max(near, lo);
			far = Math.min(far, hi);
			if (near > far) return null;
		}
	}
	for (const plane of b.cuts ?? []) {
		const [lo, hi] = underSlope(plane, o, d);
		near = Math.max(near, lo);
		far = Math.min(far, hi);
		if (near > far) return null;
	}
	return near <= maxDistance ? near : null;
}

/**
 * Where a ray starting inside (or on the entry face of) `b` leaves it along
 * unit `direction`: the distance to the exit face and that face's outward
 * world normal, or null if the ray does not pass through `b`.
 */
export function rayBoxExit(
	b: Box,
	origin: Vec3,
	direction: Vec3
): { readonly distance: number; readonly normal: Vec3 } | null {
	const inverse = conjugate(b.orientation);
	const o = rotateVector(inverse, {
		x: origin.x - b.center.x,
		y: origin.y - b.center.y,
		z: origin.z - b.center.z
	});
	const d = rotateVector(inverse, direction);
	let near = -Infinity;
	let far = Infinity;
	let exitNormal: Vec3 | null = null;
	for (const a of AXES) {
		const h = b.half[a];
		if (Math.abs(d[a]) < 1e-12) {
			if (o[a] < -h - SURFACE_EPSILON || o[a] > h + SURFACE_EPSILON) return null;
			continue;
		}
		const inv = 1 / d[a];
		let t0 = (-h - o[a]) * inv;
		let t1 = (h - o[a]) * inv;
		let sign: -1 | 1 = 1;
		if (t0 > t1) {
			[t0, t1] = [t1, t0];
			sign = -1;
		}
		if (t0 > near) near = t0;
		if (t1 < far) {
			far = t1;
			exitNormal = { x: 0, y: 0, z: 0 };
			exitNormal[a] = sign;
		}
		if (near > far + SURFACE_EPSILON) return null;
	}
	const plane = slopePlane(b);
	if (plane) {
		const [lo, hi] = underSlope(plane, o, d);
		if (lo > near) near = lo;
		if (hi < far) {
			far = hi;
			exitNormal = plane.normal;
		}
		if (near > far + SURFACE_EPSILON) return null;
	}
	const cut = chamferCut(b);
	if (cut > 0) {
		const offset = (b.half.x + b.half.z - cut) * Math.SQRT1_2;
		for (const normal of CHAMFER_NORMALS) {
			const [lo, hi] = underSlope({ normal, offset }, o, d);
			if (lo > near) near = lo;
			if (hi < far) {
				far = hi;
				exitNormal = normal;
			}
			if (near > far + SURFACE_EPSILON) return null;
		}
	}
	for (const plane of b.cuts ?? []) {
		const [lo, hi] = underSlope(plane, o, d);
		if (lo > near) near = lo;
		if (hi < far) {
			far = hi;
			exitNormal = plane.normal;
		}
		if (near > far + SURFACE_EPSILON) return null;
	}
	if (!exitNormal || !Number.isFinite(far) || far < 0) return null;
	return { distance: far, normal: rotateVector(b.orientation, exitNormal) };
}
