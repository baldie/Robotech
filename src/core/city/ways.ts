/**
 * The streets that are not the grid (#664): any street whose centre line is
 * not an axis, as a polyline, and the pieces of the grid built over.
 *
 * The grid (`CityLayout.streets`) stays what it was: whole lines along x or z,
 * perimeter to perimeter, which a dozen readers lay their blocks out from.
 * Everything else is a `Way`: a centre line of any number of straight pieces,
 * so a straight avenue is two points and a curve (#672) is its points close
 * together. Each reader that cares where the road is asks here (`onWay`,
 * `inMedian`, `closedAt`) rather than reading the grid alone, and the ground
 * (core/city/ground) cuts the blocks' paving to a way's kerbs with `clipRect`.
 *
 * Closures are grid streets built over: a superblock (#664) merges blocks
 * across a cross street, and the piece of that street between them is gone,
 * its ends a T against the superblock. The street stays in the grid, so the
 * grid's lines and blocks do not move; what stood in the closure is the
 * superblock's.
 *
 * Engine-free. The frame is the city's: x along the hold, z across, a way's
 * heading a yaw about +y (0 = +z), as a prop's; `across` is measured along the
 * heading's local +x, (cos yaw, -sin yaw), which is the render's own place
 * transform, so paint laid in a way's frame lands where these say.
 */
import { quadMeets, type CityLayout, type Rect, type Way } from './layout';
import { hullOverlaps, inHull } from './hull';

/** A point on plan. */
export type XZ = readonly [number, number];

/** One straight piece of a way's centre line. */
export interface WaySegment {
	readonly ax: number;
	readonly az: number;
	readonly bx: number;
	readonly bz: number;
	/** Unit direction a -> b. */
	readonly ux: number;
	readonly uz: number;
	readonly length: number;
	/** How far along the way its start is. */
	readonly start: number;
	/** Its heading about +y (0 = +z), as a prop's yaw. */
	readonly yaw: number;
}

const known = new WeakMap<Way, readonly WaySegment[]>();

/** A way's centre line, piece by piece. */
export function segments(way: Way): readonly WaySegment[] {
	const got = known.get(way);
	if (got) return got;
	const out: WaySegment[] = [];
	let start = 0;
	for (let i = 0; i + 1 < way.path.length; i++) {
		const a = way.path[i]!,
			b = way.path[i + 1]!;
		const length = Math.hypot(b.x - a.x, b.z - a.z);
		if (length < 1e-6) continue;
		const ux = (b.x - a.x) / length,
			uz = (b.z - a.z) / length;
		out.push({
			ax: a.x,
			az: a.z,
			bx: b.x,
			bz: b.z,
			ux,
			uz,
			length,
			start,
			yaw: Math.atan2(ux, uz)
		});
		start += length;
	}
	known.set(way, out);
	return out;
}

/** A way's whole length along its centre line. */
export function wayLength(way: Way): number {
	const s = segments(way).at(-1);
	return s ? s.start + s.length : 0;
}

/** Where a point is in a way's frame: how far along it, how far across (+ to its local +x), on which piece. */
export interface WayPlace {
	readonly along: number;
	readonly across: number;
	readonly segment: WaySegment;
	/** The point is past either end of the centre line. */
	readonly beyond: boolean;
}

/** The nearest place on the way's centre line to (x, z). */
export function locate(way: Way, x: number, z: number): WayPlace | null {
	const list = segments(way);
	const last = list.length - 1;
	// Scalar, one place made at the end (#3113): a city's build asks this tens of thousands of times.
	let best = -1;
	let bestD = Infinity;
	for (let i = 0; i <= last; i++) {
		const s = list[i]!;
		const dx = x - s.ax,
			dz = z - s.az;
		const across = dx * s.uz - dz * s.ux;
		// Its distance is never less than this, so it is no nearer.
		if (Math.abs(across) >= bestD) continue;
		const t = dx * s.ux + dz * s.uz;
		// Past an end the distance is to the end's line across, so a way's end is square.
		const off = pastEnd(t, s.length, i, last)
			? t - Math.max(0, Math.min(s.length, t))
			: t - onPiece(t, s.length, i, last);
		const d = Math.hypot(off, across);
		if (d < bestD) {
			bestD = d;
			best = i;
		}
	}
	const s = list[best];
	if (!s) return null;
	const dx = x - s.ax,
		dz = z - s.az;
	const t = dx * s.ux + dz * s.uz;
	return {
		along: s.start + onPiece(t, s.length, best, last),
		across: dx * s.uz - dz * s.ux,
		segment: s,
		beyond: pastEnd(t, s.length, best, last)
	};
}

