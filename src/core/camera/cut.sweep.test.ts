// Every cutscene's eye inside the hold (#1126), exhaustively: many cities,
// with and without the tunnel, every crossing, every 100 ms of every cut.
import { describe, it } from 'vitest';
import { checkCutEyes } from './cut.checks';

const SEEDS = Array.from({ length: 16 }, (_, i) => i + 1);

describe('every cutscene, every shot, inside the hold (#1126): every seed', () => {
	for (const seed of SEEDS)
		for (const tunnel of [false, true])
			it(
				`city ${seed}${tunnel ? ' (tunnel)' : ''}`,
				() =>
					checkCutEyes(seed, tunnel, {
						every: 1,
						yaws: 12,
						runs: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
						stepMs: 100
					}),
				120_000
			);
});
