/**
 * Each park's and plaza's plan (#2274): what makes it read as laid out from
 * above, not dropped. A park is a lawn cut by four paths, one from each corner
 * (where the street crossings land) to a paved court in the middle, the
 * landmark on it (core/city/landmarks); its trees line those paths and shade
 * two groups of tables beside the court, and benches face the court and the
 * paths, so each lawn between them is left open. A plaza is paving round a
 * central green, the green quartered by a cross of paths meeting at the court;
 * its planters (or a courtyard's trees) stand at the green's corners and the
 * ends of its axis, tables grouped beside each, benches round the green
 * facing it.
 *
 * Pure geometry of the place's rectangle: core/city/layout stands its trees
 * and planters on `plantings` (the same draws spent, so nothing else moves),
 * core/city/ground lays `lawns`, core/city/dressing sets out `seats`.
 * Engine-free.
 */
import type { Rect } from './layout';
import type { XZ } from './ways';

/** A place narrower than this either way keeps no plan: the forecourt strips. */
export const PLAN_MIN = 30;
/** A park's paths, corner to court, metres wide. */
export const PARK_PATH = 5;
/** How far in from a park path's edge its benches stand, metres: past the lawn's stepped foot ground. */
const LAWN_EDGE = 3;
/** A plaza's cross of paths through its green, metres wide. */
export const PLAZA_PATH = 4;

export interface Seat {
	readonly kind: 'bench' | 'table';
	readonly x: number;
	readonly z: number;
	/** The way it faces on plan, a unit vector (dressing `facing`). */
	readonly face: readonly [number, number];
	/** Dropped on low power: the second and later table of a group. */
	readonly spare?: boolean;
}

export interface ParkPlan {
	readonly kind: 'park' | 'plaza';
	readonly area: Rect;
	readonly centre: XZ;
	/** The paved middle the landmark stands on: none in a plaza too small for a green. */
	readonly court: Rect | null;
	/** The lawn, in convex pieces between the paths (a plaza's green). */
	readonly lawns: readonly (readonly XZ[])[];
	/** Where the trees or planters stand, in the order they fill: the first few shape it most. */
	readonly plantings: readonly XZ[];
	readonly seats: readonly Seat[];
	/** Trees the dressing plants on a plaza's green (none in a park: its own stand on `plantings`), lining its long edges. */
	readonly greenTrees: readonly XZ[];
}

export interface PlanOptions {
	/** A plaza's plantings are the shell's planters (core/city/solids, up to 4.8 m a side from the middle), not trees. */
	readonly planters?: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A rect's corners as a convex polygon, anticlockwise on plan. */
const square = (r: Rect): XZ[] => [
	[r.x0, r.z0],
	[r.x1, r.z0],
	[r.x1, r.z1],
	[r.x0, r.z1]
];

/** The polygon's part where `side(p)` >= 0 (Sutherland-Hodgman). */
function clipSide(poly: readonly XZ[], side: (p: XZ) => number): XZ[] {
	const out: XZ[] = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i]!,
			b = poly[(i + 1) % poly.length]!;
		const sa = side(a),
			sb = side(b);
		if (sa >= 0) out.push(a);
		if (sa >= 0 !== sb >= 0) {
			const t = sa / (sa - sb);
			out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
		}
	}
	return out;
}

/** Inside a convex polygon, at least `pad` metres in from every edge. */
function insideBy(poly: readonly XZ[], x: number, z: number, pad: number): boolean {
	let sign = 0;
	for (let i = 0; i < poly.length; i++) {
		const [ax, az] = poly[i]!,
			[bx, bz] = poly[(i + 1) % poly.length]!;
		const c = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / Math.hypot(bx - ax, bz - az);
		const s = Math.sign(c);
		if (Math.abs(c) < pad || (sign && s !== sign)) return false;
		sign = s;
	}
	return true;
}

