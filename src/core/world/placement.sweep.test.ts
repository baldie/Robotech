import { describe } from 'vitest';
import { placementChecks } from './placement.checks';

// Every placer over six cities, and every building's inside over two of them
// (#971 S6, #472): the exhaustive case behind placement.test.ts's sample. Not in ci:fast.
describe('every placed thing keeps its rules, six cities, every building of two', () => {
	placementChecks({ seeds: [1, 2, 3, 5, 7, 31], every: 1, insideSeeds: [1, 5], timeout: 900_000 });
});