/** Is `t` along piece `i` of a way past the way's own start or end? */
const pastEnd = (t: number, length: number, i: number, last: number) =>
	(i === 0 && t < 0) || (i === last && t > length);
/** `t` kept on piece `i`, but free to run past the way's own ends. */
const onPiece = (t: number, length: number, i: number, last: number) =>
	Math.max(i === 0 ? -Infinity : 0, Math.min(i === last ? Infinity : length, t));

/** The point `along` metres down the way, `across` out to its local +x, and the heading there. */
export function pointAt(
	way: Way,
	along: number,
	across = 0
): { x: number; z: number; yaw: number } {
	const list = segments(way);
	const s = list.find((q) => along <= q.start + q.length) ?? list.at(-1)!;
	const t = along - s.start;
	return {
		x: s.ax + s.ux * t + s.uz * across,
		z: s.az + s.uz * t - s.ux * across,
		yaw: s.yaw
	};
}

/** Is (x, z) on the way's road, kerb to kerb, `pad` metres more either side (not past its ends)? */
export function onWay(way: Way, x: number, z: number, pad = 0): boolean {
	const p = locate(way, x, z);
	return !!p && !p.beyond && Math.abs(p.across) <= way.width / 2 + pad;
}

/** Is (x, z) in the way's planted median, `pad` metres more either side, where it is planted? */
export function inMedian(way: Way, x: number, z: number, pad = 0): boolean {
	if (way.median <= 0) return false;
	const p = locate(way, x, z);
	if (!p || p.beyond || Math.abs(p.across) > way.median / 2 + pad) return false;
	return way.medianRuns.some(([a, b]) => p.along >= a - pad && p.along <= b + pad);
}

/** Whether rectangle `r` comes within `half` of the centre line, square-ended (separating axes, piece by piece). */
export function hitsWay(way: Way, r: Rect, half: number): boolean {
	const by = Math.abs(half) + 1e-3;
	for (const s of segments(way)) {
		// Clear of the piece's own box and its half width: most are.
		if (
			r.x0 > Math.max(s.ax, s.bx) + by ||
			r.x1 < Math.min(s.ax, s.bx) - by ||
			r.z0 > Math.max(s.az, s.bz) + by ||
			r.z1 < Math.min(s.az, s.bz) - by
		)
			continue;
		const [a, b, c, d] = band(s, half, 0, s.length) as [XZ, XZ, XZ, XZ];
		if (quadMeets(a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1], r, s.ux, s.uz)) return true;
	}
	return false;
}

/** The corners of a piece's band, `half` either side of its centre line, from `a` to `b` along it. */
export function band(s: WaySegment, half: number, a: number, b: number): XZ[] {
	const at = (t: number, o: number): XZ => [s.ax + s.ux * t + s.uz * o, s.az + s.uz * t - s.ux * o];
	// Wound so the render's quad faces up: see render/city/build polygonSlab.
	return [at(a, -half), at(b, -half), at(b, half), at(a, half)];
}

/** A half-plane: the points p with n . p >= c. */
type Half = readonly [nx: number, nz: number, c: number];

/** Clips a convex polygon to a half-plane (Sutherland-Hodgman, one edge). */
function clip(poly: readonly XZ[], [nx, nz, c]: Half): XZ[] {
	const out: XZ[] = [];
	for (let i = 0; i < poly.length; i++) {
		const p = poly[i]!,
			q = poly[(i + 1) % poly.length]!;
		const dp = p[0] * nx + p[1] * nz - c,
			dq = q[0] * nx + q[1] * nz - c;
		if (dp >= 0) out.push(p);
		if (dp >= 0 !== dq >= 0) {
			const t = dp / (dp - dq);
			out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
		}
	}
	return out;
}

/** A convex polygon's area (positive whichever way it winds). */
export function area(poly: readonly XZ[]): number {
	let a = 0;
	for (let i = 0; i < poly.length; i++) {
		const p = poly[i]!,
			q = poly[(i + 1) % poly.length]!;
		a += p[0] * q[1] - q[0] * p[1];
	}
	return Math.abs(a) / 2;
}

/**
 * Rectangle `r` less the band `half` either side of every way's centre line:
 * convex polygons, each wound like `band`'s. Each piece of a way owns the
 * wedge of plan between the bisectors at its joints, and the band is straight
 * there, so every cut is a half-plane and every piece convex: a curve (#672)
 * cuts as cleanly as a straight avenue. Slivers under `min` m^2 are dropped.
 */
