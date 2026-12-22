// The Destroid's floor hatch (#1030): the exhaustive sweep of hatch.test.ts's sample (#472).
import { describe } from 'vitest';
import { hatchCarChecks, hatchChecks } from './hatch.checks';

describe('the floor hatch site (#1030), every seed', () => {
	hatchChecks([1, 2, 3, 4, 5, 6, 7, 8, 11, 42, 99, 1234], [false, true]);
});

describe('no car on the hatch (#1129), every seed and every site', () => {
	hatchCarChecks([1, 2, 3, 4, 5, 6, 7, 8, 11, 42, 99, 1234], { everySite: true });
});
