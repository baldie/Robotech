/**
 * The checks behind hullEdge.test.ts (one city, a sample) and
 * hullEdge.sweep.test.ts (many cities, every face, every heading) (#1401):
 * since #672 the hull's rounded corners and bulges stand up to 150 m in from
 * the hold's straight walls, each a face drawn from the city's side only. A
 * target by each face (on its corners' arcs and its bulges' shoulders and
 * plateaus), at the street, mid-height and under the roof, the boom swung
 * every way, solved by every camera rig main.ts draws through:
 *
 *   chase    the eased boom clip over the hold's cast, then the hard clamp
 *            (flight, GERWALK, Battloid, the Guardian's street seat and
 *            orbit, the look-back and the transforms' blends all draw here);
 *   foot     the shoulder camera's clamp at the foot lens (on foot, in a car);
 *   cut      a cutscene's eye pulled toward what it frames (#1126);
 *   gate     the last gate before the draw, whatever the eye (main.ts).
 *
 * The solved eye keeps its lens's clearance inside the city's volume, its near
 * plane's corners are inside, and, checked against the hull's own shape and
 * not the volume, it never stands behind a face.
 */
import { expect } from 'vitest';
import type { ChaseView } from './chase';
import { clipBoom } from './chase';
import { keepCutInHull } from './cut';
import { cityVolume, HOLD_CLEARANCE, hullCast, keepInHull, type HullVolume } from './hull';
import { booms, nearCorners } from './hull.checks';
import { CAMERA_NEAR } from '../sdf1';
import type { Vec3 } from '../math';
import { macrossCity } from '../city/levels';
import { CITY } from '../city/layout';
import { hullFaces, inHull, type Hull } from '../city/hull';
import { FOOT_NEAR } from './hull';

export type Rig = 'chase' | 'foot' | 'cut' | 'gate';
export const RIGS: readonly Rig[] = ['chase', 'foot', 'cut', 'gate'];

const LENS: Record<Rig, { clearance: number; near: number }> = {
	chase: { clearance: HOLD_CLEARANCE.craft, near: CAMERA_NEAR },
	foot: { clearance: HOLD_CLEARANCE.foot, near: FOOT_NEAR },
	cut: { clearance: HOLD_CLEARANCE.craft, near: CAMERA_NEAR },
	gate: { clearance: HOLD_CLEARANCE.craft, near: CAMERA_NEAR }
};

/** The eye `rig` draws for a boom from `target` out to `eye`. */
export function solve(rig: Rig, volume: HullVolume, target: Vec3, eye: Vec3): ChaseView {
	const view: ChaseView = {
		eye,
		target,
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
	};
	const { clearance } = LENS[rig];
	if (rig === 'chase') {
		const clipped = clipBoom(view, target, hullCast(volume, clearance), null, 16);
		return keepInHull(clipped.view, volume, clearance);
	}
	if (rig === 'foot') return keepInHull({ ...view, pivot: target }, volume, clearance);
	if (rig === 'cut') return keepCutInHull(view, volume, clearance);
	return keepInHull(view, volume, clearance);
}

/**
 * `volume` keeping the depths it has worked out lately: the rigs march the same boom, and
 * its two lengths the same way out, so most points are asked for several times over (#4032).
 * A slot holds the very point it answers for, so what it gives is always the volume's own.
 */
export function remembered(volume: HullVolume): HullVolume {
	const SLOTS = 1 << 14;
	const kept = new Float64Array(SLOTS * 4).fill(NaN);
	const point = new Float64Array(3);
	const bits = new Int32Array(point.buffer);
	return {
		depth(p) {
			point[0] = p.x;
			point[1] = p.y;
			point[2] = p.z;
			let h = 0;
			for (let i = 0; i < 6; i++) h = Math.imul(h ^ bits[i]!, 0x9e3779b1) ^ (h >>> 15);
			const at = ((h ^ (h >>> 13)) & (SLOTS - 1)) * 4;
			if (kept[at] !== p.x || kept[at + 1] !== p.y || kept[at + 2] !== p.z) {
				kept[at] = p.x;
				kept[at + 1] = p.y;
				kept[at + 2] = p.z;
				kept[at + 3] = volume.depth(p);
			}
			return kept[at + 3]!;
		}
	};
}

