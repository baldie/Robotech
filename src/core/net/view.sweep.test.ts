import { describe, expect, it } from 'vitest';
import { SCRIPTS, goldenHash, play, rulesOf } from '../golden.checks';
import { createWorld, SOLO } from '../players/world';
import { reads } from './view.checks';
import { viewOf } from './view';

/**
 * The view over the whole golden runs (#2431): every script, every half second,
 * a view answers all the page asks as the server's run does, and shows the
 * golden's own projection of it. `view.test.ts` holds the short case.
 */
describe('a view says what the run says, whole golden runs (#2431)', () => {
	for (const script of SCRIPTS)
		it(script.name, { timeout: 120_000 }, () => {
			const rules = rulesOf(script);
			const { seen } = play(script);
			for (let t = 0; t < seen.length; t += 30) {
				const run = seen[t]!;
				const view = viewOf(createWorld(run), SOLO, rules);
				expect(goldenHash(view), `tick ${t}`).toBe(goldenHash(run));
				for (const [name, read] of Object.entries(reads(rules)))
					expect(read(view), `${name} at tick ${t}`).toEqual(read(run));
			}
		});
});
