import { describe, expect, it } from 'vitest';
import { FAST_TICKS, SCRIPTS, play } from './golden.checks';
import { GOLDEN } from './golden.pins';

/**
 * The golden's short prefix (#1811): every script's first `FAST_TICKS`
 * hashed and held to the pins, in the edit loop. `golden.sweep.test.ts` holds
 * the whole runs. A PR splitting `stepRun` keeps these; one that changes
 * behaviour on purpose re-pins in a commit of its own and says why.
 */
describe('the golden, short (#1811)', () => {
	for (const script of SCRIPTS)
		it(`${script.name}: the same hashes to tick ${FAST_TICKS}`, () => {
			const { hashes } = play(script, FAST_TICKS);
			const pinned = Object.fromEntries(
				Object.entries(GOLDEN[script.name] ?? {}).filter(([t]) => Number(t) <= FAST_TICKS)
			);
			expect(hashes).toEqual(pinned);
		});
});
