/**
 * The checks behind hull.test.ts (a sample) and hull.sweep.test.ts (every
 * wall, corner and boom) (#954): a camera target by the hold's walls, floor,
 * ceiling and corners, the boom swung every way, and the solved eye inside
 * the hold with the lens's clearance, its near plane's corners inside too.
 */
import { expect } from 'vitest';
import type { ChaseView } from './chase';
import { clipBoom } from './chase';
import { cityHold, holdVolume, hullCast, keepInHull, LENS_ASPECT, type HoldShape } from './hull';
import { CAMERA_FOV } from '../sdf1';
import type { Vec3 } from '../math';

export interface HullCase {
	readonly target: Vec3;
	readonly direction: Vec3;
	readonly boom: number;
	readonly label: string;
}

const unit = (v: Vec3): Vec3 => {
	const n = Math.hypot(v.x, v.y, v.z);
	return { x: v.x / n, y: v.y / n, z: v.z / n };
};

/** Boom directions: `yaws` round the compass at each of `pitches` (radians, up positive). */
export function booms(yaws: number, pitches: readonly number[]): Vec3[] {
	const out: Vec3[] = [];
	for (const p of pitches)
		for (let i = 0; i < yaws; i++) {
			const a = (i / yaws) * Math.PI * 2;
			out.push(
				unit({ x: Math.cos(a) * Math.cos(p), y: Math.sin(p), z: Math.sin(a) * Math.cos(p) })
			);
		}
	return out;
}

/**
 * Targets near the hold's faces: along each long and end wall (`along` points
 * per wall, the rounded corners' arcs included), at `heights`, standing `offs`
 * metres in from the face; and under the ceiling and over the floor.
 */
export function wallTargets(
	s: HoldShape,
	along: number,
	heights: readonly number[],
	offs: readonly number[]
): { at: Vec3; label: string }[] {
	const out: { at: Vec3; label: string }[] = [];
	const cx = (s.x0 + s.x1) / 2,
		cz = (s.z0 + s.z1) / 2;
	const hx = (s.x1 - s.x0) / 2,
		hz = (s.z1 - s.z0) / 2;
	const r = Math.min(s.corner, hx, hz);
	// The plan's perimeter, walked as straight runs and corner arcs, each point with its inward normal.
	const rim: { p: { x: number; z: number }; n: { x: number; z: number }; label: string }[] = [];
	for (let i = 0; i <= along; i++) {
		const u = i / along;
		const x = s.x0 + r + (s.x1 - s.x0 - 2 * r) * u;
		const z = s.z0 + r + (s.z1 - s.z0 - 2 * r) * u;
		rim.push({ p: { x, z: s.z0 }, n: { x: 0, z: 1 }, label: `z0 wall x=${x.toFixed(0)}` });
		rim.push({ p: { x, z: s.z1 }, n: { x: 0, z: -1 }, label: `z1 wall x=${x.toFixed(0)}` });
		rim.push({ p: { x: s.x0, z }, n: { x: 1, z: 0 }, label: `x0 wall z=${z.toFixed(0)}` });
		rim.push({ p: { x: s.x1, z }, n: { x: -1, z: 0 }, label: `x1 wall z=${z.toFixed(0)}` });
	}
	const arcs = Math.max(2, Math.ceil(along / 4));
	for (const sx of [-1, 1])
		for (const sz of [-1, 1])
			for (let i = 0; i <= arcs; i++) {
				const a = (i / arcs) * (Math.PI / 2);
				const ox = Math.cos(a) * sx,
					oz = Math.sin(a) * sz;
				rim.push({
					p: { x: cx + sx * (hx - r) + ox * r, z: cz + sz * (hz - r) + oz * r },
					n: r > 0 ? { x: -ox, z: -oz } : unit2({ x: -sx, y: 0, z: -sz }),
					label: `corner ${sx > 0 ? 'x1' : 'x0'}${sz > 0 ? 'z1' : 'z0'} arc ${i}/${arcs}`
				});
			}
	for (const { p, n, label } of rim)
		for (const y of heights)
			for (const off of offs)
				out.push({
					at: { x: p.x + n.x * off, y, z: p.z + n.z * off },
					label: `${label} y=${y} in=${off}`
				});
	// Under the ceiling and over the floor, across the middle and by the walls.
	for (const off of offs)
		for (const [x, z] of [
			[cx, cz],
			[s.x0 + 40, s.z0 + 40],
			[s.x1 - 40, s.z1 - 40]
		] as const) {
			out.push({ at: { x, y: s.ceiling - off, z }, label: `ceiling x=${x} z=${z} in=${off}` });
			out.push({ at: { x, y: s.floor + off, z }, label: `floor x=${x} z=${z} in=${off}` });
		}
	return out;
}

