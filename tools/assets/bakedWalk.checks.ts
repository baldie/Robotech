// The pre-built buildings walked as they are drawn (#1525, David's A on #1506):
// the checks behind bakedWalk.test.ts (a sample) and bakedWalk.sweep.test.ts
// (more cities). Not a test file.
//
// Each building is the one a seed's city stands (core/city/simCity), walked by
// a pilot on the fixed tick through the game's own foot world (simFootWorld),
// and what the pilot meets is held to the model as the render draws it
// (prefabFrame.checks drawnModel), never to the building's own parts:
//
//  - Ramps: every sloped plane of the model a pilot could walk (`rampsOf`: as
//    steep as a car park's ramp or a gable's pitch, no steeper) is walked up
//    from its low end to its high end, on its slope all the way.
//  - Walls: walked at from the street, square on, at lanes along each side,
//    the pilot stops where the model's wall is (his radius off it): never
//    through it, and short of it by no more than a reveal the bake shuts flush
//    (bakedCollision.checks NOTCH: a window's, a glazing bar's bay). A lane counts where the model stands
//    sheer in his way (the same face at knee, waist and chest height) and is
//    no opening into a sealed room (that is shut, flush with its wall). Where
//    the model hangs over the lane lower than his head (a stair's landing,
//    #1858), he stops at its edge instead.
//  - Decks and floors: on every level face of the model he could stand on
//    (big enough, with headroom over it), he stands at its height.
import type { Building } from '../../src/core/city/layout';
import type { PrefabKind } from '../../src/core/city/prefabs';
import { KERB } from '../../src/core/city/ground';
import { citySim, type CitySim } from '../../src/core/city/simCity';
import { simFootWorld } from '../../src/core/city/simFoot';
import { defaultGrazeTuning } from '../../src/core/collision/graze';
import { STEP_MS } from '../../src/core/loop';
import { createPilot, PILOT, stepPilot, type Pilot } from '../../src/core/onfoot/pilot';
import { walkTo } from '../../src/core/onfoot/walk';
import type { FootWorld } from '../../src/core/onfoot/world';
import { inside, leftOut, NOTCH, sealedRooms } from './bakedCollision.checks';
import { drawnModel } from './prefabFrame.checks';
import type { Triangles } from './section';

/** How far off the model's surface the pilot may stop or stand (m): as the fit's reach. */
export const WALK = {
	/** Stopped this near his radius off a wall, stood this near a floor's height (m). */
	near: 0.11,
	/** A ramp: rise over run at least this... */
	minGrade: 0.05,
	/** ...and no more. */
	maxGrade: 0.5,
	/** ...at least this wide and long (m). */
	minSide: 1.5,
	/** A floor: a level face whose inscribed circle is at least this wide (m), room for his feet. */
	floor: 0.7
} as const;

export interface Walked {
	readonly sim: CitySim;
	readonly world: FootWorld;
	readonly b: Building;
	readonly tris: Triangles;
}

const cities = new Map<number, { sim: CitySim; world: FootWorld }>();

/** These checks walk the sealed models; the walk-in ones have their own (openPrefabs.checks, #1381). */
const SEALED = '?prefabdoors=sealed';

/** The building of `kind` in seed `seed`'s city, its foot world and its drawn model. */
export async function prefabIn(seed: number, kind: PrefabKind, search = SEALED): Promise<Walked> {
	const key = seed * 1000 + search.length;
	let c = cities.get(key);
	if (!c) {
		const sim = citySim(search, seed, { lowPower: false, graze: defaultGrazeTuning });
		cities.set(key, (c = { sim, world: simFootWorld(sim, search, false) }));
	}
	const b = c.sim.layout.buildings.find((q) => q.prefab?.id === kind);
	if (!b) throw new Error(`no ${kind} in seed ${seed}'s city`);
	return { ...c, b, tris: await drawnModel(b) };
}

