import { describe } from 'vitest';
import { glassFrameChecks } from './glassFrames.checks';
import { macrossCity } from './levels';

// Every building of city 7 (#933, #472): half the exhaustive sweep behind
// glassFrames.test.ts's sample, one city per file so CI's sweep shards can
// split them (#1116). Not in ci:fast; `npm test`, `npm run ci` and CI's
// `ci sweep` jobs run it.
const city = macrossCity(7);
describe('glass reaches into its frames, every building of city 7', () => {
	glassFrameChecks({ city, ids: city.buildings.map((_, id) => id), timeout: 600_000 });
});
