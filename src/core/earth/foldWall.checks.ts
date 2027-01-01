// What foldWall.test.ts (a few) and foldWall.sweep.test.ts (a whole town) share (#4450).
import { expect } from 'vitest';
import type { Box } from '../collision/proxy';
import type { Drive } from '../drive';
import { inArmour } from '../drive/armour';
import { pushClear } from '../onfoot/pilot';
import { stepRun, type Run, type RunRules, type RunStep } from '../run';
import { armoured, besides, CHANGE, go, layoutOf, play, rulesOf, STILL } from './armourJump.checks';
import { staysOn } from './thrown.checks';

/** How the rider stands to a wall, off looking straight at it (radians). */
export const STANCES = {
	'facing it': 0,
	'at 45 degrees to it': Math.PI / 4,
	'at 45 degrees the other way': -Math.PI / 4,
	'side-on to it': Math.PI / 2,
	'its back at 45 degrees to it': (3 * Math.PI) / 4,
	'its back to it': Math.PI
} as const;

/** In armour at `x`, `z`, looking `off` the way `toward`, walked that way till something stops it, and stood still. */
export function against(rules: RunRules, x: number, z: number, toward: number, off: number): Run {
	const from = armoured(rules, x, z, toward + off);
	const walk = go({ forward: Math.cos(off), right: -Math.sin(off) });
	const there = play(rules, from, 40, walk).at(-1)!.run;
	return play(rules, there, 90, STILL).at(-1)!.run;
}

/** Transform pressed, hands off: the whole fold, and a second after it. */
export function fold(rules: RunRules, run: Run): RunStep[] {
	const first = stepRun(run, CHANGE, rules);
	return [first, ...play(rules, first.run, 120, STILL)];
}

/** The furthest it is put in one step (m) beyond what its own speed takes it, and the most its view turns in all (radians). */
export function moved(from: Run, steps: readonly RunStep[]): { leap: number; turned: number } {
	let was = from.drive!;
	let leap = 0;
	let turned = 0;
	for (const { run } of steps) {
		const d = run.drive!;
		const own = Math.max(Math.hypot(d.vx, d.vz), Math.hypot(was.vx, was.vz)) / 60;
		leap = Math.max(leap, Math.hypot(d.x - was.x, d.z - was.z) - own);
		const by = run.foot!.yaw - from.foot!.yaw;
		turned = Math.max(turned, Math.abs(Math.atan2(Math.sin(by), Math.cos(by))));
		was = d;
	}
	return { leap, turned };
}

/** How far (m) the Cyclone on its wheels is into what stands round it, the deepest anywhere along it. */
export function sunk(rules: RunRules, d: Drive, only?: readonly Box[]): number {
	const { hw, hd, h } = rules.drive!.cars[d.id]!;
	const near = only ?? rules.foot!.world.near(d.x, d.z, hd + 2, d.y - 1, d.y + h + 1);
	return Math.max(
		...[-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((end) => {
			const x = d.x + Math.sin(d.heading) * (hd - hw) * end;
			const z = d.z + Math.cos(d.heading) * (hd - hw) * end;
			const p = { x, z };
			pushClear(near, p, d.y + 2 * rules.drive!.tuning.kerb, d.y + h, hw);
			return Math.hypot(p.x - x, p.z - z);
		})
	);
}

/** Folded where `run` stands, it is put aside a little at a time, never turned, and ends on its wheels in nothing. */
export function checkFold(rules: RunRules, run: Run, it: string): Drive {
	const steps = fold(rules, run);
	const { leap, turned } = moved(run, steps);
	expect(leap, `${it}: no jump`).toBeLessThan(0.05);
	expect(turned, `${it}: the view stays where it was`).toBeLessThan(0.1);
	const end = steps.at(-1)!.run;
	expect(end.death.mia, it).toBeNull();
	expect(inArmour(end.drive), it).toBe(false);
	expect(sunk(rules, end.drive!), `${it}: in no wall`).toBeLessThan(0.05);
	return end.drive!;
}

/** Every side with room of the houses `which` says, in `seed`'s town, folded against each way: how many folds. */
export function checkHouses(seed: number, which: (i: number) => boolean): number {
	const rules = staysOn(rulesOf(seed));
	let folds = 0;
	for (const [i, b] of layoutOf(seed).buildings.entries()) {
		if (!which(i)) continue;
		for (const p of besides(seed, b))
			for (const [how, off] of Object.entries(STANCES)) {
				const run = against(rules, p.x, p.z, p.heading, off);
				// Up on a porch, or walked in at the door, it is still a fold beside a wall.
				checkFold(
					rules,
					run,
					`seed ${seed}, house ${i} (${b.prefab?.id ?? 'block'}) from ${p.x}, ${p.z}, ${how}`
				);
				folds++;
			}
	}
	return folds;
}
