// The air over a slanted roof is air (#793), shared by two test files (#472):
// slantShots.test.ts checks a seeded sample of the wedges, in ci:fast;
// slantShots.sweep.test.ts every wedge of several cities, in `npm test`,
// `npm run ci` and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
//
// What David saw: a line of bullet holes and their smoke hanging in the air
// over a slanted glass roof, where the top storey would be were the roof flat.
// The city's collision box for a wedge was its whole rect up to y1. Each
// check here is a ray, a sphere or a probe in that air, or on the slant.
import { expect, it } from 'vitest';
import { pushOut, raycast, slopePlane, type Box } from '../collision/proxy';
import { castSurface, scorchSurfaces } from '../exhaust/scorch';
import { heightAbove } from '../gear/gear';
import { createHolePool, layHole } from '../gun/holes';
import type { Vec3 } from '../math';
import { clearLine, groundAt, mindWorld } from '../mind/world';
import { cityProxies } from './biome';
import type { CityLayout, Part } from './layout';
import { macrossCity } from './levels';
import { wallTopAt } from './stairFrame';

/** Every building with a slanted roof: its id, its wedge part and that part's collision box. */
export function slantedOf(
	layout: CityLayout
): { id: number; part: Part; box: Box; boxes: readonly Box[] }[] {
	const proxies = cityProxies(layout, [], { cars: false });
	const out: { id: number; part: Part; box: Box; boxes: readonly Box[] }[] = [];
	let n = 0;
	layout.buildings.forEach((b, id) => {
		const boxes = proxies.slice(n, n + b.parts.length);
		b.parts.forEach((part, k) => {
			if (part.shape === 'wedge' && part.slope && part.slope.drop > 0)
				out.push({ id, part, box: boxes[k]!, boxes });
		});
		n += b.parts.length;
	});
	return out;
}

const concrete = () => 'concrete' as const;

const CITIES = new Map<number, CityLayout>();
/** Macross City for `seed`, built once for every check that asks (a city takes seconds). */
export function cityOf(seed: number): CityLayout {
	let c = CITIES.get(seed);
	if (!c) CITIES.set(seed, (c = macrossCity(seed)));
	return c;
}

/** A point on the part's plan: `u` 0..1 from the high side to the low side, `v` 0..1 across. */
function onPlan(p: Part, u: number, v: number): { x: number; z: number } {
	const side = p.slope!.side;
	const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
	if (side[0] === 'x') {
		const x = side === 'x0' ? lerp(p.x1, p.x0, u) : lerp(p.x0, p.x1, u);
		return { x, z: lerp(p.z0, p.z1, v) };
	}
	const z = side === 'z0' ? lerp(p.z1, p.z0, u) : lerp(p.z0, p.z1, u);
	return { x: lerp(p.x0, p.x1, v), z };
}

