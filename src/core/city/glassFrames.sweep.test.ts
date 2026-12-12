import { describe } from 'vitest';
import { glassFrameChecks } from './glassFrames.checks';
import { macrossCity } from './levels';

// Every building of two cities (#933, #472): the exhaustive sweep behind
// glassFrames.test.ts's sample. Not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
for (const seed of [1, 7]) {
	const city = macrossCity(seed);
	describe(`glass reaches into its frames, every building of city ${seed}`, () => {
		glassFrameChecks({ city, ids: city.buildings.map((_, id) => id), timeout: 600_000 });
	});
}
