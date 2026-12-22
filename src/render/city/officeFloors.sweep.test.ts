import { describe, expect, it } from 'vitest';
import { cityLayout } from '../../core/city/simCity';
import { checkOfficeFloors } from './officeFloors.checks';

// Every building of a few cities (#1380, #472): the sample is officeFloors.test's.
const SEEDS = [1, 5, 9];

describe('the floors the office view asks for, every building (#1380)', () => {
	for (const seed of SEEDS)
		it(`seed ${seed}: are floors the inside has, planned intact and wrecked without a throw`, () => {
			const layout = cityLayout('', seed);
			const ids = layout.buildings.map((_, id) => id);
			expect(checkOfficeFloors(layout, ids)).toBeGreaterThan(1000);
		}, 600_000);
});
