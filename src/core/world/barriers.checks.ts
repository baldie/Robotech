import { floorBelow } from '../collision/floor';
import { edgeRails, PARAPET } from '../city/roofs';
import type { CityLayout } from '../city/layout';
import { levelsOf } from '../city/levels';
import { TUNNEL } from '../city/tunnel';
import type { Interior } from '../city/interior';
import { RAIL } from '../city/interior';
import { STEP_MS } from '../loop';
import { createPilot, PILOT, pushClear, stepPilot, type Pilot } from '../onfoot/pilot';
import type { FootWorld } from '../onfoot/world';
import {
	BALUSTRADE,
	overpassRails,
	RAMP_RAIL_THICK,
	rampRail,
	terraceRails,
	TRAM_RAIL_OFF,
	tramStairRails,
	type Extent,
	type RailLine
} from './barriers';
import { FOOTBRIDGE_RAIL } from './structure';

/**
 * Every barrier the pilot walks against (#1089), shared by the sample
 * (barriers.test) and the sweep (barriers.sweep.test): each kind's rails as
 * lines, and the pilot's capsule walked into each from every side it can
 * stand on, straight and at an angle, and along it. No part of the capsule
 * may cross a rail, and a walk along one must not snag.
 */

/** Every kind of barrier out in the city or in a building the pilot meets. */
export const BARRIER_KINDS = [
	'footbridge',
	'terrace',
	'overpass',
	'roadRamp',
	'tramStair',
	'roofParapet',
	'roofRail',
	'stairRail',
	'tunnelParapet'
] as const;
export type BarrierKind = (typeof BARRIER_KINDS)[number];

/** A barrier as a line on plan, its foot `ya` over a and `yb` over b, `thick` through. */
export interface Barrier {
	readonly kind: BarrierKind;
	readonly a: { readonly x: number; readonly z: number };
	readonly b: { readonly x: number; readonly z: number };
	readonly ya: number;
	readonly yb: number;
	readonly thick: number;
	/** How tall over its foot. */
	readonly height: number;
}

/** An upright extent as a barrier along its longer side. */
function ofExtent(kind: BarrierKind, e: Extent): Barrier {
	const alongX = e.x1 - e.x0 >= e.z1 - e.z0;
	const c = alongX ? (e.z0 + e.z1) / 2 : (e.x0 + e.x1) / 2;
	return {
		kind,
		a: alongX ? { x: e.x0, z: c } : { x: c, z: e.z0 },
		b: alongX ? { x: e.x1, z: c } : { x: c, z: e.z1 },
		ya: e.y0,
		yb: e.y0,
		thick: alongX ? e.z1 - e.z0 : e.x1 - e.x0,
		height: e.y1 - e.y0
	};
}

const ofLine = (kind: BarrierKind, l: RailLine, thick: number, height: number): Barrier => ({
	kind,
	...l,
	thick,
	height
});

/** The kinds out in the city, and those in a building (built from its inside). */
export const CITY_BARRIERS: readonly BarrierKind[] = [
	'footbridge',
	'terrace',
	'overpass',
	'roadRamp',
	'tramStair',
	'tunnelParapet'
];
export const BUILDING_BARRIERS: readonly BarrierKind[] = ['roofParapet', 'roofRail', 'stairRail'];

const xz = (p: readonly [number, number]) => ({ x: p[0], z: p[1] });

/**
 * The barriers of `kind` in `layout`. The buildings' (roofs, stairs) come
 * from their insides, through `interiorOf`: every building's, or those in `ids`.
 */
