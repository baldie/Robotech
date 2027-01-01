// A wave out of the sky (#3431) in town after town: every one of them down on open sand, and in.
import { expect, it } from 'vitest';
import { outwards, RINGS } from './land';
import { scoutUp } from './scout';
import { apart } from './scout.checks';
import { landsAt, openSand, SKYFALL } from './skyfall';
import { SOLDIER } from './soldier';
import { kill, play, skyRules, skyRun, untilDown } from './skyfall.checks';
import {
	CAP_OUT,
	CAP_ROYALS,
	EARTH_WAVES,
	invidCount,
	ROYAL_EDGE_FROM,
	waveMix
} from './waveCounts';

/** As long as the slowest of them, a Soldier at its walk, could take from where they land to the ruins (s). */
const WALK = (SKYFALL.out - RINGS.sand[0]) / SOLDIER.walk;

/** How many of wave `index` come down to the ground: a Royal Command Battloid (#3432) never does. */
const landers = (index: number) => {
	const { pink, green, black } = waveMix(index);
	return invidCount(index) - pink - green - black;
};
/** The wave with the most to land, of every one there is: the climb (#4360) ends in Battloids alone. */
const BIGGEST = Array.from({ length: ROYAL_EDGE_FROM + 1 }, (_, k) => k).reduce((best, k) =>
	landers(k) >= landers(best) ? k : best
);

it('has its biggest landing in endless, before the Battloids take over', () => {
	expect(BIGGEST).toBeGreaterThanOrEqual(EARTH_WAVES);
	expect(landers(BIGGEST)).toBe(15);
});

// ...and all 16 of the endless before the climb (`?earthendless=old`), as many as are ever out at once.
it.each(
	Array.from({ length: 9 }, (_, k) => k + 1).flatMap((seed) => [
		[seed, `&wave=${BIGGEST + 1}`, landers(BIGGEST)] as const,
		[seed, '&wave=19&earthendless=old', invidCount(18, 'old')] as const
	])
)(
	'lands the biggest wave on open sand in town %i (%s), and all of it gets in',
	(seed, wave, many) => {
		const rules = skyRules(seed, `${wave}&death=off`);
		// (Nobody dies of them: a pilot down early would leave the last of them unwatched.)
		// In town, at the end of a street, or out on the sand.
		const spot = [
			{ x: 0, z: 0 },
			{ x: 180, z: 0 },
			{ x: 60, z: -390 }
		][seed % 3]!;
		const { downs: all, left, run } = untilDown(skyRun(rules, spot, seed), rules);
		const flies = new Set(run.scouts!.filter((s) => s.royal).map((s) => s.id));
		const downs = all.filter((d) => !flies.has(d.id));
		expect(left).toBe(0);
		expect(downs).toHaveLength(many);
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
				if (
					!flies.has(s.id) &&
					(!scoutUp(s) || outwards(s.position.x, s.position.z) < RINGS.sand[0])
				)
					into.add(s.id);
		}
		// One that found the player out there is after them, not on its way in.
		if (spot.z === 0) expect(into.size).toBe(downs.length);
	},
	60_000
);

// (#4360) A co-op wave keeps ground Invid in reserve, and they set out with others still in the sky.
it.each([1, 2, 3, 4, 5, 6])(
	'sends nobody of the reserve down where another is coming down already, in town %i',
	(seed) => {
		const rules = skyRules(seed, `&wave=${BIGGEST + 1}&death=off`);
		for (let draw = 0; draw < 12; draw++) {
			let run = skyRun(rules, { x: 0, z: 0 }, draw);
			const invidReserve = {
				queue: Array.from({ length: 8 }, () => 'scout' as const),
				alive: CAP_OUT,
				royals: CAP_ROYALS,
				drops: 0
			};
			run = { ...run, waves: { ...run.waves!, invidReserve } };
			for (let k = 0; k < 8; k++) {
				run = play(run, 1, rules);
				const shot = run.scouts!.find((s) => scoutUp(s) && !s.kind)!;
				run = play(kill(run, rules, shot.id), 0.1, rules);
			}
			expect(run.waves!.invidReserve).toBeUndefined();
			const to = run.scouts!.filter(scoutUp).flatMap((s) => landsAt(s) ?? []);
			expect(to).toHaveLength(landers(BIGGEST));
			to.forEach((a, i) => {
				for (const b of to.slice(i + 1))
					expect(apart(a, b), `draw ${draw}`).toBeGreaterThan(SKYFALL.apart - 1);
			});
		}
	},
	60_000
);
