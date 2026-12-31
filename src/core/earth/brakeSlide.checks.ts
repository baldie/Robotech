// What core/net/brakeSlide.test.ts (a few places) and brakeSlide.sweep.test.ts (many towns) share (#3587).
import { expect } from 'vitest';
import { seeded } from '../breach/random';
import { carsWorld, CYCLONE_FLAT_OUT, CYCLONE_SIZE } from '../drive';
import { STAND_STILL } from '../onfoot';
import { pushClear } from '../onfoot/pilot';
import { hands } from '../players/hands.checks';
import type { Run, RunRules, RunStep } from '../run';
import { riding, rulesOf, speedOf, steps } from './armourSkid.checks';

/** The brake and the bars hard over: `side` 1 right, -1 left. */
export const slideHands = (side = 1) =>
	hands({ foot: () => ({ ...STAND_STILL, forward: -1, right: side }) });

/** The town's rules with the slide on by default (#3731), its main street open from end to end (#3270). */
export const slideRules = (seed: number, more = '') => rulesOf(seed, `${more}&saddlegun=off`);

/** How far (m) the Cyclone's wheels are into a wall or a car, on plan. */
export function sunkIn(run: Run, rules: RunRules): number {
	const d = run.drive!;
	const world = carsWorld(rules.foot!.world, rules.drive!.cars, run.cars, d.id);
	const { hw, hd, h } = CYCLONE_SIZE;
	const near = world.near(d.x, d.z, 3, d.y - 3, d.y + 5);
	const off = hd - hw;
	return Math.max(
		...[off, -off].map((by) => {
			const c = { x: d.x + Math.sin(d.heading) * by, z: d.z + Math.cos(d.heading) * by };
			const was = { ...c };
			// Over what it rolls up: a kerb, and what each end stands on.
			pushClear(near, c, d.y + 0.9, d.y + h, hw);
			return Math.hypot(c.x - was.x, c.z - was.z);
		})
	);
}

/** From `spots` places all over `seed`'s town, any way, at three speeds: how many slid, and how many into something. */
export function slideTown(seed: number, spots: number): { slid: number; hit: number } {
	// Into walls, and nobody thrown off by one (#4093): what is asked is where the bike goes.
	const rules = slideRules(seed, '&thrown=off');
	const rnd = seeded(3587 + seed);
	const { world } = rules.foot!;
	let [slid, hit] = [0, 0];
	for (let n = 0; n < spots;) {
		const [x, z] = [(rnd() - 0.5) * 300, (rnd() - 0.5) * 160];
		const spot = { x, z };
		const near = [...world.near(x, z, 3, -1, 4), ...rules.drive!.fence!.near(x, z, 3, -1, 4)];
		pushClear(near, spot, 0.46, 2, 1.3);
		if (spot.x !== x || spot.z !== z) continue;
		n++;
		const heading = rnd() * 2 * Math.PI;
		const speed = [20, 34, CYCLONE_FLAT_OUT][n % 3]!;
		const it = `seed ${seed}, from ${x.toFixed(1)}, ${z.toFixed(1)} at ${heading.toFixed(2)}, ${speed.toFixed(0)} m/s`;
		const run = riding(rules, x, z, heading, speed);
		const seen: RunStep[] = steps(run, [[100, slideHands(n % 2 ? 1 : -1)]], rules);
		let was = run;
		for (const [t, { run: now }] of seen.entries()) {
			expect(now.death.mia, it).toBeNull();
			const [a, b] = [was.drive!, now.drive!];
			const moved = Math.hypot(b.x - a.x, b.z - a.z);
			expect(moved, `${it}, tick ${t}: no leap`).toBeLessThan(speedOf(was) / 60 + 0.6);
			if (moved < 1e-4)
				expect(speedOf(now), `${it}, tick ${t}: speed matches standing still`).toBeLessThan(0.1);
			expect(sunkIn(now, rules), `${it}, tick ${t}: in nothing`).toBeLessThan(0.1);
			was = now;
		}
		expect(speedOf(was), `${it}: stopped`).toBeLessThan(0.5);
		if (seen.some((s) => s.run.drive!.slide)) slid++;
		if (seen.some((s) => (s.drive?.step?.bump ?? 0) > 3)) hit++;
	}
	return { slid, hit };
}