function unit2(v: Vec3): { x: number; z: number } {
	const n = Math.hypot(v.x, v.z);
	return { x: v.x / n, z: v.z / n };
}

/** The near plane's four corners for `view`, at a screen `aspect` wide and the city's field of view. */
export function nearCorners(view: ChaseView, near: number, aspect = LENS_ASPECT): Vec3[] {
	const f = unit({
		x: view.target.x - view.eye.x,
		y: view.target.y - view.eye.y,
		z: view.target.z - view.eye.z
	});
	// A right and an up square to the line of sight (any will do: the clearance is a sphere).
	const helper = Math.abs(f.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
	const r = unit({
		x: f.y * helper.z - f.z * helper.y,
		y: f.z * helper.x - f.x * helper.z,
		z: f.x * helper.y - f.y * helper.x
	});
	const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
	const h = near * Math.tan(CAMERA_FOV / 2);
	const w = h * aspect;
	const out: Vec3[] = [];
	for (const a of [-1, 1])
		for (const b of [-1, 1])
			out.push({
				x: view.eye.x + f.x * near + r.x * w * a + u.x * h * b,
				y: view.eye.y + f.y * near + r.y * w * a + u.y * h * b,
				z: view.eye.z + f.z * near + r.z * w * a + u.z * h * b
			});
	return out;
}

/** Every case for one shape: each target with each boom direction and length. */
export function hullCases(
	s: HoldShape,
	along: number,
	heights: readonly number[],
	offs: readonly number[],
	yaws: number,
	pitches: readonly number[],
	lengths: readonly number[]
): HullCase[] {
	const out: HullCase[] = [];
	const dirs = booms(yaws, pitches);
	for (const { at, label } of wallTargets(s, along, heights, offs))
		for (const direction of dirs)
			for (const boom of lengths) out.push({ target: at, direction, boom, label });
	return out;
}

/**
 * The solved eye, both ways main.ts solves it (the eased boom clip over the
 * hold's cast, then the hard clamp; and the clamp alone, as on foot), is
 * inside the hold with the clearance, its near plane's corners inside, and,
 * where the target itself keeps the clearance, on the boom no farther out.
 */
export function checkHullCases(
	s: HoldShape,
	cases: readonly HullCase[],
	clearance: number,
	near: number
): void {
	const volume = holdVolume(s);
	const cast = hullCast(volume, clearance);
	let failures = 0;
	const first: string[] = [];
	for (const c of cases) {
		const eye = {
			x: c.target.x + c.direction.x * c.boom,
			y: c.target.y + c.direction.y * c.boom,
			z: c.target.z + c.direction.z * c.boom
		};
		const view: ChaseView = {
			eye,
			target: c.target,
			up: { x: 0, y: 1, z: 0 },
			boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
		};
		const clipped = clipBoom(view, c.target, cast, null, 16);
		for (const solved of [
			keepInHull(clipped.view, volume, clearance),
			keepInHull(view, volume, clearance)
		]) {
			const why: string[] = [];
			const d = volume.depth(solved.eye);
			if (!(d >= clearance - 1e-6)) why.push(`eye depth ${d.toFixed(3)} < ${clearance.toFixed(3)}`);
			const corners = nearCorners(solved, near).map((p) => volume.depth(p));
			if (Math.min(...corners) <= 0)
				why.push(`near plane out by ${(-Math.min(...corners)).toFixed(3)}`);
			if (volume.depth(c.target) >= clearance) {
				const ox = solved.eye.x - c.target.x,
					oy = solved.eye.y - c.target.y,
					oz = solved.eye.z - c.target.z;
				const reach = Math.hypot(ox, oy, oz);
				if (reach > c.boom + 1e-6) why.push(`reach ${reach.toFixed(3)} past the boom ${c.boom}`);
				const along = ox * c.direction.x + oy * c.direction.y + oz * c.direction.z;
				if (reach > 1e-6 && along / reach < 1 - 1e-6) why.push('off the boom');
			}
			if (why.length) {
				failures++;
				if (first.length < 5)
					first.push(`${c.label} dir=${JSON.stringify(c.direction)}: ${why.join(', ')}`);
			}
		}
	}
	expect(first, `${failures} of ${cases.length * 2} solves`).toEqual([]);
}

/** Today's hold, and #672's rounded corners (150 m, and 60 m where the highway leaves). */
export const SHAPES: readonly { name: string; shape: HoldShape }[] = [
	{ name: 'square corners (today)', shape: cityHold(0) },
	{ name: 'rounded 60 m', shape: cityHold(60) },
	{ name: 'rounded 150 m (#672)', shape: cityHold(150) }
];