/** The plan of a park or plaza on `area`, or null for one too narrow for any. */
export function parkPlan(
	area: Rect,
	kind: 'park' | 'plaza',
	options: PlanOptions = {}
): ParkPlan | null {
	const w = area.x1 - area.x0,
		d = area.z1 - area.z0;
	if (w < PLAN_MIN || d < PLAN_MIN) return null;
	return kind === 'park' ? park(area) : plaza(area, options.planters ?? false);
}

/** The `i`th of `n` plantings: its slot, or, past the plan's slots, the middle (none should be). */
export function plantingAt(plan: ParkPlan, i: number): XZ {
	return plan.plantings[i] ?? plan.centre;
}

function park(area: Rect): ParkPlan {
	const w = area.x1 - area.x0,
		d = area.z1 - area.z0;
	const cx = (area.x0 + area.x1) / 2,
		cz = (area.z0 + area.z1) / 2;
	const c = clamp(0.34 * Math.min(w, d), 22, 30);
	const court: Rect = { x0: cx - c / 2, x1: cx + c / 2, z0: cz - c / 2, z1: cz + c / 2 };
	const h = PARK_PATH / 2;
	// The four paths: from each corner of the park to the court's corner on its side.
	const paths = ([-1, 1] as const).flatMap((sx) =>
		([-1, 1] as const).map((sz) => {
			const a: XZ = [sx < 0 ? area.x0 : area.x1, sz < 0 ? area.z0 : area.z1];
			const b: XZ = [sx < 0 ? court.x0 : court.x1, sz < 0 ? court.z0 : court.z1];
			const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
			const u: XZ = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
			return { sx, sz, a, b, u, len };
		})
	);
	type Path = (typeof paths)[number];
	/** Signed distance from a path's middle line, + toward the lawn on the side `toward` points. */
	const off = (p: Path, q: XZ, toward: XZ) => {
		const n: XZ = [-p.u[1], p.u[0]];
		const s = Math.sign(n[0] * toward[0] + n[1] * toward[1]) || 1;
		return s * (n[0] * (q[0] - p.a[0]) + n[1] * (q[1] - p.a[1]));
	};
	// Each lawn: the park between two neighbouring paths, outside the court, clear of both paths.
	const sides: { toward: XZ; ps: Path[]; edge: (q: XZ) => number }[] = [
		{ toward: [0, 1], ps: paths.filter((p) => p.sz > 0), edge: (q) => q[1] - court.z1 },
		{ toward: [0, -1], ps: paths.filter((p) => p.sz < 0), edge: (q) => court.z0 - q[1] },
		{ toward: [1, 0], ps: paths.filter((p) => p.sx > 0), edge: (q) => q[0] - court.x1 },
		{ toward: [-1, 0], ps: paths.filter((p) => p.sx < 0), edge: (q) => court.x0 - q[0] }
	];
	const lawns = sides
		.map((s) => {
			let poly: XZ[] = clipSide(square(area), s.edge);
			for (const p of s.ps) {
				// Toward the lawn: away from the other path on this side, across this one.
				const inward: XZ = s.toward[0] ? [0, -p.sz] : [-p.sx, 0];
				poly = clipSide(poly, (q) => off(p, q, inward) - h);
			}
			return poly;
		})
		.filter((p) => p.length >= 3);
	// Trees: first a shade tree each side of the court, over its tables; then
	// along the paths, a tree each side of all four at once, so it stays square.
	const shadeGap = 11;
	const plantings: XZ[] = [
		[court.x0 - shadeGap, cz],
		[court.x1 + shadeGap, cz]
	];
	const lining = h + 3;
	for (const f of [0.3, 0.65, 0.47, 0.82, 0.15, 0.56, 0.74, 0.38, 0.9, 0.22])
		for (const across of ['z', 'x'] as const)
			for (const p of paths) {
				const toward: XZ = across === 'z' ? [0, -p.sz] : [-p.sx, 0];
				const n: XZ = [-p.u[1], p.u[0]];
				const s = Math.sign(n[0] * toward[0] + n[1] * toward[1]) || 1;
				const at = f * p.len;
				plantings.push([
					p.a[0] + p.u[0] * at + s * n[0] * lining,
					p.a[1] + p.u[1] * at + s * n[1] * lining
				]);
			}
	// None out over a path or the sidewalk: a slot near a corner can fall there.
	const planted = plantings.filter(([x, z]) => lawns.some((l) => insideBy(l, x, z, 1.5)));
	const seats: Seat[] = [];
	// Benches round the court, two a side, facing the landmark.
	const inset = 1.4;
	for (const k of [-1, 1]) {
		const along = (k * c) / 4;
		seats.push(
			{ kind: 'bench', x: cx + along, z: court.z1 - inset, face: [0, -1] },
			{ kind: 'bench', x: cx + along, z: court.z0 + inset, face: [0, 1] },
			{ kind: 'bench', x: court.x1 - inset, z: cz + along, face: [-1, 0] },
			{ kind: 'bench', x: court.x0 + inset, z: cz + along, face: [1, 0] }
		);
	}
	// A group of tables round each shade tree.
	for (const [tx, tz] of planted.slice(0, 2)) {
		const out = Math.sign(tx - cx);
		[0.5, 1.17, 1.83].forEach((t, i) => {
			const a = Math.PI * t + (out > 0 ? Math.PI : 0);
			const r = 4.6;
			seats.push({
				kind: 'table',
				x: tx + Math.cos(a) * r,
				z: tz + Math.sin(a) * r,
				face: [-Math.cos(a), -Math.sin(a)],
				...(i ? { spare: true } : {})
			});
		});
	}
	// Benches along each path at its middle, either side, facing it.
	for (const p of paths)
		for (const s of [-1, 1]) {
			const n: XZ = [-p.u[1] * s, p.u[0] * s];
			const at = 0.56 * p.len;
			// In past the lawn's diagonal edge as the pilot's ground lays it (2 m strips,
			// core/city/ground slabBoxes, each as narrow as its narrower edge), so the
			// bench stands on the lawn it is drawn on, never at the path's height under it.
			const off = h + LAWN_EDGE;
			seats.push({
				kind: 'bench',
				x: p.a[0] + p.u[0] * at + n[0] * off,
				z: p.a[1] + p.u[1] * at + n[1] * off,
				face: [-n[0], -n[1]]
			});
		}
	return {
		kind: 'park',
		area,
		centre: [cx, cz],
		court,
		lawns,
		plantings: planted,
		seats,
		greenTrees: []
	};
}