let built: { readonly seed: number; readonly hull: Hull; readonly volume: HullVolume } | null =
	null;
/** City `seed`'s hull and the hold inside it: the last one is kept, for all its checks to share. */
function holdOf(seed: number) {
	if (built?.seed !== seed) {
		const layout = macrossCity(seed);
		expect(layout.hull, `city ${seed} has its hull (#672)`).toBeTruthy();
		built = { seed, hull: layout.hull!, volume: remembered(cityVolume(layout)) };
	}
	return built;
}

export interface EdgeSample {
	/** Every n-th point of each face's polyline. */
	readonly every: number;
	readonly heights: readonly number[];
	/** Metres in from the face, square to it. */
	readonly offs: readonly number[];
	readonly yaws: number;
	readonly pitches: readonly number[];
	readonly lengths: readonly number[];
}

/** Targets in front of every hull face, square off it, at each height. */
export function edgeTargets(hull: Hull, s: EdgeSample): { at: Vec3; label: string }[] {
	const out: { at: Vec3; label: string }[] = [];
	for (const f of hullFaces(hull)) {
		const pts = f.points;
		const toCity = f.wall === 'south' ? 1 : -1;
		for (let i = 0; i < pts.length; i += s.every) {
			const a = pts[Math.max(0, i - 1)]!,
				b = pts[Math.min(pts.length - 1, i + 1)]!;
			// The face's normal on plan, toward the city.
			const tx = b.x - a.x,
				tz = b.z - a.z;
			const l = Math.hypot(tx, tz) || 1;
			let nx = -tz / l,
				nz = tx / l;
			if (nz * toCity < 0) {
				nx = -nx;
				nz = -nz;
			}
			const p = pts[i]!;
			for (const y of s.heights)
				for (const off of s.offs) {
					const at = { x: p.x + nx * off, y, z: p.z + nz * off };
					if (at.x < CITY.x0 + 0.1 || at.x > CITY.x1 - 6.1) continue;
					out.push({
						at,
						label: `${f.wall} face at ${p.x.toFixed(0)}, depth ${p.depth.toFixed(0)}, y=${y} in=${off}`
					});
				}
		}
	}
	return out;
}

/** What is wrong with one solved eye: empty when it is inside, clear of every face. */
export function edgeFaults(rig: Rig, volume: HullVolume, hull: Hull, solved: ChaseView): string[] {
	const { clearance, near } = LENS[rig];
	const why: string[] = [];
	const d = volume.depth(solved.eye);
	if (!(d >= clearance - 1e-6)) why.push(`eye depth ${d.toFixed(3)} < ${clearance.toFixed(3)}`);
	const corners = nearCorners(solved, near).map((p) => volume.depth(p));
	if (Math.min(...corners) <= 0)
		why.push(`near plane out by ${(-Math.min(...corners)).toFixed(3)}`);
	// Against the hull's own profile, not the volume: never behind a face.
	if (inHull(hull, solved.eye.x, solved.eye.z)) why.push('eye behind a hull face');
	return why;
}

