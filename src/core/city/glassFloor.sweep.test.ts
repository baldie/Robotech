import { describe, it } from 'vitest';
import { expectGlassOnFloor, glassFloorCity } from './glassFloor.checks';

// The exhaustive case behind glassFloor.test.ts (#1039, #472): every outdoor
// flight of every seed's city. Not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
describe('broken glass lands on the floor over every flight of every city (#1039)', () => {
	for (let seed = 0; seed < 16; seed++)
		it(`seed ${seed}`, () => expectGlassOnFloor(glassFloorCity(seed)), 120_000);
});
