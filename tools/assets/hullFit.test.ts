import { beforeAll, describe, expect, it } from 'vitest';
import { FIGHTER_SHAPE } from '../../src/core/collision/fighterShape';
import { decodeHull, encodeHull, NOTCH } from '../../src/core/collision/hullCode';
import { nearBoxes, type NearBoxes } from '../../src/core/collision/near';
import { shapeReach, sweep, sweepShape } from '../../src/core/collision/proxy';
import { hullProxies, sdf1bPartProxies } from '../../src/core/collision/sdf1b';
import { normalizeQuat, type Quat, type Vec3 } from '../../src/core/math';
import { seeded } from '../../src/core/breach/random';
import { SDF1_SCALE } from '../../src/core/sdf1';
import {
	AIR,
	along,
	cross,
	distanceTo,
	dot,
	eachPoint,
	hullTriangles,
	len,
	openAir,
	seen,
	sub,
	type Distance,
	type Tri,
	type V
} from './hullMesh';

/**
 * The SDF-1's collision against the ship as it is drawn (#2878), measured on
 * the shipped model's triangles, not on the numbers the fit was made from.
 * Points are canon metres; the craft and its shape are the game's, five times
 * that. Which part of the ship a pass meets is seeded, so a failure repeats.
 */
const world = (p: V): Vec3 => ({
	x: p[0] * SDF1_SCALE,
	y: p[1] * SDF1_SCALE,
	z: p[2] * SDF1_SCALE
});
const canon = (p: Vec3): V => [p.x / SDF1_SCALE, p.y / SDF1_SCALE, p.z / SDF1_SCALE];
const unit = (v: V): V => along([0, 0, 0], v, 1 / len(v));

/** The most a plate stands out of the drawn hull (game metres): under half a Veritech's span. */
const PROUD = 6;
/** The most drawn hull a craft passes into (game metres): less than its own height. */
const SUNK = 4;
const RADIUS = 7;

let tris: Tri[];
let distance: Distance;
let air: (p: V) => number;
/** The hull with the breach open, and sealed: the same but for the window. */
let near: NearBoxes;
let shut: NearBoxes;
let coarse: NearBoxes;
beforeAll(async () => {
	tris = await hullTriangles();
	distance = distanceTo(tris);
	air = openAir(tris);
	const { sealed, open } = hullProxies();
	near = nearBoxes(open);
	shut = nearBoxes(sealed);
	coarse = nearBoxes(sdf1bPartProxies);
}, 60_000);

const inNotch = (at: V) =>
	[0, 1, 2].every((a) => at[a]! > NOTCH[2 * a]! - 2 && at[a]! < NOTCH[2 * a + 1]! + 2);

/** How far it is to the drawn hull, in game metres, up to `cap`. */
const toHull = (p: Vec3, cap: number) => distance(canon(p), cap / SDF1_SCALE) * SDF1_SCALE;
const step = (p: Vec3, d: V, m: number): Vec3 => ({
	x: p.x + d[0] * m,
	y: p.y + d[1] * m,
	z: p.z + d[2] * m
});
const anyWay = (rnd: () => number): V => {
	for (;;) {
		const v: V = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1];
		if (len(v) > 0.1 && len(v) < 1) return unit(v);
	}
};

/** `count` spots on the hull that open air touches, spread by area. */
function spots(rnd: () => number, count: number): { at: V; normal: V }[] {
	const sums: number[] = [];
	let total = 0;
	for (const t of tris) sums.push((total += len(cross(sub(t[1], t[0]), sub(t[2], t[0])))));
	const out: { at: V; normal: V }[] = [];
	while (out.length < count) {
		const want = rnd() * total;
		const t = tris[sums.findIndex((s) => s >= want)]!;
		let u = rnd();
		let v = rnd();
		if (u + v > 1) [u, v] = [1 - u, 1 - v];
		const at = along(t[0], sub(t[1], t[0]), u, sub(t[2], t[0]), v);
		if (!seen(air, at)) continue;
		const normal = unit(cross(sub(t[1], t[0]), sub(t[2], t[0])));
		// Out into the open, whichever way the triangle is wound.
		if (air(along(at, normal, 4)) === AIR) out.push({ at, normal });
		else if (air(along(at, normal, -4)) === AIR)
			out.push({ at, normal: along([0, 0, 0], normal, -1) });
	}
	return out;
}

