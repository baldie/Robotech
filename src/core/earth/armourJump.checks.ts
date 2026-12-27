// What armourJump.test.ts (one town) and armourJump.sweep.test.ts (many) share (#3299).
import { expect } from 'vitest';
import type { Building } from '../city/layout';
import { floorBelow } from '../collision/floor';
import type { Drive } from '../drive';
import { createArmour, standsArmoured } from '../drive/armour';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { pushClear } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { dataOf, townOf } from './scout.checks';
import { TOWN } from './town';

const OPEN = '&saddlegun=off';
const made = new Map<number, RunRules>();
/** The rules of a run of `seed`'s town, nothing across its streets. */
export function rulesOf(seed: number): RunRules {
	let r = made.get(seed);
	if (!r)
		made.set(seed, (r = buildCityRules(dataOf(seed, OPEN), code, { sim: townOf(seed, OPEN).sim })));
	return r;
}
export const layoutOf = (seed: number) => townOf(seed, OPEN).sim.layout;

export const STILL = hands();
interface Going {
	readonly forward?: number;
	readonly right?: number;
	readonly turn?: number;
	readonly sprint?: boolean;
	readonly jump?: boolean;
}
export const go = (at: Going, more: Partial<RunInput> = {}): RunInput =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, ...at }), ...more });
export const JUMP = go({ jump: true });
export const CHANGE = hands({ transform: () => true });

export function play(rules: RunRules, run: Run, ticks: number, input: RunInput): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) {
		steps.push(stepRun(steps.at(-1)?.run ?? run, input, rules));
		if (steps.at(-1)!.run.death.mia) break;
	}
	return steps;
}

/** Stood in armour at `x`, `z`, its soles at `y`, looking along `heading`, nobody else about. */
export function armoured(rules: RunRules, x: number, z: number, heading: number, y = 0): Run {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const left = run.cars![0]!;
	const on = stepRun(
		placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0),
		use,
		rules
	).run;
	const armour = { ...createArmour(), k: 1, up: true };
	const drive: Drive = { ...on.drive!, x, y, z, heading, vx: 0, vz: 0, vy: 0, armour };
	const foot = {
		...on.foot!,
		position: { x, y, z },
		yaw: heading,
		facing: heading,
		pitch: 0
	};
	const stood = { ...on, drive, foot, tank: { level: 10, max: 10 }, scouts: [] };
	expect(standsArmoured(stood.drive)).toBe(true);
	return stood;
}

export const storeysOf = (b: Building) => Math.round(b.parts.at(-1)!.y1 / TOWN.storey);
/** What kind of roof it has. */
export const roofKind = (b: Building) =>
	b.parapet ? 'parapet' : b.parts.at(-1)!.shape === 'wedge' ? 'slanted' : 'flat';

/** Where one stands to jump onto it from each side: a pace off the middle of its wall, facing it, with room to. */
export function besides(seed: number, b: Building, off = 1) {
	const { x0, x1, z0, z1 } = b.lot;
	const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
	const world = rulesOf(seed).foot!.world;
	return [
		{ x: x0 - off, z, heading: Math.PI / 2 },
		{ x: x1 + off, z, heading: -Math.PI / 2 },
		{ x, z: z0 - off, heading: 0 },
		{ x, z: z1 + off, heading: Math.PI }
	].filter((p) => {
		// Nothing over the ground there but the house itself.
		const spot = { x: p.x, z: p.z };
		pushClear(world.near(p.x, p.z, 3, 0, 16), spot, 0.45, 15, 0.6);
		return Math.hypot(spot.x - p.x, spot.z - p.z) < 1e-6;
	});
}

/** Whether (x, z) is over the house, on plan. */
export const over = (b: Building, { x, z }: { x: number; z: number }) =>
	x > b.lot.x0 && x < b.lot.x1 && z > b.lot.z0 && z < b.lot.z1;

/** The lowest its roof is anywhere. */
export const eaves = (b: Building) => {
	const top = b.parts.at(-1)!;
	return top.y1 - (top.slope?.drop ?? 0);
};

/**
 * `run` jumps with the stick ahead, over `b`'s roof or for a second and a quarter: then it
 * is pulled back till it goes no further, as anybody would to come down there.
 */
