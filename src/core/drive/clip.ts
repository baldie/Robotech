/**
 * Swept 2D corner-clip geometry and tuning for drivable cars (#4576).
 *
 * When a car clips the corner of a parked car, lamp post or tree, discrete
 * end-of-step separating axes depended on where the 60 Hz frame fell: at
 * 30 m/s a step is 0.5 m, so a shallow overlap flipped between a zero-touch
 * sideways slide and a full head-on crash. Swept SAT finds the exact contact
 * point `tau` in [0, 1] and the lateral overlap at contact, then blends the
 * contact normal smoothly from a sideways glance (`u = 0`) to a square-on
 * crash (`u = 1` at half the car's width), independent of sub-step phase.
 *
 * Every number in `CAR_CLIP` is a guess (taste:pacing), logged in Taste.md.
 * Engine-free, as the rest of core.
 */
import type { Box } from '../collision/proxy';

/** Tuning for forgiving car clips and head-on crash cost (#4576). */
export const CAR_CLIP = {
	/**
	 * m/s over `DRIVE.crash` (9) per hit of head-on damage: at a small car's
	 * 30 m/s flat-out speed, `(30 - 9) / 12 = 1.75` of its 3 hits (one leaves
	 * it hurt, two kill it; a parked van costs 2.47, surviving one hit).
	 */
	crashSpan: 12,
	/** Exponent on `1 - (1 - u)^curve` mapping lateral overlap share `u` (0..1) to clip severity (0..1). */
	curve: 1.4,
	/** Tangential scrape slowdown on a car-on-car clip, capped at `scrapeDragMax`. */
	scrapeDrag: 0.25,
	scrapeDragMax: 0.35,
	/** Maximum horizontal half-extent (m) of a tall upright box treated as a post or tree trunk. */
	postHalfMax: 0.7,
	/** Minimum vertical half-extent (m) of a post or tree trunk (excludes kerbs and low steps). */
	postTallMin: 0.4
} as const;

export interface Rect {
	readonly x: number;
	readonly z: number;
	/** Its right (cos, -sin) and its nose (sin, cos). */
	readonly r: { readonly x: number; readonly z: number };
	readonly f: { readonly x: number; readonly z: number };
	readonly hw: number;
	readonly hd: number;
}

/** A footprint on plan: its middle, its heading and its half sizes. */
export function rectOf(x: number, z: number, heading: number, hw: number, hd: number): Rect {
	const c = Math.cos(heading),
		s = Math.sin(heading);
	return { x, z, r: { x: c, z: -s }, f: { x: s, z: c }, hw, hd };
}

/** The rectangle's half-extent along a unit axis. */
export const extent = (a: Rect, ax: number, az: number): number =>
	a.hw * Math.abs(a.r.x * ax + a.r.z * az) + a.hd * Math.abs(a.f.x * ax + a.f.z * az);

/**
 * How two footprints overlap (separating axes): the unit normal pushing `a`
 * out of `b`, and how deep, or null when they do not touch.
 */
export function overlap(a: Rect, b: Rect): { nx: number; nz: number; depth: number } | null {
	const dx = a.x - b.x,
		dz = a.z - b.z;
	let best: { nx: number; nz: number; depth: number } | null = null;
	for (const ax of [a.r, a.f, b.r, b.f]) {
		const gap = Math.abs(dx * ax.x + dz * ax.z) - (extent(a, ax.x, ax.z) + extent(b, ax.x, ax.z));
		if (gap >= 0) return null;
		if (!best || -gap < best.depth) {
			const sign = dx * ax.x + dz * ax.z >= 0 ? 1 : -1;
			best = { nx: ax.x * sign, nz: ax.z * sign, depth: -gap };
		}
	}
	return best;
}

/** Exact first contact of a footprint swept from `was` to `now` against stationary `b`. */
export interface SweptClip {
	/** Fraction of the step at first contact, in [0, 1). */
	readonly tau: number;
	/** Unit normal of the face crossed, pointing out of `b` toward `was`. */
	readonly nEntry: { readonly x: number; readonly z: number };
	/** Unit normal perpendicular to `nEntry`, pointing toward the side `was` is offset to. */
	readonly nSide: { readonly x: number; readonly z: number };
	/** `a`'s center at the instant of first contact (`tau`). */
	readonly hitX: number;
	readonly hitZ: number;
	/** Lateral overlap (m) across `nSide` at first contact. */
	readonly latOverlap: number;
	/** Lateral overlap as a share of `a`'s half-extent across `nSide`, clamped to 0..1. */
	readonly u: number;
	/** Midpoint of the overlapping contact segment on `b`'s struck face. */
	readonly p: { readonly x: number; readonly z: number };
}

