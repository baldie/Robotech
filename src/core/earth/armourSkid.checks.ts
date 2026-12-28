// What core/net/skid.test.ts (a few places) and armourSkid.sweep.test.ts (many towns) share (#3372).
import { expect } from 'vitest';
import { seeded } from '../breach/random';
import { floorBelow } from '../collision/floor';
import { carsWorld, CYCLONE_FLAT_OUT } from '../drive';
import { SKID } from '../drive/skid';
import { ARMOUR, standsArmoured } from '../drive/armour';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { pushClear } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { dataOf, townOf } from './scout.checks';

export const STILL = hands();
export const CHANGE = hands({ transform: () => true });

const made = new Map<string, RunRules>();
/** The rules of a run of `seed`'s town by the switches `more`. */
export function rulesOf(seed: number, more = '&skid=on'): RunRules {
	const key = `${seed}${more}`;
	let r = made.get(key);
	if (!r) made.set(key, (r = buildCityRules(dataOf(seed, more), code, { sim: townOf(seed).sim })));
	return r;
}

/** Riding at `x`, `z` along `heading` at `speed`, nobody else about. */
export function riding(rules: RunRules, x: number, z: number, heading: number, speed: number): Run {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const left = run.cars![0]!;
	const beside = placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0);
	const on = stepRun(beside, use, rules).run;
	const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
	const y = floorBelow(rules.foot!.world.near(x, z, 2, -3, 4), x, 1, z);
	return {
		...on,
		drive: { ...on.drive!, x, y, z, heading, vx: sin * speed, vz: cos * speed },
		foot: { ...on.foot!, yaw: heading, facing: heading, pitch: 0 },
		tank: { level: 10, max: 10 },
		scouts: []
	};
}

/** `inputs` one after another, each for so many ticks. */
export function steps(
	run: Run,
	inputs: readonly (readonly [number, RunInput])[],
	rules: RunRules
): RunStep[] {
	const out: RunStep[] = [];
	for (const [ticks, input] of inputs)
		for (let t = 0; t < ticks; t++) {
			out.push(stepRun(run, input, rules));
			run = out.at(-1)!.run;
		}
	return out;
}

export const speedOf = (r: Run) => Math.hypot(r.drive!.vx, r.drive!.vz);

/** How far (m) the Cyclone's body in armour is into a wall or a car, on plan. */
export function sunk(run: Run, rules: RunRules): number {
	const d = run.drive!;
	const world = carsWorld(rules.foot!.world, rules.drive!.cars, run.cars, d.id);
	const spot = { x: d.x, z: d.z };
	const near = world.near(d.x, d.z, 3, d.y - 3, d.y + 5);
	pushClear(near, spot, d.y + ARMOUR.legs.stepUp + 0.01, d.y + ARMOUR.legs.headroom, 0.44);
	return Math.hypot(spot.x - d.x, spot.z - d.z);
}

/**
 * Transform at that speed, then hands off: on its feet when it says, in nothing from then
 * on, never carried further in a step than it was going, and stood still at the end, alive.
 */
export function checkSkid(run: Run, rules: RunRules, it: string): RunStep[] {
	const seen = steps(
		run,
		[
			[1, CHANGE],
			[200, STILL]
		],
		rules
	);
	const stood = seen.findIndex((s) => standsArmoured(s.run.drive));
	expect(stood * (1000 / 60), `${it}: on its feet in time`).toBeLessThan(ARMOUR.changeMs + 20);
	let was = run;
	for (const [t, { run: now }] of seen.entries()) {
		expect(now.death.mia, it).toBeNull();
		const [a, b] = [was.drive!, now.drive!];
		const went = Math.hypot(b.x - a.x, b.z - a.z);
		expect(went, `${it}, tick ${t}: no leap`).toBeLessThan(speedOf(was) / 60 + 0.6);
		if (t > stood) expect(sunk(now, rules), `${it}, tick ${t}: in nothing`).toBeLessThan(0.05);
		was = now;
	}
	const end = seen.at(-1)!.run;
	expect(standsArmoured(end.drive), `${it}: still up`).toBe(true);
	expect(end.drive!.armour, `${it}: done skidding`).not.toHaveProperty('skid');
	expect(end.foot!.grounded, it).toBe(true);
	expect(speedOf(end), `${it}: at rest`).toBeLessThan(0.1);
	return seen;
}

/** From `spots` places all over `seed`'s town, any way, at three speeds: how many it ran into something from. */
export function checkTown(seed: number, spots: number): number {
	const rules = rulesOf(seed);
	const rnd = seeded(3372 + seed);
	const { world } = rules.foot!;
	let crashes = 0;
	for (let n = 0; n < spots;) {
		const [x, z] = [(rnd() - 0.5) * 300, (rnd() - 0.5) * 160];
		const spot = { x, z };
		// In no wall, nor in a house it could not have ridden into.
		const near = [...world.near(x, z, 3, -1, 4), ...rules.drive!.fence!.near(x, z, 3, -1, 4)];
		pushClear(near, spot, 0.46, 2, 1.3);
		if (spot.x !== x || spot.z !== z) continue;
		n++;
		const heading = rnd() * 2 * Math.PI;
		const speed = [20, 34, CYCLONE_FLAT_OUT][n % 3]!;
		const it = `seed ${seed}, from ${x.toFixed(1)}, ${z.toFixed(1)} at ${heading.toFixed(2)}, ${speed.toFixed(0)} m/s`;
		const seen = checkSkid(riding(rules, x, z, heading, speed), rules, it);
		if (seen.some((s) => (s.drive?.step?.bump ?? 0) >= SKID.bump)) crashes++;
	}
	return crashes;
}