/** Where the ray from o along unit d first meets the triangles (Möller–Trumbore), or Infinity. */
export function rayHit(t: Triangles, o: readonly number[], d: readonly number[], far = 60): number {
	let best = Infinity;
	for (let i = 0; i < t.length; i += 9) {
		// A quick reject: the triangle's box against the ray's.
		const e1 = [t[i + 3]! - t[i]!, t[i + 4]! - t[i + 1]!, t[i + 5]! - t[i + 2]!];
		const e2 = [t[i + 6]! - t[i]!, t[i + 7]! - t[i + 1]!, t[i + 8]! - t[i + 2]!];
		const p = [
			d[1]! * e2[2]! - d[2]! * e2[1]!,
			d[2]! * e2[0]! - d[0]! * e2[2]!,
			d[0]! * e2[1]! - d[1]! * e2[0]!
		];
		const det = e1[0]! * p[0]! + e1[1]! * p[1]! + e1[2]! * p[2]!;
		if (Math.abs(det) < 1e-12) continue;
		const s = [o[0]! - t[i]!, o[1]! - t[i + 1]!, o[2]! - t[i + 2]!];
		const u = (s[0]! * p[0]! + s[1]! * p[1]! + s[2]! * p[2]!) / det;
		if (u < 0 || u > 1) continue;
		const q = [
			s[1]! * e1[2]! - s[2]! * e1[1]!,
			s[2]! * e1[0]! - s[0]! * e1[2]!,
			s[0]! * e1[1]! - s[1]! * e1[0]!
		];
		const v = (d[0]! * q[0]! + d[1]! * q[1]! + d[2]! * q[2]!) / det;
		if (v < 0 || u + v > 1) continue;
		const dist = (e2[0]! * q[0]! + e2[1]! * q[1]! + e2[2]! * q[2]!) / det;
		if (dist > 1e-6 && dist < best && dist < far) best = dist;
	}
	return best;
}

/** A plane of the model, y = a x + b z + c, over its plan. */
export interface Ramp {
	readonly a: number;
	readonly b: number;
	readonly c: number;
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}

/** The model's walkable slopes: planes of upward faces of a ramp's grade along x or z, WALK.minSide each way. */
export function rampsOf(t: Triangles): Ramp[] {
	const out: { a: number; b: number; c: number; x0: number; x1: number; z0: number; z1: number }[] =
		[];
	for (let i = 0; i < t.length; i += 9) {
		const ux = t[i + 3]! - t[i]!,
			uy = t[i + 4]! - t[i + 1]!,
			uz = t[i + 5]! - t[i + 2]!;
		const vx = t[i + 6]! - t[i]!,
			vy = t[i + 7]! - t[i + 1]!,
			vz = t[i + 8]! - t[i + 2]!;
		const nx = uy * vz - uz * vy,
			ny = uz * vx - ux * vz,
			nz = ux * vy - uy * vx;
		if (Math.abs(ny) < 1e-9) continue;
		const a = -nx / ny,
			b = -nz / ny;
		const grade = Math.hypot(a, b);
		if (grade < WALK.minGrade || grade > WALK.maxGrade) continue;
		if (Math.min(Math.abs(a), Math.abs(b)) > grade * 0.01) continue;
		const c = t[i + 1]! - a * t[i]! - b * t[i + 2]!;
		const xs = [t[i]!, t[i + 3]!, t[i + 6]!],
			zs = [t[i + 2]!, t[i + 5]!, t[i + 8]!];
		const same = out.find(
			(p) => Math.abs(p.a - a) < 1e-3 && Math.abs(p.b - b) < 1e-3 && Math.abs(p.c - c) < 0.02
		);
		if (same) {
			same.x0 = Math.min(same.x0, ...xs);
			same.x1 = Math.max(same.x1, ...xs);
			same.z0 = Math.min(same.z0, ...zs);
			same.z1 = Math.max(same.z1, ...zs);
		} else
			out.push({
				a,
				b,
				c,
				x0: Math.min(...xs),
				x1: Math.max(...xs),
				z0: Math.min(...zs),
				z1: Math.max(...zs)
			});
	}
	const big = out.filter((p) => p.x1 - p.x0 >= WALK.minSide && p.z1 - p.z0 >= WALK.minSide);
	// A slab's underside under its top: the top alone.
	return big.filter(
		(p) =>
			!big.some(
				(q) =>
					q !== p &&
					Math.abs(q.a - p.a) < 1e-3 &&
					Math.abs(q.b - p.b) < 1e-3 &&
					q.c > p.c &&
					q.c - p.c < 1 &&
					q.x0 < p.x1 &&
					p.x0 < q.x1 &&
					q.z0 < p.z1 &&
					p.z0 < q.z1
			)
	);
}

