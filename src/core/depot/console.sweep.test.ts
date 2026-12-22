import { describe, it } from 'vitest';
import { checkConsoles, consoleCity } from './console.checks';

/** The exhaustive case behind console.test.ts's sample (#472): every store console of the first 40 cities (#2176). */
describe('the store consoles, every seed (#2176)', () => {
	for (let seed = 0; seed < 40; seed++)
		it(`city ${seed}`, { timeout: 60_000 }, () => checkConsoles(consoleCity(seed)));
});
