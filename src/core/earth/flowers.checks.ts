// What the Flowers of Life's tests share (#3227): a town to play them in, the
// Use as the input record tells it, and what every seed's patches must keep to.
import { expect } from 'vitest';
import { groundTop } from '../city/ground';
import { SIDEWALK } from '../city/layout';
import { reachOf } from '../collision/reach';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { LAYER } from '../world/layers';
import { fallenBox } from '../worldStep';
import { FLOWERS, PATCH, type PatchKind } from './flowers';
import { garageApron, garagePlan, toRect, within } from './garage';
import { openGround } from './openGround';
import type { Scout } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';
import { truckApron, truckPlan } from './trucks';

const SEED = 5;
export const { sim, world } = townOf(SEED);
/** The rules of seed 5's town, its link with `more` on it. */
export const rulesFor = (more = ''): RunRules => buildCityRules(dataOf(SEED, more), code, { sim });
export const rules = rulesFor();
export const patches = sim.layout.flowers ?? [];

/** The patch of `kind`: its place among them and its middle. A town with none has the middle of the road for one. */
export function patchOf(kind: PatchKind): { k: number; x: number; z: number } {
	const k = patches.findIndex((p) => p.kind === kind);
	const { x, z } = patches[k] ?? { x: 0, z: 0 };
	return { k, x, z };
}

export const begin = (r = rules): Run => startRun(r, { from: 'deck', speed: 0, stages: [] });

/** The pilot 2 m south of the patch of `kind`, facing it, empty-handed, with `scouts` about. */
export function before(
	kind: PatchKind,
	scouts: readonly Scout[] = [],
	r = rules,
	from = begin(r)
): Run {
	const { x, z } = patchOf(kind);
	return { ...placePilot(from, r, at(x, z - 2), 0), scouts };
}
/** `run` with the Cyclone parked in reach at the pilot's right hand. */
export function bikeBeside(run: Run, r = rules): Run {
	const { x, z } = run.foot!.position;
	const bike = r.drive!.cars.find((c) => c.cls === 'cyclone')!;
	return { ...run, cars: run.cars!.map((c) => (c.id === bike.id ? { ...c, x: x + 0.9, z } : c)) };
}
/** The pilot beside one of the town's cars that never start, a canister on them. */
export function cellBySeized(r = rules): Run {
	const car = r.drive!.cars.find((c) => c.seized)!;
	const run = placePilot(begin(r), r, at(car.x + car.hw + 0.5, car.z), 0);
	return { ...run, scouts: [], cells: { ...run.cells!, belt: 3, whole: 3 } };
}
/** The pilot out of everybody's sight and reach. */
export const away = (run: Run, r = rules): Run => placePilot(run, r, at(0, -400), 0);

export const STAND = hands();
export const HOLD = hands({ exitHeld: () => true });
export const TAP = hands({ exitTap: () => true });
export const DROP = hands({ drop: () => true });

/** `run` for `ms`, or until its pilot is lost: every step. */
export function play(
	run: Run,
	ms: number,
	input: RunInput | ((ms: number) => RunInput) = STAND,
	r = rules
): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ms && !run.death.mia; t += STEP_MS) {
		steps.push(stepRun(run, typeof input === 'function' ? input(t) : input, r));
		run = steps.at(-1)!.run;
	}
	return steps;
}
export const last = (steps: readonly RunStep[]): Run => steps.at(-1)!.run;
export const after = (...args: Parameters<typeof play>): Run => last(play(...args));

/** The Use pressed, and let go `ms` after. */
export const held = (ms: number) => (t: number) =>
	t === 0 ? use : t >= HOLDS.press && t < ms ? HOLD : STAND;
/** The Use pressed and let go at once. */
export const tapped = (run: Run, r = rules): RunStep =>
	play(after(run, STEP_MS, use, r), STEP_MS, TAP, r)[0]!;
/** A whole pull, and a moment more. */
export const PULL_MS = 2100;
export const pulled = (run: Run, r = rules): RunStep[] => play(run, PULL_MS, held(Infinity), r);

