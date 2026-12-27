// What the Scout's tests share (#2895): a town to put it in, and a way to run it.
import { citySim } from '../city/simCity';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { cityRulesData } from '../net';
import { openGroundOf, type Spot } from './openGround';
import {
	NO_PLANTS,
	scoutWorld,
	stepScout,
	type Plants,
	type Scout,
	type ScoutStep,
	type ScoutWorld
} from './scout';

export const dataOf = (seed: number, more = '') =>
	cityRulesData(`?biome=earth&cityseed=${seed}${more}`, { seed, lowPower: false, arrival: false });

const towns = new Map<string, ReturnType<typeof make>>();
const make = (seed: number, more: string) => {
	const data = dataOf(seed, more);
	const sim = citySim(data.search, seed, { lowPower: false, graze: data.graze });
	const world = scoutWorld(sim.layout, sim.world, sim.roam);
	return { sim, world, ground: openGroundOf(sim.layout, sim.world) };
};
/** The town of `seed`, by the switches `more`, and what a Scout knows of it: made once. */
export function townOf(seed: number, more = '') {
	const key = `${seed}${more}`;
	let t = towns.get(key);
	if (!t) towns.set(key, (t = make(seed, more)));
	return t;
}

export const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
export const at = (x: number, z: number, y = 0): Vec3 => ({ x, y, z });

/** `scout` for `seconds`, its quarry where `where` says (by the second; null: nobody), until `until`. */
export function hunt(
	scout: Scout,
	world: ScoutWorld,
	seconds: number,
	where: Vec3 | null | ((t: number, s: Scout) => Vec3 | null),
	until: (s: ScoutStep) => boolean = () => false,
	plants: Plants = NO_PLANTS
): { scout: Scout; steps: ScoutStep[] } {
	const steps: ScoutStep[] = [];
	for (let k = 0; k < (seconds * 1000) / STEP_MS; k++) {
		const position = typeof where === 'function' ? where((k * STEP_MS) / 1000, scout) : where;
		const quarry = position && { position, afoot: true };
		const step = stepScout(scout, quarry, world, STEP_MS, undefined, [], [], plants);
		steps.push(step);
		scout = step.scout;
		if (until(step)) break;
	}
	return { scout, steps };
}