/** Everything wrong with how the city's solids treat building `id`'s slanted roof. */
export function slantShotFaults(
	layout: CityLayout,
	entry: { id: number; part: Part; box: Box; boxes: readonly Box[] }
): string[] {
	const { id, part: p, box, boxes } = entry;
	const faults: string[] = [];
	const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;
	const surfaces = scorchSurfaces(boxes);
	const alongX = p.slope!.side[0] === 'z';
	// Along the ridge: the axis the slant does not fall along.
	const ridge: Vec3 = alongX ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 };
	const span = alongX ? p.x1 - p.x0 : p.z1 - p.z0;

	if (!box.slope) faults.push(`building ${id}: its collision box has no slant`);

	// The air over the slant: rays along the ridge, from outside one end to past the other.
	for (const u of [0.3, 0.6, 0.9])
		for (const v of [0.5]) {
			const at = onPlan(p, u, v);
			const top = wallTopAt(p, at.x, at.z);
			if (p.y1 - top < 1) continue;
			const y = (top + p.y1) / 2;
			const start = alongX
				? { x: p.x0 - 5, y, z: at.z }
				: { x: at.x, y, z: p.z0 - 5 };
			const length = span + 10;
			if (raycast(boxes, start, ridge, length) !== null)
				faults.push(`building ${id}: a round at ${y.toFixed(1)} m over the slant (u ${u}) hits`);
			if (castSurface(surfaces, start, ridge, length))
				faults.push(`building ${id}: a mark lands in the air over the slant (u ${u})`);
			// A round fired at that air, as David saw: no hole there.
			const pool = createHolePool(8);
			const to = { x: at.x, y, z: at.z };
			const from = alongX ? { ...to, x: p.x0 - 40 } : { ...to, z: p.z0 - 40 };
			if (layHole(pool, surfaces, from, to, 0, concrete))
				faults.push(`building ${id}: a bullet hole hangs in the air over the slant (u ${u})`);
			// Nothing to stand on, and nothing to graze, there.
			if (pushOut(boxes, to, 0.5))
				faults.push(`building ${id}: a sphere in the air over the slant is pushed`);
		}

	// The slant itself: straight down onto it.
	const plane = slopePlane(box);
	for (const u of [0.05, 0.5, 0.95])
		for (const v of [0.2, 0.8]) {
			const at = onPlan(p, u, v);
			const top = wallTopAt(p, at.x, at.z);
			const from = { x: at.x, y: p.y1 + 5, z: at.z };
			const down = { x: 0, y: -1, z: 0 };
			const d = raycast(boxes, from, down, 50);
			if (d === null || !near(from.y - d, top, 1e-4))
				faults.push(
					`building ${id}: a round down onto the slant (u ${u}) meets ${d === null ? 'nothing' : (from.y - d).toFixed(3)}, not ${top.toFixed(3)}`
				);
			const hit = castSurface(surfaces, from, down, 50);
			if (!hit || !near(hit.point.y, top, 1e-4))
				faults.push(`building ${id}: a mark down onto the slant (u ${u}) is not on it`);
			else if (plane && Math.abs(hit.normal.y - plane.normal.y) > 1e-9)
				faults.push(`building ${id}: a mark on the slant (u ${u}) faces ${hit.normal.y}, not the slant`);
			// A hole laid there sits on the slant, on the plan.
			const pool = createHolePool(8);
			const mark = layHole(pool, surfaces, from, { x: at.x, y: top, z: at.z }, 0, concrete);
			if (!mark) faults.push(`building ${id}: a round onto the slant (u ${u}) leaves no hole`);
			else {
				const on = wallTopAt(p, mark.x, mark.z);
				const inPlan =
					mark.x >= p.x0 - 1e-6 &&
					mark.x <= p.x1 + 1e-6 &&
					mark.z >= p.z0 - 1e-6 &&
					mark.z <= p.z1 + 1e-6;
				if (!inPlan || !near(mark.y, on, 1e-4))
					faults.push(
						`building ${id}: a hole on the slant (u ${u}) is at ${mark.y.toFixed(3)}, the slant at ${on.toFixed(3)}`
					);
			}
			// It is ground where it is: a craft 3 m over it is 3 m up.
			const h = heightAbove(boxes, { x: at.x, y: top + 3, z: at.z });
			if (!near(h, 3, 1e-4))
				faults.push(`building ${id}: 3 m over the slant (u ${u}) reads ${h.toFixed(3)} m up`);
		}

	// The walls under it still stop a round: the low wall, a storey under its top.
	const low = onPlan(p, 1, 0.5);
	const lowTop = wallTopAt(p, low.x, low.z);
	if (lowTop - 2 > p.y0) {
		const out: Vec3 = (() => {
			const s = p.slope!.side;
			return s === 'x0'
				? { x: -1, y: 0, z: 0 }
				: s === 'x1'
					? { x: 1, y: 0, z: 0 }
					: s === 'z0'
						? { x: 0, y: 0, z: -1 }
						: { x: 0, y: 0, z: 1 };
		})();
		const from = { x: low.x + out.x * 10, y: lowTop - 2, z: low.z + out.z * 10 };
		const into = { x: -out.x, y: 0, z: -out.z };
		const d = raycast(boxes, from, into, 30);
		if (d === null || !near(d, 10, 1e-4))
			faults.push(`building ${id}: a round at the low wall meets ${d}, not the wall at 10 m`);
	}
	return faults;
}

/** Registers the checks for every `every`th slanted roof of each city seed. */
export function slantShotsChecks(seeds: readonly number[], every: number): void {
	for (const seed of seeds) {
		it(`city ${seed}: rounds, marks and landings meet the slant, not the air over it`, () => {
			const layout = cityOf(seed);
			const all = slantedOf(layout);
			expect(all.length).toBeGreaterThan(0);
			const faults = all.filter((_, i) => i % every === 0).flatMap((e) => slantShotFaults(layout, e));
			expect(faults).toEqual([]);
		});
		it(`city ${seed}: the enemy's eyes see across the air over a slant`, () => {
			const layout = cityOf(seed);
			const world = mindWorld(layout, false);
			const faults: string[] = [];
			slantedOf(layout)
				.filter((_, i) => i % every === 0)
				.forEach(({ id, part: p }) => {
					const alongX = p.slope!.side[0] === 'z';
					const at = onPlan(p, 0.8, 0.5);
					const top = wallTopAt(p, at.x, at.z);
					if (p.y1 - top < 1) return;
					const y = (top + p.y1) / 2;
					// Only across this part: from end to end, just inside its plan.
					const [a, b] = alongX
						? [
								{ x: p.x0 + 0.01, z: at.z },
								{ x: p.x1 - 0.01, z: at.z }
							]
						: [
								{ x: at.x, z: p.z0 + 0.01 },
								{ x: at.x, z: p.z1 - 0.01 }
							];
					// The line stays inside this part's plan, so nothing else stands across it.
					if (!clearLine(world, a.x, y, a.z, b.x, y, b.z))
						faults.push(`building ${id}: the eye cannot see across the air over its slant`);
					const under = top - 1;
					if (under > p.y0 && clearLine(world, a.x, under, a.z, b.x, under, b.z))
						faults.push(`building ${id}: the eye sees through the storey under its slant`);
					const g = groundAt(world, at.x, at.z, top + 1);
					if (Math.abs(g - top) > 1e-6)
						faults.push(`building ${id}: the mind's ground on the slant is ${g}, not ${top}`);
				});
			expect(faults).toEqual([]);
		});
	}
}