export function clipRect(r: Rect, ways: readonly Way[], half: (w: Way) => number, min = 1): XZ[][] {
	return clipPoly(
		[
			[r.x0, r.z0],
			[r.x0, r.z1],
			[r.x1, r.z1],
			[r.x1, r.z0]
		],
		ways,
		half,
		min
	);
}

/** `clipRect` for any convex polygon (#672: the paving the hull's road already cut). */
export function clipPoly(
	poly: readonly XZ[],
	ways: readonly Way[],
	half: (w: Way) => number,
	min = 1
): XZ[][] {
	const r: Rect = {
		x0: Math.min(...poly.map((p) => p[0])),
		x1: Math.max(...poly.map((p) => p[0])),
		z0: Math.min(...poly.map((p) => p[1])),
		z1: Math.max(...poly.map((p) => p[1]))
	};
	let pieces: XZ[][] = [[...poly]];
	for (const way of ways) {
		const h = half(way);
		const list = segments(way);
		if (!list.length || !hitsWay(way, grow(r, 1), h)) continue;
		const next: XZ[][] = [];
		for (const piece of pieces) {
			// Before the start and past the end: untouched.
			const s0 = list[0]!,
				sn = list.at(-1)!;
			next.push(clip(piece, [-s0.ux, -s0.uz, -(s0.ax * s0.ux + s0.az * s0.uz)]));
			next.push(clip(piece, [sn.ux, sn.uz, sn.bx * sn.ux + sn.bz * sn.uz]));
			list.forEach((s, i) => {
				// The piece's wedge: after the bisector at its start, before the one at its end.
				let zone = piece;
				if (i === 0) zone = clip(zone, [s.ux, s.uz, s.ax * s.ux + s.az * s.uz]);
				else {
					const p = list[i - 1]!;
					const [nx, nz] = unit(p.ux + s.ux, p.uz + s.uz);
					zone = clip(zone, [nx, nz, s.ax * nx + s.az * nz]);
				}
				if (i === list.length - 1) zone = clip(zone, [-s.ux, -s.uz, -(s.bx * s.ux + s.bz * s.uz)]);
				else {
					const n = list[i + 1]!;
					const [nx, nz] = unit(s.ux + n.ux, s.uz + n.uz);
					zone = clip(zone, [-nx, -nz, -(s.bx * nx + s.bz * nz)]);
				}
				if (zone.length < 3) return;
				// Across is (p - a) . (uz, -ux): either side of the band.
				const c = s.ax * s.uz - s.az * s.ux;
				next.push(clip(zone, [s.uz, -s.ux, c + h]));
				next.push(clip(zone, [-s.uz, s.ux, -c + h]));
			});
		}
		pieces = next.filter((p) => p.length >= 3 && area(p) >= min);
	}
	return pieces;
}

const unit = (x: number, z: number): [number, number] => {
	const l = Math.hypot(x, z) || 1;
	return [x / l, z / l];
};
const grow = (r: Rect, by: number): Rect => ({
	x0: r.x0 - by,
	x1: r.x1 + by,
	z0: r.z0 - by,
	z1: r.z1 + by
});

/**
 * Is (x, z) in a closed piece of the grid (a superblock's), `pad` metres more
 * all round, or inside the hull where it bulges in or rounds a corner (#672)?
 */
export function closedAt(layout: CityLayout, x: number, z: number, pad = 0): boolean {
	if (layout.hull && inHull(layout.hull, x, z, pad)) return true;
	for (const s of layout.superblocks ?? [])
		for (const c of s.closed)
			if (x >= c.x0 - pad && x <= c.x1 + pad && z >= c.z0 - pad && z <= c.z1 + pad) return true;
	return false;
}

/** Does rectangle `r` overlap a closed piece of the grid, or the hull (#672)? */
export function closedRect(layout: CityLayout, r: Rect): boolean {
	if (layout.hull && hullOverlaps(layout.hull, r)) return true;
	return (layout.superblocks ?? []).some((s) =>
		s.closed.some((c) => c.x0 < r.x1 && r.x0 < c.x1 && c.z0 < r.z1 && r.z0 < c.z1)
	);
}

/**
 * Is (x, z) street a car or a lift can stand on, `pad` metres clear: not in a
 * way's planted median, not in a closed piece of the grid. The grid's own
 * streets and the ways' carriageways are; the blocks are the caller's.
 */
export function openRoad(layout: CityLayout, x: number, z: number, pad = 0): boolean {
	if (closedAt(layout, x, z, pad)) return false;
	return !(layout.ways ?? []).some((w) => inMedian(w, x, z, pad));
}