/**
 * Continuous 2D SAT sweep of `was` -> `now` against stationary `b` (#4576).
 * Returns null when they do not meet in `[0, 1)`, or when they already
 * overlapped at the start of the step (`tMax < 0`, handled as continuing contact).
 */
export function sweptClip(
	was: Rect,
	now: Rect,
	b: Rect,
	rvx = now.x - was.x,
	rvz = now.z - was.z
): SweptClip | null {
	let tMax = -Infinity;
	let tMin = Infinity;
	let entryAx: { readonly x: number; readonly z: number } | null = null;
	let entrySign = 1;
	for (const ax of [now.r, now.f, b.r, b.f]) {
		const sum = extent(now, ax.x, ax.z) + extent(b, ax.x, ax.z);
		const p0 = (was.x - b.x) * ax.x + (was.z - b.z) * ax.z;
		const p1 = (now.x - b.x) * ax.x + (now.z - b.z) * ax.z;
		const dp = p1 - p0;
		if (Math.abs(dp) < 1e-9) {
			if (Math.abs(p0) >= sum) return null;
			continue;
		}
		const t1 = (-sum - p0) / dp;
		const t2 = (sum - p0) / dp;
		const lo = Math.min(t1, t2);
		const hi = Math.max(t1, t2);
		if (lo > tMax) {
			tMax = lo;
			entryAx = ax;
			entrySign = p0 >= 0 ? 1 : -1;
		}
		tMin = Math.min(tMin, hi);
	}
	if (tMax > tMin || tMin <= 0 || tMax >= 1 || tMax < 0 || !entryAx) return null;
	const tau = tMax;
	const nEntry = { x: entryAx.x * entrySign, z: entryAx.z * entrySign };
	const hitX = was.x + tau * (now.x - was.x);
	const hitZ = was.z + tau * (now.z - was.z);
	// Measure lateral overlap perpendicular to the travel direction so a parked
	// car angled slightly across the street still reads by how much of its corner
	// actually sits in the driven car's lane.
	const rvLen = Math.hypot(rvx, rvz);
	const tx = rvLen > 1e-9 ? -rvz / rvLen : -nEntry.z;
	const tz = rvLen > 1e-9 ? rvx / rvLen : nEntry.x;
	const sideDot = (hitX - b.x) * tx + (hitZ - b.z) * tz;
	const sideSign = sideDot >= 0 ? 1 : -1;
	const nSide = { x: tx * sideSign, z: tz * sideSign };
	const extAT = extent(now, tx, tz);
	const extBT = extent(b, tx, tz);
	const latOverlap = Math.max(0, extAT + extBT - Math.abs(sideDot));
	const u = Math.min(1, Math.max(0, latOverlap / Math.max(extAT, 1e-6)));
	// Contact point on `b`'s struck face, centered in the overlapping face segment.
	const ftx = -nEntry.z,
		ftz = nEntry.x;
	const faceDot = (hitX - b.x) * ftx + (hitZ - b.z) * ftz;
	const extAF = extent(now, ftx, ftz);
	const extBF = extent(b, ftx, ftz);
	const extBN = extent(b, nEntry.x, nEntry.z);
	const lo = Math.max(-extBF, faceDot - extAF);
	const hi = Math.min(extBF, faceDot + extAF);
	const along = (lo + hi) / 2;
	const p = {
		x: b.x + nEntry.x * extBN + ftx * along,
		z: b.z + nEntry.z * extBN + ftz * along
	};
	return { tau, nEntry, nSide, hitX, hitZ, latOverlap, u, p };
}

/** Smooth monotonic clip severity 0..1 from lateral overlap share `u` (0..1). */
export function clipSeverity(u: number): number {
	const c = Math.min(1, Math.max(0, u));
	return 1 - Math.pow(1 - c, CAR_CLIP.curve);
}

/**
 * Whether `b` is a narrow, tall, upright obstacle (a lamp post, signal or tree
 * trunk) that a car's corner glances off instead of stopping dead against (#4576).
 */
export function isPostBox(b: Box, above: number, below: number): boolean {
	if (b.slope || b.cuts) return false;
	if (b.orientation.x !== 0 || b.orientation.z !== 0) return false;
	if (b.half.x > CAR_CLIP.postHalfMax || b.half.z > CAR_CLIP.postHalfMax) return false;
	if (b.half.y < CAR_CLIP.postTallMin) return false;
	return b.center.y + b.half.y > above && b.center.y - b.half.y < below;
}

/** Yaw of an upright box (`orientation.x === 0 && orientation.z === 0`), radians. */
export const boxYaw = (b: Box): number => 2 * Math.atan2(b.orientation.y, b.orientation.w);