const at = (r: Ramp, x: number, z: number) => r.a * x + r.b * z + r.c;
const here = (b: Building) =>
	`${b.prefab!.id} at ${b.prefab!.x}, ${b.prefab!.z} turned ${Math.round((b.prefab!.yaw * 180) / Math.PI)}°`;

/** Every ramp of the model walked up, from half a metre in from its foot to half a metre short of its head. */
export function checkRamps(w: Walked, bad: string[]): number {
	const left = leftOut(w.b);
	const ramps = rampsOf(w.tris).filter((r) => {
		const x = (r.x0 + r.x1) / 2,
			z = (r.z0 + r.z1) / 2;
		if (left.some((q) => inside(q, x, at(r, x, z), z))) return false;
		// Reached from something to stand on at its foot (a floor, a deck, the street), a step at most.
		const alongX = Math.abs(r.a) > Math.abs(r.b);
		const up = (alongX ? r.a : r.b) > 0 ? 1 : -1;
		const fx = alongX ? (up > 0 ? r.x0 - 0.3 : r.x1 + 0.3) : x,
			fz = alongX ? z : up > 0 ? r.z0 - 0.3 : r.z1 + 0.3;
		const foot = at(r, alongX ? (up > 0 ? r.x0 : r.x1) : x, alongX ? z : up > 0 ? r.z0 : r.z1);
		return foot <= KERB + 0.4 || rayHit(w.tris, [fx, foot + 0.3, fz], [0, -1, 0], 0.7) < 0.7;
	});
	for (const r of ramps) {
		const alongX = Math.abs(r.a) > Math.abs(r.b);
		const up = (alongX ? r.a : r.b) > 0 ? 1 : -1;
		const [lo, hi] = alongX ? [r.x0, r.x1] : [r.z0, r.z1];
		const mid = alongX ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2;
		const [u0, u1] = up > 0 ? [lo + 0.5, hi - 0.5] : [hi - 0.5, lo + 0.5];
		const point = (u: number) => (alongX ? { x: u, z: mid } : { x: mid, z: u });
		const from = point(u0),
			to = point(u1);
		const start = at(r, from.x, from.z);
		const pilot = createPilot({ x: from.x, y: start, z: from.z }, 0);
		const done = walkTo(pilot, [{ ...to, within: 0.3 }], w.world, PILOT, { seconds: 20 });
		const end = at(r, done.pilot.position.x, done.pilot.position.z);
		const where = `${here(w.b)}: the ramp from ${from.x.toFixed(1)}, ${start.toFixed(2)}, ${from.z.toFixed(1)}`;
		if (done.reached !== 1)
			bad.push(
				`${where} not walked up: stopped at ${fmt(done.pilot)} (${Math.hypot(done.pilot.position.x - to.x, done.pilot.position.z - to.z).toFixed(2)} m short)`
			);
		else if (Math.abs(done.pilot.position.y - end) > WALK.near)
			bad.push(
				`${where}: at its head at ${done.pilot.position.y.toFixed(2)}, the model's slope at ${end.toFixed(2)}`
			);
	}
	return ramps.length;
}

const fmt = (p: Pilot) =>
	[p.position.x, p.position.y, p.position.z].map((v) => v.toFixed(2)).join(', ');

/** The model's plan bounds. */
function planOf(t: Triangles) {
	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	for (let i = 0; i < t.length; i += 3) {
		x0 = Math.min(x0, t[i]!);
		x1 = Math.max(x1, t[i]!);
		z0 = Math.min(z0, t[i + 2]!);
		z1 = Math.max(z1, t[i + 2]!);
	}
	return { x0, x1, z0, z1 };
}

