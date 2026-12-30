// What the searching eye's tests share (#3237): a town whose houses it can look
// into, a Scout come to peek in at one, and the plain truth of what a line from
// its eye to a spot meets, worked out apart from the code under test.
import type { Interior } from '../city/interior';
import type { XZ } from '../city/stairFrame';
import { sightLine } from '../guide/alert';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { peekInsides } from './peek';
import { scoutPeeking } from './peekPose';
import { SCOUT, stepScout, type Scout, type ScoutStep, type ScoutWorld } from './scout';
import { at, townOf } from './scout.checks';

export const SEED = 5;
/** Its side toward high x. */
export const EAST_SIDE = 1;

export const { sim, world: plain } = townOf(SEED);
/** The town with the toggle on. */
export const world: ScoutWorld = { ...plain, peek: peekInsides(sim.layout) };

/** A house of one storey with regular windows and clear sides, and one with wide windows. */
const allSides = (id: number) => [0, 1, 2, 3].every((side) => !!scoutPeeking(world, id, side));
export const HOUSE = sim.layout.buildings.findIndex(
	(b, id) => !b.prefab && b.parts[0]!.y1 === 4 && b.parts[0]!.facade === 'house' && allSides(id)
);
export const WIDE = sim.layout.buildings.findIndex(
	(b, id) => !b.prefab && b.parts[0]!.facade === 'housewide' && allSides(id)
);

/** The Scout just come to `side` of `house`, having lost its quarry. */
export const peeker = (house = HOUSE, side = EAST_SIDE, w = world): Scout =>
	scoutPeeking(w, house, side)!;

/** `s` for `seconds`, its quarry stood at `where` (null: nobody), until `until`. */
export function peekOn(
	s: Scout,
	seconds: number,
	where: Vec3 | null,
	{ w = world, until = () => false }: { w?: ScoutWorld; until?: (s: ScoutStep) => boolean } = {}
): ScoutStep[] {
	const steps: ScoutStep[] = [];
	for (let k = 0; k < (seconds * 1000) / STEP_MS; k++) {
		const quarry = where && { position: where, afoot: true };
		const step = stepScout(s, quarry, w, STEP_MS);
		steps.push(step);
		s = step.scout;
		if (until(step)) break;
	}
	return steps;
}

export const eyeOf = (s: Scout): Vec3 => ({ ...s.position, y: s.position.y + SCOUT.eye });

/** Spots a metre apart on the ground floor of `inside`, half a metre and more off its outside walls. */
export function floorSpots(inside: Interior): Vec3[] {
	const f = inside.floors[0]!;
	const xs = f.outline.map((p) => p[0]);
	const zs = f.outline.map((p) => p[1]);
	const out: Vec3[] = [];
	for (let x = Math.min(...xs) + 0.85; x < Math.max(...xs) - 0.5; x++)
		for (let z = Math.min(...zs) + 0.85; z < Math.max(...zs) - 0.5; z++) out.push(at(x, z, f.y));
	return out;
}

/** The ground floor's wall toward high x, and where along z its windows are. */
export function eastSide(inside: Interior) {
	const wall = inside.floors[0]!.perimeter.find((w) => w.out[0] === 1)!;
	const way = Math.sign(wall.b[1] - wall.a[1]);
	const windows = wall.glass
		.map(({ u0, u1 }) => [wall.a[1] + u0 * way, wall.a[1] + u1 * way].sort((a, b) => a - b))
		.sort((a, b) => a[0]! - b[0]!) as [number, number][];
	return {
		wall,
		/** The middle of the window nearest `z`. */
		windowAt: (z: number) =>
			windows
				.map(([a, b]) => (a + b) / 2)
				.reduce((p, q) => (Math.abs(q - z) < Math.abs(p - z) ? q : p)),
		/** The middle of the wall between the window `z` is in and the next. */
		besideWindow: (z: number) => {
			const k = Math.max(
				1,
				windows.findIndex(([a, b]) => a < z && b > z)
			);
			return (windows[k - 1]![1] + windows[k]![0]) / 2;
		}
	};
}

const side = (o: XZ, d: XZ, r: XZ) => (d[0] - o[0]) * (r[1] - o[1]) - (d[1] - o[1]) * (r[0] - o[0]);
const crosses = (p: XZ, q: XZ, a: XZ, b: XZ) =>
	side(p, q, a) > 0 !== side(p, q, b) > 0 && side(a, b, p) > 0 !== side(a, b, q) > 0;

/**
 * Whether the straight line from `eye` to `p` goes through solid inside wall,
 * over a doorway counting, or on through a second wall by whatever way.
 */
export function throughWall(inside: Interior, eye: Vec3, p: Vec3): boolean {
	const [from, to]: XZ[] = [
		[eye.x, eye.z],
		[p.x, p.z]
	];
	const met = inside.floors[0]!.walls.filter((w) => crosses(from!, to!, w.a, w.b));
	const solid = met.some((w) => {
		const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
		const on = (u: number): XZ => [
			w.a[0] + ((w.b[0] - w.a[0]) * u) / l,
			w.a[1] + ((w.b[1] - w.a[1]) * u) / l
		];
		return !w.gaps.some((g) => {
			if (!crosses(from!, to!, on(g.from), on(g.to))) return false;
			const da = side(from!, to!, w.a);
			const db = side(from!, to!, w.b);
			const [hx, hz] = on((da / (da - db)) * l);
			const k = Math.hypot(hx - eye.x, hz - eye.z) / Math.hypot(p.x - eye.x, p.z - eye.z);
			return eye.y + (p.y - eye.y) * k < g.top;
		});
	});
	return solid || met.length > 1;
}

/** Whether the town's own eyes (guide/alert, by the facade's table) see from `eye` in at a window to `p`. */
export const inAtWindow = (eye: Vec3, p: Vec3): boolean =>
	sightLine(world.sight, eye, p) === 'window';