export function barriersOf(
	layout: CityLayout,
	kind: BarrierKind,
	interiorOf: (id: number) => Interior,
	ids: readonly number[] = layout.buildings.map((_, i) => i)
): Barrier[] {
	const lv = levelsOf(layout);
	switch (kind) {
		case 'footbridge': {
			const t = FOOTBRIDGE_RAIL.thickness;
			return layout.bridges.flatMap((b) => {
				const at = (e: Omit<Extent, 'y0' | 'y1'>) =>
					ofExtent(kind, { ...e, y0: b.y, y1: b.y + FOOTBRIDGE_RAIL.height });
				return b.axis === 'x'
					? [
							at({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z0 + t }),
							at({ x0: b.x0, x1: b.x1, z0: b.z1 - t, z1: b.z1 })
						]
					: [
							at({ x0: b.x0, x1: b.x0 + t, z0: b.z0, z1: b.z1 }),
							at({ x0: b.x1 - t, x1: b.x1, z0: b.z0, z1: b.z1 })
						];
			});
		}
		case 'terrace':
			return lv.terraces.flatMap((t) =>
				terraceRails(t, lv.ramps, lv.overpasses).map((e) => ofExtent(kind, e))
			);
		case 'overpass':
			return lv.overpasses.flatMap((o) => overpassRails(o).map((e) => ofExtent(kind, e)));
		case 'roadRamp':
			return lv.ramps.flatMap((r) => {
				const l = rampRail(r);
				return l ? [ofLine(kind, l, RAMP_RAIL_THICK, BALUSTRADE.height)] : [];
			});
		case 'tramStair': {
			const tram = lv.tram;
			return (tram?.stations ?? []).flatMap((s) =>
				tramStairRails(tram!, s).map((l) => ofLine(kind, l, 2 * TRAM_RAIL_OFF, BALUSTRADE.height))
			);
		}
		case 'roofParapet':
		case 'roofRail': {
			const out: Barrier[] = [];
			for (const id of ids) {
				const b = layout.buildings[id]!;
				const roof = interiorOf(id).roof;
				if (!roof) continue;
				const top = b.parts.at(-1)!;
				if (kind === 'roofParapet' && roof.edge === 'parapet') {
					const { x0, x1, z0, z1, y1 } = top;
					const w = PARAPET.width;
					const e = (r: Omit<Extent, 'y0' | 'y1'>) =>
						ofExtent(kind, { ...r, y0: y1, y1: y1 + PARAPET.height });
					out.push(
						e({ x0, x1, z0, z1: z0 + w }),
						e({ x0, x1, z0: z1 - w, z1 }),
						e({ x0, x1: x0 + w, z0: z0 + w, z1: z1 - w }),
						e({ x0: x1 - w, x1, z0: z0 + w, z1: z1 - w })
					);
				}
				if (kind === 'roofRail' && roof.edge === 'rail')
					for (const r of edgeRails(top))
						out.push({
							kind,
							a: xz(r.a),
							b: xz(r.b),
							ya: top.y1,
							yb: top.y1,
							thick: 0.2,
							height: RAIL
						});
			}
			return out;
		}
		case 'stairRail': {
			const out: Barrier[] = [];
			for (const id of ids) {
				const inside = interiorOf(id);
				for (const r of [...inside.stair.rails, ...inside.wells.flatMap((w) => w.rails)])
					out.push({
						kind,
						a: xz(r.a),
						b: xz(r.b),
						ya: r.y0,
						yb: r.y1,
						thick: 0.08,
						height: r.height
					});
			}
			return out;
		}
		case 'tunnelParapet': {
			const t = layout.tunnel;
			if (!t) return [];
			const { parapet, parapetRise } = TUNNEL;
			return t.mouths.flatMap((m) =>
				[
					{ z0: t.z0 - parapet, z1: t.z0 },
					{ z0: t.z1, z1: t.z1 + parapet }
				].map((z) => ofExtent(kind, { x0: m.x0, x1: m.x1, y0: 0, y1: parapetRise, ...z }))
			);
		}
	}
}

/** Where along a barrier, from a (0) to b (1), the checks stand to walk into it. */
const ALONG = [0.5, 0.3, 0.7] as const;
/** How far off a barrier's face the pilot sets out, m. */
const OFF = 1;
/** How far into a capsule's radius a barrier may come: the pushes' rounding, m. */
const SLACK = 0.02;
/** The ways into a barrier: straight on, and 45° either way. */
const ANGLES = [0, Math.PI / 4, -Math.PI / 4] as const;

const near = (world: Pick<FootWorld, 'near'>, x: number, z: number, y: number) => [
	...world.near(x, z, 3, y - 3, y + PILOT.height + 3)
];

