import { describe } from 'vitest';
import { glassFrameChecks } from './glassFrames.checks';
import { macrossCity } from './levels';

// A seeded sample of the game's own city (#933, #472): every thirtieth
// building's inside. The sweeps (glassFrames.city{1,7}.sweep.test.ts) run them all.
const city = macrossCity(1);
describe('glass reaches into its frames, a sample of the city', () => {
	glassFrameChecks({ city, ids: city.buildings.map((_, id) => id).filter((id) => id % 30 === 0) });
});