/** Straight lines past the ship from every side, each `gap` game metres clear of the hull all along, and close to it. */
function closePasses(seed: number, gap: number, count: number, half: number) {
	const rnd = seeded(seed);
	const out: { from: Vec3; to: Vec3; way: V }[] = [];
	for (const { at, normal } of spots(rnd, count * 12)) {
		if (out.length === count) break;
		const middle = step(world(at), normal, gap + 0.5);
		// Along the surface, give or take.
		const loose = anyWay(rnd);
		const flat = along(loose, normal, -dot(loose, normal));
		if (len(flat) < 0.1) continue;
		const way = unit(flat);
		let clear = true;
		for (let d = -half; d <= half && clear; d += 1.5)
			clear = toHull(step(middle, way, d), gap + 1) >= gap;
		if (clear) out.push({ from: step(middle, way, -half), to: step(middle, way, half), way });
	}
	return out;
}

/** The turn that points the nose (+Z) along `way`, rolled by `roll`. */
function facing(way: V, roll: number): Quat {
	const yaw = Math.atan2(way[0], way[2]) / 2;
	const pitch = -Math.asin(Math.max(-1, Math.min(1, way[1]))) / 2;
	const mul = (a: Quat, b: Quat): Quat => ({
		w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
		x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
		y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
		z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w
	});
	return normalizeQuat(
		mul(
			mul(
				{ x: 0, y: Math.sin(yaw), z: 0, w: Math.cos(yaw) },
				{ x: Math.sin(pitch), y: 0, z: 0, w: Math.cos(pitch) }
			),
			{ x: 0, y: 0, z: Math.sin(roll / 2), w: Math.cos(roll / 2) }
		)
	);
}