interface Frame {
	readonly u: { x: number; z: number };
	readonly n: { x: number; z: number };
	readonly length: number;
}

function frameOf(b: Barrier): Frame {
	const dx = b.b.x - b.a.x,
		dz = b.b.z - b.a.z;
	const length = Math.hypot(dx, dz);
	const u = { x: dx / length, z: dz / length };
	return { u, n: { x: -u.z, z: u.x }, length };
}

/** The pilot's place against the barrier: along it from a, and out from its line on side `s`. */
function local(b: Barrier, f: Frame, p: { x: number; z: number }, s: number) {
	const rx = p.x - b.a.x,
		rz = p.z - b.a.z;
	return { along: rx * f.u.x + rz * f.u.z, out: s * (rx * f.n.x + rz * f.n.z) };
}

/** Where the pilot can stand `OFF` from the barrier on side `s` (1: its left of a→b), or null. */
function startOn(
	world: Pick<FootWorld, 'near'>,
	b: Barrier,
	f: Frame,
	s: number,
	off = OFF
): { x: number; y: number; z: number; t: number } | null {
	for (const t of ALONG) {
		const foot = b.ya + (b.yb - b.ya) * t;
		const x = b.a.x + f.u.x * f.length * t + f.n.x * s * (b.thick / 2 + off);
		const z = b.a.z + f.u.z * f.length * t + f.n.z * s * (b.thick / 2 + off);
		const boxes = near(world, x, z, foot);
		const y = floorBelow(boxes, x, foot + PILOT.stepUp, z);
		if (!(Math.abs(y - foot) <= 0.5)) continue;
		const q = { x, z };
		pushClear(boxes, q, y + PILOT.stepUp, y + PILOT.headroom, PILOT.radius);
		if (Math.hypot(q.x - x, q.z - z) > 1e-3) continue;
		return { x, y, z, t };
	}
	return null;
}

/**
 * Is the way from `a`, `want` metres along (ux, uz), clear of everything but
 * the barrier itself (the boxes on its line)? Sampled every 10 cm, the capsule
 * a little fatter than the pilot's.
 */
function clearAlong(
	world: Pick<FootWorld, 'near'>,
	b: Barrier,
	f: Frame,
	a: { x: number; y: number; z: number },
	ux: number,
	uz: number,
	want: number
): boolean {
	const n = Math.max(1, Math.ceil(want / 0.1));
	for (let k = 0; k <= n; k++) {
		const x = a.x + (ux * want * k) / n,
			z = a.z + (uz * want * k) / n;
		const y = a.y + ((b.yb - b.ya) * (ux * f.u.x + uz * f.u.z) * want * k) / n / f.length;
		const others = near(world, x, z, y).filter((o) => {
			const l = local(b, f, o.center, 1);
			return Math.abs(l.out) > b.thick / 2 + 0.02 || l.along < -0.5 || l.along > f.length + 0.5;
		});
		const q = { x, z };
		pushClear(others, q, y + PILOT.stepUp, y + PILOT.headroom, PILOT.radius + 0.05);
		if (Math.hypot(q.x - x, q.z - z) > 1e-3) return false;
	}
	return true;
}

const label = (b: Barrier) =>
	`${b.kind} (${b.a.x.toFixed(1)}, ${b.a.z.toFixed(1)})→(${b.b.x.toFixed(1)}, ${b.b.z.toFixed(1)}) at ${b.ya.toFixed(1)}`;

const GO = { forward: 1, right: 0, turn: 0, tilt: 0, sprint: false } as const;

/** The result of walking at one barrier: what went wrong, and the sides it could be walked at. */
export interface BarrierWalk {
	readonly bad: string[];
	readonly sides: number;
}

/**
 * Walks the pilot at barrier `b` from each side it can stand on: straight
 * in, and at 45° either way, for `seconds`. While it is alongside the
 * barrier (a radius in from either end), the capsule's edge never comes
 * nearer the barrier's face than `SLACK`; anywhere along it, its centre
 * never crosses. Then along it, just clear of it, from 0.2 to 0.8 of its
 * length: it gets there, without snagging.
 */