export function jumpAhead(rules: RunRules, run: Run, b?: Building): RunStep[] {
	const steps = [stepRun(run, go({ forward: 1, jump: true }), rules)];
	const { yaw } = run.foot!;
	for (let t = 0; t < 240; t++) {
		const last = steps.at(-1)!.run;
		const { x, z, vx, vz } = last.drive!;
		const ahead = vx * Math.sin(yaw) + vz * Math.cos(yaw);
		const [dx, dz] = [Math.sin(yaw) * 2, Math.cos(yaw) * 2];
		const there = b ? over(b, { x: x - dx, z: z - dz }) : t >= 75;
		steps.push(stepRun(last, go({ forward: !there ? 1 : ahead > 0.3 ? -1 : 0 }), rules));
		if (steps.at(-1)!.run.foot!.grounded) break;
	}
	return [...steps, ...play(rules, steps.at(-1)!.run, 150, STILL)];
}

/** It stands on what is under it, in nothing, and is still in the armour. */
export function checkStands(seed: number, run: Run, it: string): void {
	const d = run.drive!;
	const near = rulesOf(seed).foot!.world.near(d.x, d.z, 3, d.y - 3, d.y + 5);
	expect(d.y, `${it}: on what is under it`).toBeCloseTo(floorBelow(near, d.x, d.y + 0.1, d.z), 2);
	const spot = { x: d.x, z: d.z };
	pushClear(near, spot, d.y + 0.46, d.y + 1.9, 0.44);
	expect(Math.hypot(spot.x - d.x, spot.z - d.z), `${it}: in no wall`).toBeLessThan(0.05);
}

/** Every house of `seed`'s town, from every side with room to stand: one jump, and it is up on the roof. */
export function checkRoofs(seed: number): Map<string, number> {
	const rules = rulesOf(seed);
	const seen = new Map<string, number>();
	for (const [i, b] of layoutOf(seed).buildings.entries())
		for (const p of besides(seed, b)) {
			const it = `seed ${seed}, house ${i} (${storeysOf(b)}, ${roofKind(b)}) from ${p.x}, ${p.z}`;
			const end = jumpAhead(rules, armoured(rules, p.x, p.z, p.heading), b).at(-1)!.run;
			expect(end.death.mia, it).toBeNull();
			expect(over(b, end.drive!), `${it}: over it`).toBe(true);
			expect(end.drive!.y, `${it}: on it`).toBeGreaterThan(eaves(b) - 0.01);
			expect(end.foot!.grounded, it).toBe(true);
			checkStands(seed, end, it);
			const kind = `${storeysOf(b)} ${roofKind(b)}`;
			seen.set(kind, (seen.get(kind) ?? 0) + 1);
		}
	return seen;
}

/**
 * Transform pressed `at` ticks into a jump onto or over each house: a second and a half
 * later it is a motorcycle, on the ground or on a roof, and in nothing; and it can get
 * down to the street from there.
 */
export function checkFolds(seed: number, houses: number, ats: readonly number[]): void {
	const rules = rulesOf(seed);
	for (const [i, b] of layoutOf(seed).buildings.slice(0, houses).entries())
		for (const p of besides(seed, b).slice(0, 2))
			for (const at of ats) {
				const it = `seed ${seed}, house ${i}, folded ${at} ticks up`;
				const ahead = go({ forward: 1 });
				const first = stepRun(
					armoured(rules, p.x, p.z, p.heading),
					go({ forward: 1, jump: true }),
					rules
				);
				const up = play(rules, first.run, at, ahead).at(-1)!.run;
				const folds = [stepRun(up, CHANGE, rules)];
				folds.push(...play(rules, folds[0]!.run, 240, STILL));
				let was = up.drive!;
				for (const { run } of folds) {
					const d = run.drive!;
					// Put out of whatever it touches a little at a time, never across a house.
					expect(Math.hypot(d.x - was.x, d.z - was.z), `${it}: no leap`).toBeLessThan(1.5);
					if (over(b, d)) expect(d.y, `${it}: never in it`).toBeGreaterThan(eaves(b) - 0.45);
					was = d;
				}
				const end = folds.at(-1)!.run;
				expect(end.death.mia, it).toBeNull();
				expect(end.drive!.air, `${it}: down`).toBeUndefined();
				expect(end.drive!.armour!.k, it).toBe(0);
				if (end.drive!.y < 2) continue;
				// Up there it stands up again, and one jump the way it came takes it down.
				const stood = play(rules, stepRun(end, CHANGE, rules).run, 60, STILL).at(-1)!.run;
				expect(standsArmoured(stood.drive), it).toBe(true);
				const turned = { ...stood, foot: { ...stood.foot!, yaw: p.heading + Math.PI } };
				const down = [stepRun(turned, go({ forward: 1, sprint: true, jump: true }), rules)];
				down.push(...play(rules, down[0]!.run, 300, go({ forward: 1, sprint: true })));
				const street = down.at(-1)!.run;
				expect(street.death.mia, it).toBeNull();
				expect(over(b, street.drive!), `${it}: off it`).toBe(false);
			}
}