describe('the SDF-1 is solid where it is drawn, and nowhere else (#2878)', () => {
	it('lets the machine pass close by the hull from any side, with no contact', () => {
		// The sphere the Guardian and Battloid collide in, its own size and PROUD from the hull.
		const gap = RADIUS + PROUD;
		const passes = closePasses(1, gap, 250, 60);
		expect(passes).toHaveLength(250);
		let before = 0;
		for (const { from, to } of passes) {
			expect(sweep(near(from, to, RADIUS), from, to, RADIUS).normal).toBeNull();
			if (sweep(coarse(from, to, RADIUS), from, to, RADIUS).normal) before++;
		}
		// The box a part it had before stopped many of the very same passes.
		expect(before).toBeGreaterThan(50);
	});

	it('lets the fighter pass, however it is rolled', () => {
		const reach = shapeReach(FIGHTER_SHAPE);
		const passes = closePasses(2, reach + PROUD, 120, 60);
		expect(passes).toHaveLength(120);
		passes.forEach(({ from, to, way }, i) => {
			const hit = sweepShape(near(from, to, reach), from, to, facing(way, i), FIGHTER_SHAPE);
			expect(hit.normal).toBeNull();
		});
	});

	it('lets it through every gap it fits: a line clear of the hull on both sides', () => {
		// Between two walls: hull within 60 m on either hand of the line.
		const rnd = seeded(3);
		let gaps = 0;
		let before = 0;
		for (const { from, to } of closePasses(4, RADIUS + PROUD, 700, 40)) {
			const middle = step(from, unit(sub(canon(to), canon(from))), 40);
			const side = anyWay(rnd);
			const wall = (sign: number) => {
				for (let d = 0; d < 150; d += 4)
					if (toHull(step(middle, side, sign * d), 6) < 5) return true;
				return false;
			};
			if (!wall(1) || !wall(-1)) continue;
			gaps++;
			expect(sweep(near(from, to, RADIUS), from, to, RADIUS).normal).toBeNull();
			if (sweep(coarse(from, to, RADIUS), from, to, RADIUS).normal) before++;
		}
		expect(gaps).toBeGreaterThan(30);
		expect(before).toBeGreaterThan(gaps / 4);
	});

	it('stops the machine at the hull it can see, wherever it flies into it', () => {
		const rnd = seeded(5);
		const short: number[] = [];
		for (const { at, normal } of spots(rnd, 500)) {
			// The window's pane stands a little farther out (sdf1b.ts).
			if (inNotch(at)) continue;
			// Straight in, from as far out as is clear (up to 60 m).
			let out = 0;
			while (out < 60 && toHull(step(world(at), normal, out + 3), 12) > Math.min(2.5, out + 2))
				out += 3;
			if (out < RADIUS + PROUD) continue;
			const from = step(world(at), normal, out);
			const into = step(world(at), normal, -4);
			const hit = sweep(shut(from, into, RADIUS), from, into, RADIUS);
			expect(hit.normal).not.toBeNull();
			// Stopped with its middle outside, no farther in than SUNK and no farther out than PROUD.
			const left = toHull(hit.position, RADIUS + PROUD + 1);
			expect(left).toBeGreaterThan(RADIUS - SUNK - 0.5);
			expect(left).toBeLessThan(RADIUS + PROUD);
			short.push(Math.abs(left - RADIUS));
		}
		// Those are the worst; half of them stop within a metre of the drawn hull.
		expect(short.length).toBeGreaterThan(200);
		expect(short.sort((a, b) => a - b)[Math.floor(short.length / 2)]).toBeLessThan(1);
	});

	it('covers every part of the hull open air touches, but for the breach’s window', () => {
		const { sealed, open } = hullProxies();
		for (const [name, boxes] of [
			['sealed', sealed],
			['open', open]
		] as const) {
			const find = nearBoxes(boxes);
			for (const { at } of spots(seeded(6), 1500)) {
				if (name === 'open' && inNotch(at)) continue;
				const w = world(at);
				// A ball of SUNK there meets one.
				const held = sweep(find(w, w, SUNK), w, w, SUNK).normal !== null;
				expect(held).toBe(true);
			}
		}
	});

	it('was fitted to the ship as it ships: no plate beyond its bounds', () => {
		const lo: V = [Infinity, Infinity, Infinity];
		const hi: V = [-Infinity, -Infinity, -Infinity];
		for (const t of tris)
			eachPoint(t, 1e9, (p) => {
				for (let a = 0; a < 3; a++) {
					lo[a] = Math.min(lo[a]!, p[a]!);
					hi[a] = Math.max(hi[a]!, p[a]!);
				}
			});
		for (const b of hullProxies().sealed) {
			const c = canon(b.center);
			for (let a = 0; a < 3; a++) {
				expect(c[a]).toBeGreaterThan(lo[a]! - 1);
				expect(c[a]).toBeLessThan(hi[a]! + 1);
			}
		}
	});
});

describe('the hull as text', () => {
	it('comes back as it went in, corners to a centimetre', () => {
		const mesh = {
			points: [
				[-300.13, -751, 268],
				[-47, 526.7, 0.004],
				[-614.4, 0, -388.9],
				[-614.4, 1, -388.9]
			],
			plates: [
				[0, 1, 2],
				[3, 2, 1, 0]
			]
		} as const;
		const back = decodeHull(encodeHull(mesh));
		expect(back.plates).toEqual(mesh.plates);
		mesh.points.forEach((p, i) =>
			p.forEach((v, a) => expect(Math.abs(back.points[i]![a]! - v)).toBeLessThan(0.0101))
		);
	});
});