export function walkAtBarrier(
	world: Pick<FootWorld, 'near'>,
	b: Barrier,
	seconds = 1.2
): BarrierWalk {
	const bad: string[] = [];
	const f = frameOf(b);
	const r = PILOT.radius;
	let sides = 0;
	for (const s of [1, -1]) {
		const start = startOn(world, b, f, s);
		if (!start) continue;
		sides++;
		for (const angle of ANGLES) {
			// Into the barrier: -n·s, turned by `angle`.
			const ix = -f.n.x * s,
				iz = -f.n.z * s;
			const dx = ix * Math.cos(angle) + iz * Math.sin(angle);
			const dz = -ix * Math.sin(angle) + iz * Math.cos(angle);
			let pilot: Pilot = createPilot(start, Math.atan2(dx, dz));
			let worst = Infinity;
			for (let k = 0; k < (seconds * 1000) / STEP_MS; k++) {
				const p = pilot.position;
				pilot = stepPilot(pilot, GO, STEP_MS, PILOT, near(world, p.x, p.z, p.y)).pilot;
				const l = local(b, f, pilot.position, s);
				if (l.along < 0 || l.along > f.length) continue;
				const gap = l.out - b.thick / 2;
				if (l.out < 0) {
					bad.push(`${label(b)}: side ${s} at ${angle.toFixed(2)}: crossed`);
					worst = -Infinity;
					break;
				}
				if (l.along >= r && l.along <= f.length - r) worst = Math.min(worst, gap);
			}
			if (worst > -Infinity && worst < r - SLACK)
				bad.push(
					`${label(b)}: side ${s} at ${angle.toFixed(2)}: the body ${(r - worst).toFixed(2)} m into it`
				);
		}
		// Along it, just clear of its face.
		if (f.length >= 2) {
			const off = r + 0.05;
			const a = startOn(world, b, f, s, off);
			if (!a) continue;
			const target = a.t < 0.5 ? 0.8 : 0.2;
			const sign = target > a.t ? 1 : -1;
			const ux = f.u.x * sign,
				uz = f.u.z * sign;
			const want = Math.abs(target - a.t) * f.length;
			// Only a walk nothing but the barrier stands in the way of: a desk by a stair's rail is no snag.
			if (!clearAlong(world, b, f, a, ux, uz, want)) continue;
			let pilot: Pilot = createPilot(a, Math.atan2(ux, uz));
			const steps = Math.ceil(((want / PILOT.jog) * 1.6 + 0.4) * (1000 / STEP_MS));
			const from = local(b, f, a, s);
			let got = 0;
			for (let k = 0; k < steps; k++) {
				const p = pilot.position;
				pilot = stepPilot(pilot, GO, STEP_MS, PILOT, near(world, p.x, p.z, p.y)).pilot;
				got = Math.max(got, sign * (local(b, f, pilot.position, s).along - from.along));
				if (got >= want) break;
			}
			if (got < want - 0.3)
				bad.push(
					`${label(b)}: side ${s}: walking along it snagged after ${got.toFixed(2)} of ${want.toFixed(2)} m`
				);
		}
	}
	return { bad, sides };
}

/**
 * Walks every barrier of every kind in `kinds` in `layout` (up to `most`
 * of each, spread along the list; the buildings' only in `ids`), and returns
 * what went wrong and how many of each kind were walked at from at least one side.
 */
export function checkBarriers(
	layout: CityLayout,
	world: FootWorld,
	kinds: readonly BarrierKind[] = BARRIER_KINDS,
	{ most = Infinity, ids }: { most?: number; ids?: readonly number[] } = {}
): { bad: string[]; walked: Record<string, number> } {
	const bad: string[] = [];
	const walked: Record<string, number> = {};
	for (const kind of kinds) {
		const all = barriersOf(layout, kind, (id) => world.interior(id), ids);
		const pick =
			all.length <= most
				? all
				: Array.from({ length: most }, (_, i) => all[Math.floor(((i + 0.5) * all.length) / most)]!);
		walked[kind] = 0;
		for (const b of pick) {
			const w = walkAtBarrier(world, b);
			bad.push(...w.bad);
			if (w.sides > 0) walked[kind]++;
		}
	}
	return { bad, walked };
}
