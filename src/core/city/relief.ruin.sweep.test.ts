import { describe, it } from 'vitest';
import { expectOwnership, expectPoses, ruinReliefCity } from './relief.ruin.checks';

// The exhaustive case behind reliefRuin.test.ts (#1291, #472): every piece of
// every seed's city owned by exactly its building, every building through every
// stage, its debris on its heap. Not in ci:fast.
describe('the facade relief reacts to damage on every city (#1291)', () => {
	for (let seed = 0; seed < 12; seed++)
		it(`seed ${seed}`, () => {
			const city = ruinReliefCity(seed);
			expectOwnership(city);
			expectPoses(city, Infinity);
		}, 300_000);
});