/** Walked at square on from the street at lanes along each side: stopped where the model's wall is. */
export function checkWalls(w: Walked, bad: string[], lanes = 7): number {
	const plan = planOf(w.tris);
	const rooms = sealedRooms(w.b);
	let held = 0;
	const sides: { from: (f: number) => [number, number]; d: [number, number] }[] = [
		{ from: (f) => [plan.x0 + (plan.x1 - plan.x0) * f, plan.z1 + 2.5], d: [0, -1] },
		{ from: (f) => [plan.x0 + (plan.x1 - plan.x0) * f, plan.z0 - 2.5], d: [0, 1] },
		{ from: (f) => [plan.x1 + 2.5, plan.z0 + (plan.z1 - plan.z0) * f], d: [-1, 0] },
		{ from: (f) => [plan.x0 - 2.5, plan.z0 + (plan.z1 - plan.z0) * f], d: [1, 0] }
	];
	for (const s of sides)
		for (let k = 0; k < lanes; k++) {
			const [x, z] = s.from((k + 0.5) / lanes);
			const ground = KERB;
			const d = [s.d[0], 0, s.d[1]];
			const hits = [0.6, 1.0, 1.4].map((h) => rayHit(w.tris, [x, ground + h, z], d));
			const h = hits[0]!;
			if (!Number.isFinite(h) || Math.max(...hits) - Math.min(...hits) > 0.05) continue;
			// An opening into a sealed room is shut flush with its wall: no lane.
			let opening = false;
			for (let t = 0; t < h && !opening; t += 0.05)
				for (const y of [0.6, 1.0, 1.4])
					if (rooms.some((r) => inside(r, x + s.d[0] * t, ground + y, z + s.d[1] * t)))
						opening = true;
			if (opening) continue;
			// Something of the model the street's paving meets on the way (a step, a kerb): no square-on lane.
			if (Number.isFinite(rayHit(w.tris, [x, ground + 0.15, z], d, h - 0.05))) continue;
			// Something of the model over the lane lower than his head (a stair's landing, #1858): he
			// stops at its edge, not at the wall.
			const head = Math.min(
				...[1.6, PILOT.height - 0.05].map((y) => rayHit(w.tris, [x, ground + y, z], d, h - 0.05))
			);
			const meet = Math.min(h, head);
			// Something of the city's in the lane (a neighbour, a lamp, a planter): no lane of this building's.
			const ex = [Math.min(x, x + s.d[0] * h), Math.max(x, x + s.d[0] * h)],
				ez = [Math.min(z, z + s.d[1] * h), Math.max(z, z + s.d[1] * h)];
			const foreign = w.world
				.near(
					(ex[0]! + ex[1]!) / 2,
					(ez[0]! + ez[1]!) / 2,
					h / 2 + 1,
					ground + 0.3,
					ground + PILOT.height
				)
				.some((q) => {
					const c = q.center,
						e = q.half;
					const ours =
						c.x - e.x >= plan.x0 - 0.5 &&
						c.x + e.x <= plan.x1 + 0.5 &&
						c.z - e.z >= plan.z0 - 0.5 &&
						c.z + e.z <= plan.z1 + 0.5;
					if (ours || c.y + e.y < ground + 0.3 || c.y - e.y > ground + PILOT.height) return false;
					const r = PILOT.radius;
					return (
						c.x + e.x > ex[0]! - r &&
						c.x - e.x < ex[1]! + r &&
						c.z + e.z > ez[0]! - r &&
						c.z - e.z < ez[1]! + r
					);
				});
			if (foreign) continue;
			held++;
			const pilot = createPilot({ x, y: ground, z }, Math.atan2(s.d[0], s.d[1]));
			const target = { x: x + s.d[0] * (h + 2), z: z + s.d[1] * (h + 2) };
			const done = walkTo(pilot, [target], w.world, PILOT, { seconds: 8 });
			const went = (done.pilot.position.x - x) * s.d[0] + (done.pilot.position.z - z) * s.d[1];
			const stop = meet - PILOT.radius;
			// Never through it; short of it by no more than a reveal the bake shuts flush (a glazing bay).
			if (went - stop > WALK.near || stop - went > NOTCH + WALK.near)
				bad.push(
					`${here(w.b)}: walked at its wall from ${x.toFixed(1)}, ${z.toFixed(1)}, stopped ${went.toFixed(2)} m in, the drawn ${meet < h ? 'overhead edge' : 'wall'} ${meet.toFixed(2)} m in (${went > stop ? 'through it' : 'short of it'})`
				);
		}
	return held;
}

