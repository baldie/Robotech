// The slower cases of mien.run.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { allFoes } from '../body/foes';
import { play, rulesFor } from './mien.run.checks';

describe('a squat on a run is one move (#1514)', () => {
	it('a foe squatting at all, at any step of the run, neither moves nor turns that step', () => {
		// On the plain rules (#3290): by Patient Gen 2 these three find the player before one squats.
		const run = play(rulesFor('?cityseed=5&death=off&regultlab=off'), 1200);
		let squats = 0;
		for (let k = 0; k + 1 < run.length; k++) {
			const now = allFoes(run[k]!);
			const next = allFoes(run[k + 1]!);
			now.forEach((f, i) => {
				if (!f?.mien || f.mien.pose.crouch <= 0) return;
				squats++;
				const g = next[i]!;
				expect(g.position, `foe ${i} at step ${k}`).toEqual(f.position);
				expect(g.orientation, `foe ${i} at step ${k}`).toEqual(f.orientation);
			});
		}
		// A whole squat, down and up again (MIEN.peek: some 3.5 s), on this seed.
		expect(squats).toBeGreaterThan(150);
	});
});
