// What storm.test.ts (a few ways out) and storm.sweep.test.ts (many) both hold the storm to (#2899).
import { expect } from 'vitest';
import { citySim } from '../city/simCity';
import { CYCLONE_FLAT_OUT, type Drive } from '../drive';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { outwards } from './land';
import { STORM } from './storm';

const sims = new Map<string, ReturnType<typeof citySim>>();
/** The Earth town of `seed`'s rules, with `more` on its query; no Scout unless it says so. */
export const stormRules = (more = '&scout=off', seed = 5): RunRules => rulesOf('earth', more, seed);
export function rulesOf(biome: 'earth' | 'city', more: string, seed = 5): RunRules {
	const search = `?biome=${biome}&cityseed=${seed}${more}`;
	const data = cityRulesData(search, { seed, lowPower: false, arrival: false });
	const key = `${biome}${seed}`;
	const sim = sims.get(key) ?? citySim(search, seed, { lowPower: false, graze: data.graze });
	sims.set(key, sim);
	return buildCityRules(data, code, { sim });
}
export const begin = (r: RunRules): Run => startRun(r, { from: 'deck', speed: 0, stages: [] });
export const stick = (forward: number, right = 0, sprint = false, turn = 0): RunInput =>
	hands({
		foot: () => ({ ...onFoot.STAND_STILL, forward, right, sprint, turn, gas: forward > 0 })
	});

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** How far off facing the middle of town someone at (x, z) is, radians. */
export const offTown = (at: { x: number; z: number }, facing: number) =>
	Math.abs(wrap(Math.atan2(-at.x, -at.z) - facing));

/** The pilot stood at (x, z), looking along `yaw`. */
export const afoot = (r: RunRules, x: number, z: number, yaw: number): Run =>
	placePilot(begin(r), r, { x, y: 0, z }, yaw);
/** In the Cyclone's saddle at (x, z), heading `heading`, at `speed`. */
export function riding(
	r: RunRules,
	x: number,
	z: number,
	heading: number,
	speed: number = CYCLONE_FLAT_OUT
): Run {
	const run = begin(r);
	const bike = r.drive!.cars.find((c) => c.cls === 'cyclone')!;
	const beside = placePilot(run, r, { x: bike.x, y: bike.y, z: bike.z - 0.9 }, 0);
	const on = stepRun(beside, use, r).run;
	expect(on.drive?.cls).toBe('cyclone');
	const at: Partial<Drive> = {
		x,
		z,
		heading,
		vx: Math.sin(heading) * speed,
		vz: Math.cos(heading) * speed
	};
	return { ...on, drive: { ...on.drive!, ...at } };
}

/** Where the player is, and which way they face. */
export const whereabouts = (run: Run) =>
	run.drive
		? { x: run.drive.x, z: run.drive.z, facing: run.drive.heading }
		: { x: run.foot!.position.x, z: run.foot!.position.z, facing: run.foot!.yaw };

/**
 * `run` played on `input` until they are out of the dust again, or for `ticks`:
 * never past the storm's heart, never set down anywhere but there, and never
 * turned where anything could be seen.
 */
export function rideOut(
	run: Run,
	input: (tick: number) => RunInput,
	r: RunRules,
	ticks: number,
	what: string
): { run: Run; turns: number; steps: RunStep[] } {
	let turns = 0;
	let been = false;
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) {
		const was = whereabouts(run);
		const step = stepRun(run, input(t), r);
		run = step.run;
		steps.push(step);
		const now = whereabouts(run);
		const out = outwards(now.x, now.z);
		if (out > STORM.turn + 1e-6) expect.fail(`${what}: ${out} m out at tick ${t}`);
		if (step.storm) {
			turns++;
			expect(outwards(was.x, was.z), `${what}: turned in sight`).toBeGreaterThan(STORM.blind);
			expect(offTown(now, now.facing), `${what}: facing town`).toBeLessThan(STORM.facing + 1e-6);
		}
		been ||= out > STORM.blind;
		if (been && out < STORM.from) break;
	}
	return { run, turns, steps };
}