/** On every level face of the model with room to stand (WALK.floor) and headroom, the pilot stands at its height. */
export function checkFloors(w: Walked, bad: string[]): number {
	const t = w.tris;
	const left = leftOut(w.b);
	const rooms = sealedRooms(w.b);
	const seen = new Set<string>();
	let held = 0;
	for (let i = 0; i < t.length; i += 9) {
		const ux = t[i + 3]! - t[i]!,
			uy = t[i + 4]! - t[i + 1]!,
			uz = t[i + 5]! - t[i + 2]!;
		const vx = t[i + 6]! - t[i]!,
			vy = t[i + 7]! - t[i + 1]!,
			vz = t[i + 8]! - t[i + 2]!;
		const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
		const len = Math.hypot(n[0]!, n[1]!, n[2]!);
		// Level, either way it is wound (a slab's underside is no floor: no headroom over it, below).
		if (len < 1e-9 || Math.abs(n[1]!) / len < 0.999) continue;
		// Room for his feet: its inscribed circle (area over half its perimeter).
		const per = Math.hypot(ux, uz) + Math.hypot(vx, vz) + Math.hypot(ux - vx, uz - vz);
		if ((2 * (len / 2)) / per < WALK.floor / 2) continue;
		const x = t[i]! + (ux + vx) / 3,
			y = t[i + 1]! + (uy + vy) / 3,
			z = t[i + 2]! + (uz + vz) / 3;
		// The paving's own height is the street's; what the bake leaves out is no floor.
		if (y <= KERB + 0.05 || left.some((q) => inside(q, x, y, z))) continue;
		const key = `${Math.round(x)},${Math.round(y * 10)},${Math.round(z)}`;
		if (seen.has(key)) continue;
		seen.add(key);
		// Inside a sealed room (a floor its bake kept, seen through a doorway) is no floor of ours.
		if (rooms.some((q) => inside(q, x, y + 0.1, z))) continue;
		// Headroom for him, his radius round: nothing of the model over it for his height (a slab's
		// underside has its own top over it; a plinth's top has its column), and the face under all
		// of him (no ledge narrower than he is).
		const r = PILOT.radius;
		const round = [
			[0, 0],
			[r, 0],
			[-r, 0],
			[0, r],
			[0, -r]
		] as const;
		if (
			round.some(([dx, dz]) =>
				Number.isFinite(rayHit(t, [x + dx, y + 0.02, z + dz], [0, 1, 0], PILOT.height))
			)
		)
			continue;
		if (round.some(([dx, dz]) => !(rayHit(t, [x + dx, y + 0.05, z + dz], [0, -1, 0], 0.1) < 0.1)))
			continue;
		// Room round him: no wall within his radius (a column on a plinth, a parapet beside a ledge).
		if (
			round
				.slice(1)
				.some(([dx, dz]) =>
					[0.3, 1].some((h) => rayHit(t, [x, y + h, z], [dx / r, 0, dz / r], r + 0.05) < r + 0.05)
				)
		)
			continue;
		held++;
		let pilot = createPilot({ x, y: y + 0.3, z }, 0);
		for (let k = 0; k < 40; k++) {
			const p = pilot.position;
			const boxes = w.world.near(p.x, p.z, 2.5, p.y - 3, p.y + PILOT.height + 3);
			pilot = stepPilot(
				pilot,
				{ forward: 0, right: 0, turn: 0, tilt: 0, sprint: false },
				STEP_MS,
				PILOT,
				boxes
			).pilot;
		}
		if (!pilot.grounded || Math.abs(pilot.position.y - y) > WALK.near)
			bad.push(
				`${here(w.b)}: stood on its floor at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}: at ${fmt(pilot)}${pilot.grounded ? '' : ', falling'}`
			);
	}
	return held;
}
