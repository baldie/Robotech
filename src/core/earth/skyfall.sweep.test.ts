// A wave out of the sky (#3431) in town after town: every one of them down on open sand, and in.
import { expect, it } from 'vitest';
import { outwards, RINGS } from './land';
import { scoutUp } from './scout';
import { apart } from './scout.checks';
import { openSand, SKYFALL } from './skyfall';
import { SOLDIER } from './soldier';
import { play, skyRules, skyRun, untilDown } from './skyfall.checks';
import { invidCount } from './waveCounts';

/** As long as the slowest of them, a Soldier at its walk, could take from where they land to the ruins (s). */
const WALK = (SKYFALL.out - RINGS.sand[0]) / SOLDIER.walk;

it.each(Array.from({ length: 9 }, (_, k) => k + 1))(
	'lands the biggest wave on open sand in town %i, and all of it gets in',
	(seed) => {
		const rules = skyRules(seed, '&wave=20&death=off');
		// (Nobody dies of them: a pilot down early would leave the last of them unwatched.)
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
		for (let s = 0; s < WALK && into.size < downs.length; s++) {
			on = play(on, 1, rules);
			for (const s of on.scouts!)
				if (!scoutUp(s) || outwards(s.position.x, s.position.z) < RINGS.sand[0]) into.add(s.id);
		}
		// One that found the player out there is after them, not on its way in.
		if (spot.z === 0) expect(into.size).toBe(downs.length);
	},
	60_000
);
