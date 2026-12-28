// A wave out of the sky (#3431) in town after town: every one of them down on open sand, and in.
import { expect, it } from 'vitest';
import { outwards } from './land';
import { scoutUp } from './scout';
import { apart } from './scout.checks';
import { openSand, SKYFALL } from './skyfall';
import { play, skyRules, skyRun, untilDown } from './skyfall.checks';
import { invidCount } from './waveCounts';

it.each(Array.from({ length: 9 }, (_, k) => k + 1))(
	'lands the biggest wave on open sand in town %i, and all of it gets in',
	(seed) => {
		const rules = skyRules(seed, '&wave=20');
		// In town, at the end of a street, or out on the sand.
		const spot = [
			{ x: 0, z: 0 },
			{ x: 180, z: 0 },
			{ x: 60, z: -390 }
		][seed % 3]!;
		const { downs, left, run } = untilDown(skyRun(rules, spot, seed), rules);
		expect(left).toBe(0);
		expect(downs).toHaveLength(invidCount(19));
		downs.forEach((d, i) => {
			const cars = (d.run.cars ?? []).map(({ x, z }) => ({ x, z }));
			expect(openSand(rules, cars, d), JSON.stringify([d.x, d.z])).toBe(true);
			expect(apart(d, spot)).toBeGreaterThan(SKYFALL.clear - 1);
			for (const e of downs.slice(i + 1)) expect(apart(d, e)).toBeGreaterThan(SKYFALL.apart - 1);
		});
		const into = new Set<number>();
		let on = run;
		for (let s = 0; s < 60 && into.size < downs.length && !on.death.mia; s++) {
			on = play(on, 1, rules);
			for (const s of on.scouts!)
				if (!scoutUp(s) || outwards(s.position.x, s.position.z) < 225) into.add(s.id);
		}
		// One that found the player out there is after them, not on its way in.
		if (spot.z === 0 && !on.death.mia) expect(into.size).toBe(downs.length);
	},
	60_000
);