function plaza(area: Rect, planters: boolean): ParkPlan {
	const w = area.x1 - area.x0,
		d = area.z1 - area.z0;
	const cx = (area.x0 + area.x1) / 2,
		cz = (area.z0 + area.z1) / 2;
	// The paving round the green: room for the planters and their tables.
	const ring = clamp(0.25 * Math.min(w, d), planters ? 12 : 8, 18);
	const green: Rect = {
		x0: area.x0 + ring,
		x1: area.x1 - ring,
		z0: area.z0 + ring,
		z1: area.z1 - ring
	};
	const gw = green.x1 - green.x0,
		gd = green.z1 - green.z0;
	const hasGreen = gw >= 20 && gd >= 20;
	const lawns: XZ[][] = [];
	let court: Rect | null = null;
	if (hasGreen) {
		const h = PLAZA_PATH / 2;
		const c = Math.max(clamp(0.4 * Math.min(gw, gd), 14, 22), 2 * h);
		court = { x0: cx - c / 2, x1: cx + c / 2, z0: cz - c / 2, z1: cz + c / 2 };
		// Each quarter of the green, less the court's corner: an L in two rects.
		for (const sx of [-1, 1])
			for (const sz of [-1, 1]) {
				const ox = sx < 0 ? green.x0 : green.x1,
					oz = sz < 0 ? green.z0 : green.z1;
				const rect = (xa: number, xb: number, za: number, zb: number) =>
					lawns.push(
						square({
							x0: Math.min(xa, xb),
							x1: Math.max(xa, xb),
							z0: Math.min(za, zb),
							z1: Math.max(za, zb)
						})
					);
				rect(cx + (sx * c) / 2, ox, cz + sz * h, oz);
				rect(cx + sx * h, cx + (sx * c) / 2, cz + (sz * c) / 2, oz);
			}
	}
	// The plantings: at the green's four corners, out in the paving, then at
	// the two ends of its long axis, then along its long sides.
	const box = hasGreen ? green : { x0: cx - w / 4, x1: cx + w / 4, z0: cz - d / 4, z1: cz + d / 4 };
	const out = hasGreen ? ring / 2 : 0;
	const plantings: XZ[] = [];
	const corners: { at: XZ; sx: number; sz: number }[] = [];
	for (const [sx, sz] of [
		[-1, -1],
		[1, 1],
		[1, -1],
		[-1, 1]
	] as const) {
		const at: XZ = [(sx < 0 ? box.x0 : box.x1) + sx * out, (sz < 0 ? box.z0 : box.z1) + sz * out];
		plantings.push(at);
		corners.push({ at, sx, sz });
	}
	const long = w >= d;
	const ends: XZ[] = long
		? [
				[box.x0 - out, cz],
				[box.x1 + out, cz]
			]
		: [
				[cx, box.z0 - out],
				[cx, box.z1 + out]
			];
	plantings.push(...ends);
	for (const f of [0.25, 0.75, 0.5])
		for (const s of [-1, 1])
			plantings.push(
				long
					? [box.x0 + f * (box.x1 - box.x0), s < 0 ? box.z0 - out : box.z1 + out]
					: [s < 0 ? box.x0 - out : box.x1 + out, box.z0 + f * (box.z1 - box.z0)]
			);
	const seats: Seat[] = [];
	// Two tables beside each corner planting, along the green's two edges there: shaded, grouped.
	const by = planters ? 7 : 3.6;
	for (const { at, sx, sz } of corners) {
		seats.push(
			{ kind: 'table', x: at[0] - sx * by, z: at[1], face: [sx, 0] },
			{ kind: 'table', x: at[0], z: at[1] - sz * by, face: [0, sz], spare: true }
		);
	}
	// Benches round the green, on the paving at its edge, facing in.
	if (hasGreen) {
		const gap = 1.6;
		for (const f of [0.25, 0.75]) {
			const x = green.x0 + f * gw,
				z = green.z0 + f * gd;
			seats.push(
				{ kind: 'bench', x, z: green.z1 + gap, face: [0, -1] },
				{ kind: 'bench', x, z: green.z0 - gap, face: [0, 1] },
				{ kind: 'bench', x: green.x1 + gap, z, face: [-1, 0] },
				{ kind: 'bench', x: green.x0 - gap, z, face: [1, 0] }
			);
		}
	}
	// A row of trees down each long edge of the green, just in on the lawn, the
	// cross's paths and the benches' spots left open: the green's edge drawn.
	const greenTrees: XZ[] = [];
	if (hasGreen && court) {
		const inLawn = 3;
		const half = (court.x1 - court.x0) / 2;
		const span = long ? gw : gd;
		const lo = long ? green.x0 : green.z0;
		const mid = long ? cx : cz;
		const benches = [0.25, 0.75].map((f) => lo + f * span);
		const n = Math.floor((span / 2 - half - 6) / 11);
		for (let k = 0; k <= n; k++) {
			const t = 4 + (k * (span / 2 - half - 8)) / Math.max(1, n);
			for (const a of [lo + t, 2 * mid - (lo + t)]) {
				if (benches.some((b) => Math.abs(b - a) < 4)) continue;
				for (const edge of long
					? [green.z0 + inLawn, green.z1 - inLawn]
					: [green.x0 + inLawn, green.x1 - inLawn])
					greenTrees.push(long ? [a, edge] : [edge, a]);
			}
		}
	}
	return { kind: 'plaza', area, centre: [cx, cz], court, lawns, plantings, seats, greenTrees };
}
