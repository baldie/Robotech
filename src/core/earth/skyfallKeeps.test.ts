// What a wave coming out of the sky (#3431) leaves as it was: these hold with it and without it.
import { describe, expect, it } from 'vitest';
import { inSky } from './arrivals';
import { outwards, RINGS } from './land';
import { scoutUp } from './scout';
import { play, skyRules, skyRun } from './skyfall.checks';
import type { Run } from '../run';

const third = skyRules(5, '&wave=3');
const up = (run: Run) => (run.scouts ?? []).filter(scoutUp);

describe('what a wave out of the sky leaves alone (#3431)', () => {
	it('leaves the first wave as it was: the one that chases you in, on its feet', () => {
		const run = skyRun(skyRules(5, ''));
		expect(up(run)).toHaveLength(1);
		expect(up(run)[0]!.position.y).toBeLessThan(3);
		expect(play(run, 1, third).scouts!.some(inSky)).toBe(false);
	});
	it('is in the town about when a wave out of the storm was, no more than a few seconds sooner', () => {
		// Out of the storm the first of them crossed this line 51 s after it set out.
		let first = Infinity;
		play(skyRun(third), 60, third, ({ run }, t) => {
			if (
				first === Infinity &&
				up(run).some((s) => outwards(s.position.x, s.position.z) < RINGS.green[1] + 50)
			)
				first = t / 60;
		});
		expect(first).toBeGreaterThan(43);
		expect(first).toBeLessThan(55);
	});
});