/** The patches of `seed`'s town: three, spread out, clear of all that stands or could fall, in nobody's way and in reach. */
export function checkFlowers(seed: number): void {
	const { sim } = townOf(seed);
	const { layout } = sim;
	const { boxes } = sim.world;
	const start = sim.spawn.position;
	const patches = layout.flowers ?? [];
	expect(
		patches.map((p) => p.kind),
		`seed ${seed}, its patches`
	).toEqual(['street', 'yard', 'ruins']);

	const solid = LAYER.BUILDING | LAYER.STRUCTURE | LAYER.CAR | LAYER.POST | LAYER.DRESSING;
	for (const [k, p] of patches.entries()) {
		const it = `seed ${seed}, the ${p.kind} patch`;
		// Nothing solid stands there, its own stalks no more than any (#3371)...
		const near = boxes.filter(({ box: b, layers }) => {
			const r = reachOf(b);
			const { x, z } = b.center;
			// (The ground itself is no thing on it.)
			const ground = r.x > 100 || r.z > 100;
			const [dx, dz] = [Math.abs(x - p.x) - r.x, Math.abs(z - p.z) - r.z];
			return !!(layers & solid) && !ground && dx < PATCH.spread && dz < PATCH.spread;
		});
		expect(
			near.map((b) => b.box),
			`${it}, what stands in it`
		).toEqual([]);
		// ...on flat ground.
		for (const s of p.stalks)
			expect(groundTop(layout, p.x + s.x, p.z + s.z), `${it}, its ground`).toBeCloseTo(0, 6);

		// No door opens onto it, and no house comes down on it.
		layout.buildings.forEach((b, id) => {
			expect(toRect(b.lot, p.x, p.z), `${it}, off house ${id}`).toBeGreaterThan(6);
			const down = fallenBox(layout, id)!;
			expect(within(down, p.x, p.z, PATCH.spread), `${it}, under house ${id}`).toBe(false);
		});
		const shops = [
			...(layout.garages ?? []).flatMap((g) => [garagePlan(g), garageApron(g)]),
			...(layout.trucks ?? []).flatMap((t) => [truckPlan(t), truckApron(t)])
		];
		for (const r of shops)
			expect(toRect(r, p.x, p.z), `${it}, off a garage or a truck`).toBeGreaterThan(8);

		expect(apart(p, start), `${it}, off the start`).toBeGreaterThanOrEqual(PATCH.start);
		for (const o of patches.slice(k + 1)) {
			expect(apart(p, o), `${it} and the ${o.kind}`).toBeGreaterThan(60);
			expect(apart(p, o), `${it}, felt at the ${o.kind}`).toBeLessThan(FLOWERS.reach);
		}

		// Only the first is in a road, the main one, and more than half of that is open.
		for (const s of layout.streets) {
			const [along, across] = s.axis === 'x' ? [p.x, p.z] : [p.z, p.x];
			if (along < s.from - 5 || along > s.to + 5) continue;
			if (Math.abs(across - s.at) >= s.width / 2 + SIDEWALK) continue;
			expect([p.kind, s], `${it}, in a road`).toEqual(['street', layout.streets[0]]);
			const side = Math.sign(p.z - s.at);
			for (const stalk of p.stalks)
				expect(
					side * (p.z + stalk.z - s.at) - PATCH.half,
					`${it}, past the middle`
				).toBeGreaterThan(0.8);
		}
	}

	// The first is met early, down the street the pilot starts on.
	expect(apart(patches[0]!, start), `seed ${seed}, the first`).toBeLessThan(220);
	// Whatever has come down, one can walk up to each, and all the way down the main street.
	const everyHouse = layout.buildings.map((_, id) => id);
	const [main] = layout.streets;
	const [near, far] = [main!.from, main!.to].map((x) => ({ x, z: main!.at }));
	for (const fallen of [[], everyHouse]) {
		const ground = openGround(layout, boxes, fallen);
		const gets = (from: typeof start | typeof near, to: { x: number; z: number }) =>
			apart(ground.way(from!, to).at(-1)!, to);
		for (const p of patches)
			expect(gets(start, p), `seed ${seed}, to the ${p.kind}`).toBeLessThan(4.5);
		expect(gets(near, far!), `seed ${seed}, down the main street`).toBeLessThan(0.1);
	}
}