/** Every rig, every target by city `seed`'s hull faces, every boom: inside the hold. */
export function checkHullEdges(seed: number, s: EdgeSample, rigs: readonly Rig[] = RIGS): void {
	const { hull, volume } = holdOf(seed);
	const targets = edgeTargets(hull, s);
	expect(targets.length).toBeGreaterThan(0);
	const dirs = booms(s.yaws, s.pitches);
	let solves = 0;
	let failures = 0;
	const first: string[] = [];
	for (const rig of rigs)
		for (const { at, label } of targets)
			for (const dir of dirs)
				for (const boom of s.lengths) {
					const eye = { x: at.x + dir.x * boom, y: at.y + dir.y * boom, z: at.z + dir.z * boom };
					const why = edgeFaults(rig, volume, hull, solve(rig, volume, at, eye));
					solves++;
					if (why.length) {
						failures++;
						if (first.length < 5)
							first.push(
								`${rig} ${label} dir=${JSON.stringify(dir)} boom=${boom}: ${why.join(', ')}`
							);
					}
				}
	expect(first, `city ${seed}: ${failures} of ${solves} solves`).toEqual([]);
}

/**
 * The screenshot's case, slid along a face: the craft at `off` metres off it,
 * flying along it, the boom behind and swung `swing` radians toward the wall.
 * Step by step the eye's reach (target to eye) must not jitter: `outward`
 * is the most it grows in one step (a snap out), `reversals` how often it
 * turns from shrinking to growing or back by more than 5 cm along one face, at
 * most (a flicker along the wall). The target stands `off` metres off the face
 * across the wall: keep it past the lens's clearance square to the face, as
 * the craft's own size keeps it, or the clip pushes off the face instead. It may pull in at once where the line of sight grazes a bulge's
 * edge: the boom's pull-in is immediate by design (#864), its let-out eased.
 */
export function slideAlong(
	seed: number,
	rig: Rig,
	{
		off,
		swing,
		boom,
		step,
		y
	}: { off: number; swing: number; boom: number; step: number; y: number }
): { outward: number; reversals: number; at: string; faults: string[] } {
	const { hull, volume } = holdOf(seed);
	let outward = 0;
	let reversals = 0;
	let at = '';
	const faults: string[] = [];
	for (const f of hullFaces(hull)) {
		const xs = f.points.map((p) => p.x);
		const x0 = Math.max(Math.min(...xs), CITY.x0 + 20);
		const x1 = Math.min(Math.max(...xs), CITY.x1 - 26);
		const toCity = f.wall === 'south' ? 1 : -1;
		let last: number | null = null;
		let trend = 0;
		let turns = 0;
		for (let x = x0; x <= x1; x += step) {
			// The face's depth here, from the polyline.
			let depth = 0;
			for (let i = 1; i < f.points.length; i++) {
				const a = f.points[i - 1]!,
					b = f.points[i]!;
				if (x >= Math.min(a.x, b.x) && x <= Math.max(a.x, b.x) && a.x !== b.x)
					depth = Math.max(depth, a.depth + ((x - a.x) / (b.x - a.x)) * (b.depth - a.depth));
			}
			const z = (f.wall === 'south' ? CITY.z0 : CITY.z1) + toCity * (depth + off);
			const target = { x, y, z };
			// Flying +x along the face; the boom behind, swung toward the wall.
			const eye = {
				x: x - Math.cos(swing) * boom,
				y: y + 8,
				z: z - toCity * Math.sin(swing) * boom
			};
			const solved = solve(rig, volume, target, eye);
			const why = edgeFaults(rig, volume, hull, solved);
			if (why.length && faults.length < 5)
				faults.push(`${f.wall} x=${x.toFixed(1)}: ${why.join(', ')}`);
			const reach = Math.hypot(
				solved.eye.x - target.x,
				solved.eye.y - target.y,
				solved.eye.z - target.z
			);
			if (last !== null) {
				const change = reach - last;
				if (change > outward) {
					outward = change;
					at = `${f.wall} x=${x.toFixed(1)}`;
				}
				if (Math.abs(change) > 0.05) {
					const sign = Math.sign(change);
					if (trend !== 0 && sign !== trend) turns++;
					trend = sign;
				}
			}
			last = reach;
		}
		reversals = Math.max(reversals, turns);
	}
	return { outward, reversals, at, faults };
}
