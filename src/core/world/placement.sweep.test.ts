import { describe } from 'vitest';
import { placementChecks } from './placement.checks';

// Every placer over six cities, every building's inside (#971 S6, #472): the
// exhaustive case behind placement.test.ts's sample. Not in ci:fast.
describe('every placed thing keeps its rules, six cities, every building', () => {
	placementChecks({ seeds: [1, 2, 3, 5, 7, 31], every: 1, timeout: 900_000 });
});
