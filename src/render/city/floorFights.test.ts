// No floors fight where kits are laid (#1515): one city here, the rest in
// floorFights.sweep.test.ts, what is asked of each in floorFights.checks.ts.
import { describe } from 'vitest';
import { floorFightChecks } from './floorFights.checks';

describe('floors laid from kits do not fight (#1515)', () => {
	floorFightChecks([[5, '']]);
});
