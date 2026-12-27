import { describe, expect, it } from 'vitest';
import { TIERS } from '../combat/damage';
import { scoreOf, SCORE } from './score';

const grunt = TIERS.grunt;
const leader = TIERS.leader;
/** A run of `kills` foes, each worth `each`, over `s` seconds. */
const run = (kills: number, s: number, each: number = grunt) => ({
	kills,
	worth: kills * each,
	ms: s * 1000
});

describe('the high score (#1589)', () => {
	it('more enemies destroyed always beats fewer: however tough, however fast', () => {
		for (const kills of [0, 1, 2, 5, 12, 40, 250]) {
			// The best run with `kills`: all leaders, in no time at all.
			const best = scoreOf(run(kills, 0.001, leader));
			// The worst run with one more: all grunts, over a day.
			const worst = scoreOf(run(kills + 1, 86_400, grunt));
			expect(worst).toBeGreaterThan(best);
		}
	});

	it('with equal kills, the faster run scores higher', () => {
		for (const kills of [1, 3, 10, 60]) {
			for (const each of [grunt, TIERS.heavy, leader]) {
				const fast = scoreOf(run(kills, kills * 6, each));
				const slow = scoreOf(run(kills, kills * 9, each));
				expect(fast).toBeGreaterThan(slow);
			}
		}
	});

	it('tougher foes are worth more: equal kills and time, tougher foes score higher', () => {
		const lineup = [grunt, TIERS.heavy, TIERS.siege, leader];
		for (let i = 1; i < lineup.length; i++) {
			expect(scoreOf(run(10, 90, lineup[i]))).toBeGreaterThan(scoreOf(run(10, 90, lineup[i - 1])));
		}
		// One grunt swapped for a leader in the same run is worth more.
		const mixed = { kills: 10, worth: 9 * grunt + leader, ms: 90_000 };
		expect(scoreOf(mixed)).toBeGreaterThan(scoreOf(run(10, 90, grunt)));
	});

	it('a Scout is worth half a kill (#3417), and one more still beats any bonus', () => {
		/** A run of `kills` Scouts over `s` seconds. */
		const scouts = (kills: number, s: number) => ({ ...run(kills, s), scouts: kills });
		expect(scoreOf(scouts(20, 1e9))).toBeCloseTo(scoreOf(run(10, 1e9)), -3);
		expect(scoreOf(scouts(20, 200))).toBeLessThan(scoreOf(run(11, 200)));
		for (const kills of [1, 2, 13, 250])
			expect(scoreOf(scouts(kills + 1, 86_400))).toBeGreaterThan(scoreOf(scouts(kills, 0.001)));
		// Those the city counted keep what they were worth.
		const carried = { ...run(10, 200), scouts: 0 };
		expect(scoreOf(carried)).toBe(scoreOf(run(10, 200)));
		expect(scoreOf({ ...run(12, 200), scouts: 2 })).toBeGreaterThan(scoreOf(run(10, 200)));
	});

	it('is a whole number, nothing for no kills, and never NaN on odd inputs', () => {
		expect(scoreOf({ kills: 0, worth: 0, ms: 0 })).toBe(0);
		expect(scoreOf({ kills: 0, worth: 0, ms: 50_000 })).toBe(0);
		const s = scoreOf(run(7, 0, leader));
		expect(Number.isInteger(s)).toBe(true);
		expect(s).toBeGreaterThanOrEqual(7 * SCORE.perKill);
		expect(s).toBeLessThan(8 * SCORE.perKill);
	});
});
