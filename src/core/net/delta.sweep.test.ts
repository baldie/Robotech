import { describe, expect, it } from 'vitest';
import { play, rulesOf, SCRIPTS } from '../golden.checks';
import { createWorld, SOLO } from '../players/world';
import { apply, delta } from './delta';
import { throughJson } from './json.checks';
import { viewOf, type View } from './view';

/** Whole golden runs by deltas alone (#2433): the last view of a chain is the server's. */
describe('a chain of deltas over a whole golden run ends where the run does (#2433)', () => {
	it.each(SCRIPTS.map((s) => [s.name, s] as const))('%s', { timeout: 120_000 }, (_, script) => {
		const rules = rulesOf(script);
		const { seen } = play(script);
		const view = (t: number): View => viewOf(createWorld(seen[t]!), SOLO, rules);
		let has = throughJson(view(0));
		for (let t = 3; t < seen.length; t += 3) {
			has = apply(throughJson(delta(has, view(t))), has);
			if (t % 60 === 0) expect(has, `tick ${t}`).toEqual(throughJson(view(t)));
		}
	});
});