/** Is (x, z) on any way's road, `pad` metres more either side? */
export function onAnyWay(layout: CityLayout, x: number, z: number, pad = 0): boolean {
	return (layout.ways ?? []).some((w) => onWay(w, x, z, pad));
}

/**
 * The stretch of a grid street (`axis`, `at`, `half` its half width) a way's
 * road covers, `pad` more each end, as [from, to] along the street, or null
 * where it does not cross. Straight pieces only cross a line once; a curve
 * may cross it more than once, each its own stretch.
 */
export function wayCrossings(
	way: Way,
	axis: 'x' | 'z',
	at: number,
	half: number,
	pad = 0
): [number, number][] {
	const out: [number, number][] = [];
	const w = way.width / 2 + pad;
	for (const s of segments(way)) {
		// Along the street's axis, the piece's band spans where its edges cross
		// the street's two kerbs: the band's footprint on the street's strip.
		const [ua, ub] = axis === 'x' ? [s.uz, s.ux] : [s.ux, s.uz];
		const [a0, b0] = axis === 'x' ? [s.az, s.ax] : [s.ax, s.az];
		if (Math.abs(ua) < 1e-6) continue; // runs along the street: no crossing
		const vals: number[] = [];
		for (const line of [at - half, at + half])
			for (const o of [-w, w]) {
				// Offset edge: point = a + u t + n o, n = (uz, -ux) in (x, z).
				const [na, nb] = axis === 'x' ? [-s.ux, s.uz] : [s.uz, -s.ux];
				const t = (line - a0 - na * o) / ua;
				if (t < -w || t > s.length + w) continue;
				vals.push(b0 + ub * t + nb * o);
			}
		if (vals.length) out.push([Math.min(...vals), Math.max(...vals)]);
	}
	return out;
}

/** An edge of the grid's street graph between intersections (i, j) and (i2, j2), as a key. */
export function edgeKey(i: number, j: number, i2: number, j2: number): number {
	const [a, b] = i === i2 ? [i, Math.min(j, j2)] : [Math.min(i, i2), j];
	return ((a * 1024 + b) << 1) | (i === i2 ? 1 : 0);
}

/**
 * The grid's street graph's closed edges (#664): the runs between two
 * intersections a superblock built over, for whatever walks the grid by its
 * intersections (`xs` the streets along z, `zs` those along x, as the
 * walkers keep them). The avenue closes nothing: it crosses the grid. The
 * hull (#672) closes every run any of which it stands in, so a node inside it
 * is left with no way out: the walkers never start from one (`openNodes`).
 */
export function closedEdges(
	layout: CityLayout,
	xs: readonly number[],
	zs: readonly number[]
): ReadonlySet<number> {
	const out = new Set<number>();
	const hull = layout.hull;
	if (!layout.superblocks?.length && !hull) return out;
	// Any of the run in the hull, its face grown 2 m: sampled every 5 m, both ends too.
	const walled = (ax: number, az: number, bx: number, bz: number) => {
		if (!hull) return false;
		const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 5));
		for (let k = 0; k <= n; k++)
			if (inHull(hull, ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, 2)) return true;
		return false;
	};
	for (let i = 0; i < xs.length; i++)
		for (let j = 0; j < zs.length; j++) {
			if (
				j + 1 < zs.length &&
				(closedAt(layout, xs[i]!, (zs[j]! + zs[j + 1]!) / 2) ||
					walled(xs[i]!, zs[j]!, xs[i]!, zs[j + 1]!))
			)
				out.add(edgeKey(i, j, i, j + 1));
			if (
				i + 1 < xs.length &&
				(closedAt(layout, (xs[i]! + xs[i + 1]!) / 2, zs[j]!) ||
					walled(xs[i]!, zs[j]!, xs[i + 1]!, zs[j]!))
			)
				out.add(edgeKey(i, j, i + 1, j));
		}
	return out;
}

/**
 * Whether intersection (i, j) of a grid walker's graph has a run out of it
 * that is not closed: false inside the hull (#672), where every run is.
 */
export function openNode(
	closed: ReadonlySet<number> | undefined,
	xs: readonly number[],
	zs: readonly number[],
	i: number,
	j: number
): boolean {
	if (!closed?.size) return true;
	const open = (i2: number, j2: number) =>
		i2 >= 0 && j2 >= 0 && i2 < xs.length && j2 < zs.length && !closed.has(edgeKey(i, j, i2, j2));
	return open(i - 1, j) || open(i + 1, j) || open(i, j - 1) || open(i, j + 1);
}
