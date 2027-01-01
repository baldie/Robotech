// What the tests of an Invid's sight and shots through a house share (#4293): the plain
// truth of what a straight line meets in one, worked out from its plan apart from the code
// under test, and lines that meet just what a case wants.
import type { PerimeterWall } from '../city/interior';
import { footprintOf } from '../city/ruin';
import type { XZ } from '../city/stairFrame';
import type { Vec3 } from '../math';
import { ray } from '../world/occlusion';
import { grown } from './openGround';
import { peekInsides } from './peek';
import { townOf } from './scout.checks';

const { sim, world } = townOf(5, '&saddlegun=off');
const insides = peekInsides(sim.layout);

/** What a line meets on the way in at a house and out of it. */
export type Way =
	/** In by a window, to somebody in there, with nothing between. */
	| 'window'
	/** In by a window, to somebody in there behind an inside wall. */
	| 'windowThenRoom'
	/** Somebody in there behind the outer wall. */
	| 'wall'
	/** In by a window and out by one on the far side, with nothing between. */
	| 'aligned'
	/** In by a window, and the far wall is blank there. */
	| 'offset'
	/** In by a window and out by one, with an inside wall between them. */
	| 'alignedThenRoom'
	/** The outer wall, and somebody on the far side of the house. */
	| 'solid';

/** So far (m) from the edge of any opening, or it is no case of one or the other. */
const SURE = 0.12;

/** Where the line crosses a-b on plan: how far along it (0..1), how far along the wall (m), and how high. */
function meets(from: Vec3, to: Vec3, a: XZ, b: XZ) {
	const [dx, dz] = [to.x - from.x, to.z - from.z];
	const [wx, wz] = [b[0] - a[0], b[1] - a[1]];
	const det = dx * wz - dz * wx;
	if (Math.abs(det) < 1e-9) return null;
	const k = ((a[0] - from.x) * wz - (a[1] - from.z) * wx) / det;
	const s = ((a[0] - from.x) * dz - (a[1] - from.z) * dx) / det;
	if (k <= 0 || k >= 1 || s < -0.01 || s > 1.01) return null;
	return { k, u: s * Math.hypot(wx, wz), y: from.y + (to.y - from.y) * k };
}

/** Whether (u, y) on `wall` is at a window, at none of its openings, or too near an edge to say. */
function at(wall: PerimeterWall, u: number, y: number): 'glass' | 'blank' | null {
	const holds = (h: { u0: number; u1: number; y0: number; y1: number }, by: number) =>
		u > h.u0 - by && u < h.u1 + by && y > h.y0 - by && y < h.y1 + by;
	if (wall.glass.some((g) => holds(g, -SURE))) return 'glass';
	return [...wall.glass, ...wall.holes].some((g) => holds(g, SURE)) ? null : 'blank';
}

/** What the line `from`, `to` meets in house `id`, on its ground floor; null where it is none of them. */
export function wayThrough(id: number, from: Vec3, to: Vec3): Way | null {
	const f = insides.inside(id).floors[0]!;
	const outer = f.perimeter
		.flatMap((w) => {
			const m = meets(from, to, w.a, w.b);
			return m ? [{ ...m, what: at(w, m.u, m.y) }] : [];
		})
		.sort((a, b) => a.k - b.k);
	const [first, last] = outer;
	if (!first?.what || outer.length > 2 || outer.some((o) => o.y < f.y + 0.3)) return null;
	if (first.y > f.ceiling - 0.3 || (last && !last.what)) return null;
	const rooms = f.walls.flatMap((w) => {
		const m = meets(from, to, w.a, w.b);
		if (!m) return [];
		const gap = w.gaps.find((g) => m.u > g.from - SURE && m.u < g.to + SURE);
		return [gap ? null : ('wall' as const)];
	});
	if (rooms.includes(null)) return null;
	const room = rooms.length > 0;
	if (first.what === 'blank') return last ? 'solid' : 'wall';
	if (!last) return room ? 'windowThenRoom' : 'window';
	if (last.what === 'glass') return room ? 'alignedThenRoom' : 'aligned';
	return room ? null : 'offset';
}

/** A line of the kind asked for: from an eye or a muzzle, through house `building`, to so high over somebody's soles. */
export interface Line {
	readonly building: number;
	readonly from: Vec3;
	readonly soles: Vec3;
}

const plans = sim.layout.buildings.map(footprintOf);
const clear = (p: { x: number; z: number }, by: number) =>
	!plans.some((r) => {
		const g = grown(r, by);
		return p.x > g.x0 && p.x < g.x1 && p.z > g.z0 && p.z < g.z1;
	});
/** The town's own houses of one storey, whose windows are a facade's. */
const HOUSES = sim.layout.buildings.flatMap((b, id) =>
	!b.prefab && insides.inside(id).floors.length === 1 ? [id] : []
);
/** The ways about a spot that are tried, a turn of them, in no order that favours a side. */
const TURNS = Array.from({ length: 24 }, (_, k) => (((k * 7) % 24) * Math.PI) / 12 + 0.05);

type Wanted = readonly [way: Way, high: number, tall: number, off: readonly [number, number]];

/**
 * Lines `way` through `building`, from `high` over the street, at `tall` over the soles of
 * somebody: from between `near` and `far` off (m), with nothing else standing between.
 */
function* linesAt(building: number, [way, high, tall, [near, far]]: Wanted): Generator<Line> {
	const within = way === 'window' || way === 'windowThenRoom' || way === 'wall';
	const g = grown(plans[building]!, within ? -0.8 : 3);
	const floor = within ? insides.inside(building).floors[0]!.y : 0;
	for (let x = g.x0; x <= g.x1; x += 1.3)
		for (let z = g.z0; z <= g.z1; z += 1.3) {
			if (!within && !clear({ x, z }, 0.6)) continue;
			const soles = { x, y: floor, z };
			const to = { x, y: floor + tall, z };
			for (const a of TURNS)
				for (let d = near; d <= far; d += 5) {
					const from = { x: x + Math.sin(a) * d, y: high, z: z + Math.cos(a) * d };
					if (wayThrough(building, from, to) !== way || !clear(from, 2)) continue;
					const other = ray(world.sight.occluders, from, to, 'enemySight', {
						skip: (e) => e.building === building
					});
					if (!other) yield { building, from, soles };
				}
		}
}

/** Every such line, house by house. */
export function* lines(...wanted: Wanted): Generator<Line> {
	for (const id of HOUSES) yield* linesAt(id, wanted);
}

const found = new Map<string, readonly Line[]>();
/** The first such line at each of the first `n` houses with one. */
export function some(n: number, ...wanted: Wanted): readonly Line[] {
	const key = JSON.stringify([n, wanted]);
	let out = found.get(key);
	if (!out) {
		const all: Line[] = [];
		for (const id of HOUSES) {
			if (all.length === n) break;
			const { value } = linesAt(id, wanted).next();
			if (value) all.push(value as Line);
		}
		found.set(key, (out = all));
	}
	return out;
}
