// What the last wreck's tests share (#4018): a run lost somewhere in the town, and the one after it.
import { reachOf } from '../collision/reach';
import type { Vec3 } from '../math';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { applyHit, type Run, type RunRules } from '../run';
import { LAYER } from '../world/layers';
import { atGarage } from './garage';
import { outwards, RINGS } from './land';
import type { LastWreck } from './lastWreck';
import { townOf } from './scout.checks';
import { before, begin, rulesFor, walkedTo } from './scrap.checks';
import { partNow, salvageNow } from './scrapStep';
import { atTruck } from './trucks';

export const WORD = '&scout=off&lastwreck=on';
/** The town's place that is the last run's Cyclone; -1 with none. */
export const wreckPlace = (r: RunRules): number =>
	(r.scrap?.places ?? []).findIndex((p) => 'part' in p && p.wreck);

/** A run lost on foot at (x, z) with `have` scrap on the pilot. */
export function lostAt(r: RunRules, x: number, z: number, have = 0, run = begin(r)): Run {
	const there = placePilot(run, r, { x, y: 0, z }, 0.7);
	const rich = { ...there, scrap: { ...there.scrap!, have } };
	return applyHit(rich, { victim: { kind: 'pilot' }, damage: 1, through: true }, r).run;
}
/** Try again, with what the last run left. */
export const again = (r: RunRules, wreck: LastWreck | null): Run =>
	startRun(r, { from: 'deck', speed: 0, stages: [], ...(wreck ? { wreck } : {}) });
/** The wreck as `run` has it among its cars. */
export const wreckIn = (run: Run, r: RunRules) =>
	run.cars?.find((c) => c.id === r.scrap?.wreck?.id) ?? null;

/** `run` with its pilot before the wreck, facing it. */
export function atWreck(run: Run, r: RunRules): Run {
	const p = partNow(run, r, wreckPlace(r), true);
	return p ? placePilot(run, r, before(p), p.yaw + Math.PI) : run;
}

/** What is wrong with where a pilot lost at each of `spots` finds their wreck in `seed`'s town. */
export function checkWrecks(seed: number, spots: readonly (readonly [number, number])[]): string[] {
	const { sim } = townOf(seed);
	const r = rulesFor(WORD, seed);
	const bad: string[] = [];
	const solid = LAYER.BUILDING | LAYER.STRUCTURE | LAYER.CAR | LAYER.POST | LAYER.DRESSING;
	const boxes = sim.world.boxes
		.filter((b) => b.layers & solid && !(reachOf(b.box).x > 100))
		.map((b) => b.box);
	const fresh = begin(r);
	for (const [x, z] of spots) {
		const say = (what: string) => bad.push(`seed ${seed}, lost at ${x}, ${z}: ${what}`);
		const run = again(r, { x, z, heading: 0.7, scrap: 6 });
		const at: Vec3 | null = wreckIn(run, r);
		if (!at) {
			say('no wreck');
			continue;
		}
		const where = `wreck at ${at.x.toFixed(1)}, ${at.z.toFixed(1)}`;
		const { lot } =
			sim.layout.buildings.find(
				({ lot: l }) => at.x > l.x0 && at.x < l.x1 && at.z > l.z0 && at.z < l.z1
			) ?? {};
		if (lot) say(`${where}, in a building`);
		if (outwards(at.x, at.z) > RINGS.sand[0] + 1) say(`${where}, out on the sand`);
		if (atGarage(sim.layout.garages, at.x, at.z)) say(`${where}, in a garage`);
		if (atTruck(sim.layout.trucks, at.x, at.z)) say(`${where}, by a truck`);
		for (const o of [fresh.foot!.position, ...(fresh.cars ?? [])])
			if (Math.hypot(o.x - at.x, o.z - at.z) < 3) say(`${where}, on where a run starts`);
		const part = partNow(run, r, wreckPlace(r), true)!;
		if (!walkedTo(boxes, before(part))) say(`${where}, out of reach`);
		if (salvageNow(atWreck(run, r), r) !== wreckPlace(r)) say(`${where}, not to be had`);
	}
	return bad;
}
