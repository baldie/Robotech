// The other cities behind floorFights.test.ts (#1515, #2713), their walk-in prefabs open.
import { describe } from 'vitest';
import { floorFightChecks } from './floorFights.checks';

describe('floors laid from kits do not fight (#1515)', () => {
	floorFightChecks([
		[1, '?prefabdoors=open'],
		[7, '?prefabdoors=open']
	]);
});
